import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import { getPublicBaseUrl } from '@/src/backend/config/env';
import { withActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { MedicalError, privateHeaders } from '@/src/backend/utils/medicalPrivacy';
import { securityJson } from '@/src/backend/utils/security';
import { getSessionFromRequest } from '@/src/backend/utils/session';
import { emergencyTransaction, sandboxEnabled } from '@/src/backend/services/emergencySms';
import { parseAdminRegion } from '@/src/lib/adminRegions';
import { defaultBroadcastSwitch } from '@/src/lib/donorBroadcast.server';
import { readMaintenance } from '@/src/lib/maintenanceState.server';

function selected(req: Request) {
  const region = parseAdminRegion(new URL(req.url).searchParams.get('region'));
  if (!region) throw new MedicalError('Choose a supported region.', 400);
  return region;
}

export const GET = withActiveAdmin(async req => {
  const region = selected(req);
  const db = getPrisma();
  const setting = await db.donorBroadcastSetting.findUnique({ where: { region } });
  const enabled = setting?.enabled ?? defaultBroadcastSwitch(region);
  const operations = new URL(req.url).searchParams.get('view') === 'operations';
  const orders = operations ? await db.donorBroadcastRequest.findMany({
    where: { ...(region === 'global' ? {} : { region }), status: { not: 'QUOTED' } },
    select: { id: true, region: true, coverage: true, status: true, simulated_count: true, created_at: true }, take: 50,
    orderBy: { created_at: 'desc' },
  }) : [];
  const legacy = operations && region === 'global' ? await db.emergencySmsRequest.findMany({
    select: { id: true, status: true, created_at: true, Branch: { select: { name: true } } },
    orderBy: { created_at: 'desc' }, take: 25,
  }) : [];
  return NextResponse.json({ data: { enabled, mode: enabled && sandboxEnabled() ?
    region === 'global' ? 'Regional settings apply' : region === 'bangladesh' ? 'Sandbox' : 'English demo' : 'Off', orders, legacy } }, { headers: privateHeaders });
});

export const PATCH = withActiveAdmin(async req => {
  const origin = req.headers.get('origin');
  if (!origin || ![new URL(req.url).origin, new URL(getPublicBaseUrl()).origin].includes(origin)) throw new MedicalError('Invalid request origin.', 403);
  const region = selected(req);
  const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(await securityJson(req, 1024));
  if (!parsed.success) throw new MedicalError('Choose a valid switch setting.', 400);
  const { enabled } = parsed.data;
  if (enabled && readMaintenance().enabled) throw new MedicalError('The service is undergoing maintenance.', 503);
  await emergencyTransaction(async tx => {
    await tx.donorBroadcastSetting.upsert({ where: { region }, create: { region, enabled }, update: { enabled } });
    if (!enabled) await tx.donorBroadcastRequest.updateMany({
      where: { ...(region === 'global' ? { global_entry: true } : { region }), status: { in: ['QUEUED', 'QUOTED'] } },
      data: { status: 'STOPPED', private_payload: '', finished_at: new Date() },
    });
    const admin = withActor(req);
    await tx.emergencySmsAudit.create({ data: { actor_id: admin,
      event: 'BROADCAST_' + (enabled ? 'ENABLED_' : 'DISABLED_') + region.toUpperCase() } });
  });
  return GET(req);
});

function withActor(req: Request) {
  const admin = getSessionFromRequest(req);
  if (!admin) throw new MedicalError('Administrator sign-in required.', 401);
  return admin.user_id;
}
