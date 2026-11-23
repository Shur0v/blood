import { randomInt, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import { getPublicBaseUrl } from '@/src/backend/config/env';
import { emergencyTransaction, phoneDigest } from '@/src/backend/services/emergencySms';
import { encryptMedical, MedicalError, privateHeaders } from '@/src/backend/utils/medicalPrivacy';
import { securityDigest, securityJson, securityRateLimit } from '@/src/backend/utils/security';
import { getSessionFromRequest, USER_ROLE } from '@/src/backend/utils/session';
import { signLocationProof, verifyLocationProof } from '@/src/backend/utils/locationProof';
import { readMaintenance } from '@/src/lib/maintenanceState.server';
import { broadcastMode, broadcastPhone, readBroadcastPayload, sandboxCoverage } from '@/src/lib/donorBroadcast.server';
import { broadcastMessage, broadcastSegments, BROADCAST_TEMPLATES, BROADCAST_TEMPLATE_VERSION, MAX_BROADCAST_SEGMENTS, validHospitalText } from '@/src/lib/donorBroadcast';
import { GROUPS, PRICE_PAISA } from '@/src/lib/emergencySms';

const region = z.enum(['bangladesh', 'india', 'pakistan', 'nepal', 'us']);
const scope = { region, globalEntry: z.boolean() };
const hospital = z.string().trim().refine(validHospitalText, 'Enter a hospital name and address without phone numbers or links.');
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('lookup'), ...scope, hospital }).strict(),
  z.object({ action: z.literal('requestCode'), ...scope, phone: z.string().min(8).max(24) }).strict(),
  z.object({ action: z.literal('verifyCode'), ...scope, challenge: z.uuid(), code: z.string().regex(/^\d{6}$/) }).strict(),
  z.object({ action: z.literal('quote'), ...scope, hospital, locationProof: z.string().max(3500),
    template: z.enum(BROADCAST_TEMPLATES), group: z.enum(GROUPS), phone: z.string().max(24), challenge: z.uuid() }).strict(),
  z.object({ action: z.literal('start'), ...scope, id: z.uuid(), count: z.number().int().min(1).max(50), agree: z.literal(true) }).strict(),
  z.object({ action: z.literal('stop'), id: z.uuid() }).strict(),
  z.object({ action: z.literal('consent'), latitude: z.number().min(20.5).max(26.7), longitude: z.number().min(88).max(92.8),
    agree: z.literal(true), challenge: z.uuid() }).strict(),
  z.object({ action: z.literal('withdraw') }).strict(),
]);
const publicFields = {
  id: true, region: true, coverage: true, status: true, simulated_count: true, created_at: true, finished_at: true,
} as const;
const reply = (data: unknown, status = 200) => NextResponse.json({ data }, { status, headers: privateHeaders });
const fail = (error: unknown) => reply({ error: error instanceof MedicalError ? error.message : 'This request could not be completed.' },
  error instanceof MedicalError ? error.status : 500);

async function account(req: Request) {
  const session = getSessionFromRequest(req);
  if (session?.role !== USER_ROLE) throw new MedicalError('Sign in to your BloodNet account.', 401);
  const db = getPrisma();
  const [user, restricted] = await Promise.all([
    db.user.findUnique({ where: { id: session.user_id }, select: { id: true, mobile: true } }),
    db.restrictedIdentity.findFirst({ where: { user_id: session.user_id, is_active: true }, select: { id: true } }),
  ]);
  if (!user) throw new MedicalError('Sign in to your BloodNet account.', 401);
  if (restricted) throw new MedicalError('This account has restricted access.', 403);
  return user;
}

async function lookupHospital(query: string) {
  const key = process.env.GEOAPIFY_API_KEY;
  if (!key) throw new MedicalError('Hospital lookup is currently unavailable.', 503);
  const url = new URL('https://api.geoapify.com/v1/geocode/search');
  url.search = new URLSearchParams({ text: query, filter: 'countrycode:bd', format: 'json', limit: '6', apiKey: key }).toString();
  let response: Response;
  try { response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) }); }
  catch { throw new MedicalError('Hospital lookup is currently unavailable.', 503); }
  if (!response.ok) throw new MedicalError('Hospital lookup is currently unavailable.', 503);
  const result = z.object({ results: z.array(z.unknown()) }).safeParse(await response.json());
  if (!result.success) throw new MedicalError('Hospital lookup is currently unavailable.', 503);
  const placeSchema = z.object({
    country_code: z.literal('bd'), result_type: z.enum(['amenity', 'building']),
    lat: z.number().min(20.5).max(26.7), lon: z.number().min(88).max(92.8), formatted: z.string().min(1).max(250),
    place_id: z.string().min(1).max(400), city: z.string().optional(), county: z.string().optional(),
    rank: z.object({ confidence: z.number().min(0.6) }),
  });
  return result.data.results.slice(0, 6).flatMap(value => {
    const parsed = placeSchema.safeParse(value);
    if (!parsed.success) return [];
    const place = parsed.data;
    const city = place.city || place.county;
    if (!city) return [];
    return [{ label: place.formatted, proof: signLocationProof({
      city, country: 'Bangladesh', latitude: place.lat, longitude: place.lon, formatted_location: place.formatted,
      provider_place_id: place.place_id, visitorKey: securityDigest('broadcast-hospital:' + query),
    }) }];
  });
}

