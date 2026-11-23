import { getPrisma } from '@/src/backend/config/db';
import { bdPhone, discoveryVisible, emergencyTransaction, phoneDigest, sandboxEnabled } from '@/src/backend/services/emergencySms';
import { decryptMedical, MedicalError } from '@/src/backend/utils/medicalPrivacy';
import { readMaintenance } from './maintenanceState.server';
import { regionCountryFilter, type AdminRegion, type CountryScope } from './adminRegions';
import { CONSENT_AGE_MS, CONTACT_INTERVAL_MS, selectRecipients } from './emergencySms';
import type { Tx } from '@/src/backend/services/emergencySms';

type Point = { latitude: number; longitude: number };
export type BroadcastPayload = { point: Point; message: string };

export function defaultBroadcastSwitch(region: AdminRegion) {
  return region === 'global' || region === 'bangladesh';
}

export async function broadcastMode(region: CountryScope, globalEntry: boolean, db: Tx = getPrisma()) {
  if (!sandboxEnabled()) return 'off';
  const rows = await db.donorBroadcastSetting.findMany({ where: { region: { in: [region, 'global'] } } });
  const enabled = (scope: AdminRegion) => rows.find(row => row.region === scope)?.enabled ?? defaultBroadcastSwitch(scope);
  if (!enabled(region) || (globalEntry && (!enabled('global') || !await discoveryVisible(db)))) return 'off';
  return region === 'bangladesh' ? 'sandbox' : 'demo';
}

export async function sandboxCoverage(db: Tx, group: string, point: Point, now: Date) {
  const rows = await db.emergencySmsConsent.findMany({
    where: {
      available: true,
      confirmed_at: { gte: new Date(now.getTime() - CONSENT_AGE_MS) },
      OR: [{ last_contact_at: null }, { last_contact_at: { lte: new Date(now.getTime() - CONTACT_INTERVAL_MS) } }],
      User: { is_active_donor: true, blood_group: group, location_country: regionCountryFilter('bangladesh') },
    },
    select: { user_id: true, phone_digest: true, point: true, last_contact_at: true, language: true,
      User: { select: { mobile: true } } },
  });
  const restricted = new Set((await db.restrictedIdentity.findMany({
    where: { is_active: true, user_id: { in: rows.map(row => row.user_id) } }, select: { user_id: true },
  })).map(row => row.user_id));
  return selectRecipients(point, rows.flatMap(row => {
    if (restricted.has(row.user_id) || !bdPhone(row.User.mobile) || phoneDigest(row.User.mobile) !== row.phone_digest) return [];
    try {
      const saved = JSON.parse(decryptMedical(row.point, 'emergency-point:' + row.user_id).toString()) as Point;
      if (!Number.isFinite(saved.latitude) || !Number.isFinite(saved.longitude)) return [];
      return [{ ...saved, userId: row.user_id, phoneDigest: row.phone_digest, language: row.language,
        lastContact: row.last_contact_at?.getTime() ?? null }];
    } catch { return []; }
  })).length;
}

export function readBroadcastPayload(row: { id: string; private_payload: string }): BroadcastPayload {
  return JSON.parse(decryptMedical(Buffer.from(row.private_payload, 'base64'), 'donor-broadcast:' + row.id).toString()) as BroadcastPayload;
}

export async function runDonorBroadcastSimulation(now = new Date()) {
  if (!sandboxEnabled() || readMaintenance().enabled) return false;
  return emergencyTransaction(async db => {
    const row = await db.donorBroadcastRequest.findFirst({
      where: { status: 'QUEUED', region: 'bangladesh' }, orderBy: [{ started_at: 'asc' }, { id: 'asc' }],
    });
    if (!row) return false;
    const restricted = await db.restrictedIdentity.findFirst({ where: { user_id: row.user_id, is_active: true }, select: { id: true } });
    const active = !restricted && row.expires_at > now && await broadcastMode('bangladesh', row.global_entry, db) === 'sandbox';
    const count = active ? Math.min(row.coverage, await sandboxCoverage(db, row.blood_group, readBroadcastPayload(row).point, now)) : 0;
    await db.donorBroadcastRequest.updateMany({
      where: { id: row.id, status: 'QUEUED' },
      data: { status: count ? 'SIMULATED' : 'STOPPED', simulated_count: count, finished_at: now, private_payload: '' },
    });
    return true;
  });
}

export function broadcastPhone(value: string) {
  const number = bdPhone(value);
  if (!number) throw new MedicalError('Enter a valid Bangladesh mobile number.', 400);
  return number;
}