export async function GET(req: Request) {
  try {
    const params = new URL(req.url).searchParams;
    if (params.get('view') !== 'account') {
      const selected = region.safeParse(params.get('region'));
      if (!selected.success) return reply({ mode: 'off' });
      return reply({ mode: await broadcastMode(selected.data, params.get('entry') !== 'country') });
    }
    const user = await account(req);
    const db = getPrisma();
    const [history, legacy, consent] = await Promise.all([
      db.donorBroadcastRequest.findMany({ where: { user_id: user.id, status: { not: 'QUOTED' } },
        select: publicFields, orderBy: { created_at: 'desc' }, take: 30 }),
      db.emergencySmsRequest.findMany({ where: { user_id: user.id }, orderBy: { created_at: 'desc' }, take: 15,
        select: { id: true, status: true, created_at: true, charged_paisa: true, refund_paisa: true, Branch: { select: { name: true } } } }),
      db.emergencySmsConsent.findUnique({ where: { user_id: user.id }, select: { available: true } }),
    ]);
    return reply({ history, legacy, consent: Boolean(consent?.available), enabled: await broadcastMode('bangladesh', false) !== 'off' });
  } catch (error) { return fail(error); }
}

export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin');
    if (!origin || ![new URL(req.url).origin, new URL(getPublicBaseUrl()).origin].includes(origin)) throw new MedicalError('Invalid request origin.', 403);
    if (readMaintenance().enabled) throw new MedicalError('The service is undergoing maintenance.', 503);
    const user = await account(req);
    await securityRateLimit('donor-broadcast', user.id, 45, 60_000);
    const parsed = action.safeParse(await securityJson(req, 6000));
    if (!parsed.success) throw new MedicalError(parsed.error.issues[0]?.message || 'Check the request details.', 400);
    const input = parsed.data;
    const db = getPrisma();
    if ('region' in input && await broadcastMode(input.region, input.globalEntry) !== 'sandbox') {
      throw new MedicalError('This region is not accepting test requests.', 403);
    }
    const now = new Date();
    if (input.action === 'lookup') return reply({ places: await lookupHospital(input.hospital) });
    if (input.action === 'requestCode') {
      const phone = broadcastPhone(input.phone);
      const hash = securityDigest('broadcast-callback:' + phone);
      await securityRateLimit('broadcast-otp-account', user.id, 4, 600_000);
      await securityRateLimit('broadcast-otp-number', hash, 4, 600_000);
      const id = randomUUID();
      const code = String(randomInt(100000, 1000000));
      await db.donorBroadcastChallenge.create({ data: { id, user_id: user.id, number_hash: hash,
        code_hash: securityDigest('broadcast-otp:' + id + ':' + code), expires_at: new Date(now.getTime() + 300_000) } });
      // A separate production OTP adapter is required before creating any live verification proof.
      return reply({ id, simulationCode: code });
    }
    if (input.action === 'verifyCode') {
      return await emergencyTransaction(async tx => {
        const where = { id: input.challenge, user_id: user.id, expires_at: { gt: now }, attempts: { lt: 5 }, verified_at: null };
        const matched = await tx.donorBroadcastChallenge.updateMany({
          where: { ...where, code_hash: securityDigest('broadcast-otp:' + input.challenge + ':' + input.code) },
          data: { verified_at: now, code_hash: '' },
        });
        if (matched.count) return reply({ verified: true });
        const attempted = await tx.donorBroadcastChallenge.updateMany({ where, data: { attempts: { increment: 1 } } });
        return attempted.count ? reply({ error: 'The test code is incorrect.' }, 400) :
          reply({ error: 'This test code has expired or reached its attempt limit.' }, 409);
      });
    }
    if (input.action === 'withdraw') {
      await db.emergencySmsConsent.updateMany({ where: { user_id: user.id }, data: { available: false } });
      return reply({ consent: false });
    }
    if (input.action === 'consent') {
      if (await broadcastMode('bangladesh', false) !== 'sandbox') throw new MedicalError('Test enrollment is unavailable.', 403);
      const number = broadcastPhone(user.mobile);
      const verification = await db.donorBroadcastChallenge.findFirst({ where: { id: input.challenge, user_id: user.id,
        number_hash: securityDigest('broadcast-callback:' + number), expires_at: { gt: now }, verified_at: { not: null } } });
      if (!verification) throw new MedicalError('Verify your account mobile number in the test composer first.', 400);
      // Reuse the existing sandbox consent format. It never authorizes live SMS.
      const point = encryptMedical(Buffer.from(JSON.stringify({ latitude: input.latitude, longitude: input.longitude })), 'emergency-point:' + user.id);
      const digest = phoneDigest(number)!;
      await db.emergencySmsConsent.upsert({ where: { user_id: user.id },
        create: { user_id: user.id, phone_digest: digest, point, language: 'bn', available: true },
        update: { phone_digest: digest, point, confirmed_at: now, available: true } });
      return reply({ consent: true });
    }
    if (input.action === 'quote') {
      const proof = verifyLocationProof(input.locationProof);
      if (!proof || proof.visitorKey !== securityDigest('broadcast-hospital:' + input.hospital)) {
        throw new MedicalError('Confirm a hospital address from the current search results.', 400);
      }
      const phone = broadcastPhone(input.phone);
      const verified = await db.donorBroadcastChallenge.findFirst({ where: { id: input.challenge, user_id: user.id,
        number_hash: securityDigest('broadcast-callback:' + phone), expires_at: { gt: now }, verified_at: { not: null } } });
      if (!verified) throw new MedicalError('Verify the callback number before continuing.', 400);
      const message = broadcastMessage(input.region, input.template, input.group, input.hospital, phone);
      if (broadcastSegments(message) > MAX_BROADCAST_SEGMENTS) throw new MedicalError('Shorten the hospital name and address to fit the SMS limit.', 400);
      const point = { latitude: proof.latitude, longitude: proof.longitude };
      const count = await sandboxCoverage(db, input.group, point, now);
      const id = randomUUID();
      const expires = new Date(now.getTime() + 300_000);
      if (count > 0) await db.donorBroadcastRequest.create({ data: {
        id, user_id: user.id, region: input.region, global_entry: input.globalEntry, coverage: count, expires_at: expires,
        private_payload: encryptMedical(Buffer.from(JSON.stringify({ point, message })), 'donor-broadcast:' + id).toString('base64'),
        blood_group: input.group, template: input.template, template_version: BROADCAST_TEMPLATE_VERSION,
      } });
      return reply({ id: count ? id : null, count, message, expires, pricePaisa: PRICE_PAISA });
    }
    if (input.action === 'stop') {
      await emergencyTransaction(tx => tx.donorBroadcastRequest.updateMany({ where: { id: input.id, user_id: user.id, status: { in: ['QUEUED', 'QUOTED'] } },
        data: { status: 'STOPPED', finished_at: now, private_payload: '' } }));
      const row = await db.donorBroadcastRequest.findFirst({ where: { id: input.id, user_id: user.id }, select: { status: true } });
      if (!row) throw new MedicalError('This request is unavailable.', 404);
      return reply({ status: row.status });
    }
    return await emergencyTransaction(async tx => {
      const order = await tx.donorBroadcastRequest.findFirst({ where: { id: input.id, user_id: user.id,
        region: input.region, global_entry: input.globalEntry } });
      if (!order) throw new MedicalError('This request is unavailable.', 404);
      if (order.status !== 'QUOTED') return reply({ id: order.id, status: order.status });
      if (order.expires_at <= now || order.coverage !== input.count) throw new MedicalError('Refresh the coverage quote before continuing.', 409);
      if (await broadcastMode(input.region, input.globalEntry, tx) !== 'sandbox') throw new MedicalError('New test requests are paused.', 409);
      const count = await sandboxCoverage(tx, order.blood_group, readBroadcastPayload(order).point, now);
      if (count !== order.coverage) throw new MedicalError('Coverage changed. Check donor coverage again.', 409);
      await tx.donorBroadcastRequest.updateMany({
        where: { id: order.id, status: 'QUOTED' }, data: { status: 'QUEUED', started_at: now, expires_at: new Date(now.getTime() + 7200_000) },
      });
      return reply({ id: order.id, status: 'QUEUED' });
    });
  } catch (error) { return fail(error); }
}
