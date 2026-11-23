import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { Client } from 'pg';
import { getPrisma } from '../src/backend/config/db';
import { POST, GET } from '../src/app/api/donor-broadcast/route';
import { PATCH } from '../src/app/api/admin/donor-broadcast/route';
import { runDonorBroadcastSimulation } from '../src/lib/donorBroadcast.server';
import { signToken } from '../src/backend/utils/jwt';
import { signLocationProof } from '../src/backend/utils/locationProof';
import { securityDigest } from '../src/backend/utils/security';
import { encryptMedical } from '../src/backend/utils/medicalPrivacy';
import { staffCredentialVersion } from '../src/backend/utils/staffCredential';
import { phoneDigest } from '../src/backend/services/emergencySms';
import { BROADCAST_TEMPLATES, broadcastMessage, broadcastSegments, validHospitalText } from '../src/lib/donorBroadcast';

test('every preset includes only the named blood group, destination and callback number', () => {
  for (const region of ['bangladesh', 'india', 'pakistan', 'nepal', 'us']) {
    const results = BROADCAST_TEMPLATES.map(template => broadcastMessage(region, template, 'O+', 'City Hospital, Dhaka', '+8801712345678'));
    assert.equal(new Set(results).size, 3);
    for (const message of results) {
      assert.ok(message.includes('O+'));
      assert.ok(message.includes('City Hospital, Dhaka'));
      assert.equal(message.split('+8801712345678').length, 2);
      assert.equal(/[{}]/u.test(message), false);
      assert.equal(/\p{Script=Bengali}/u.test(message), region === 'bangladesh');
      assert.ok(broadcastSegments(message) >= 1);
    }
  }
});

test('hospital text permits location punctuation and excludes links and embedded phone numbers', () => {
  assert.equal(validHospitalText("City Hospital (Ward 2), Dhaka"), true);
  assert.equal(validHospitalText('ঢাকা মেডিকেল কলেজ হাসপাতাল, ঢাকা'), true);
  assert.equal(validHospitalText('Hospital https://example.invalid'), false);
  assert.equal(validHospitalText('Hospital ০১৭১২৩৪৫৬৭৮'), false);
  assert.equal(validHospitalText('Hospital\nInjected message'), false);
});

const fixture = process.env.TEST_DONOR_BROADCAST_DATABASE_URL;
test('self-service simulation verifies ownership, quotes nearby donors and respects regional stop controls', { skip: !fixture }, async () => {
  const target = new URL(fixture!);
  assert.equal(target.hostname, '127.0.0.1');
  assert.equal(target.port, '55617');
  Object.assign(process.env, { DATABASE_URL: fixture, JWT_SECRET: randomBytes(32).toString('hex'),
    MEDICAL_RECORDS_ENCRYPTION_KEY: randomBytes(32).toString('hex'), EMERGENCY_SMS_MODE: 'sandbox' });
  const sql = new Client({ connectionString: fixture });
  await sql.connect();
  try {
    assert.equal((await sql.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n, 0);
    for (const entry of fs.readdirSync('prisma/migrations', { withFileTypes: true }).filter(row => row.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      await sql.query(fs.readFileSync('prisma/migrations/' + entry.name + '/migration.sql', 'utf8'));
    }
    const db = getPrisma();
    const point = { latitude: 23.8, longitude: 90.4 };
    const create = (index: number) => db.user.create({ data: { name: 'Fixture', email: `broadcast-${index}@example.invalid`,
      profile_code: String(3000 + index), mobile: '+880171234560' + index, blood_group: 'O+',
      location_country: 'Bangladesh', location_city: 'Dhaka', location_lat: 23.8, location_lng: 90.4, is_active_donor: true } });
    const [owner, close, outside] = await Promise.all([create(0), create(1), create(2)]);
    for (const [user, latitude] of [[close, 23.83], [outside, 23.86]] as const) {
      await db.emergencySmsConsent.create({ data: { user_id: user.id, language: 'bn', available: true,
        phone_digest: phoneDigest(user.mobile)!, point: encryptMedical(Buffer.from(JSON.stringify({ ...point, latitude })), 'emergency-point:' + user.id) } });
    }
    const token = signToken({ user_id: owner.id, role: 'USER' });
    const req = (body: object) => new Request('http://localhost/api/donor-broadcast', { method: 'POST',
      headers: { origin: 'http://localhost', authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ region: 'bangladesh', globalEntry: true, ...body }) });
    async function json(response: Response, status = 200) {
      const data = await response.json();
      assert.equal(response.status, status, JSON.stringify(data));
      return data.data;
    }

    const hospital = 'Fixture Hospital, Dhaka';
    const locationProof = signLocationProof({ ...point, city: 'Dhaka', country: 'Bangladesh', provider_place_id: 'synthetic-address',
      formatted_location: hospital, visitorKey: securityDigest('broadcast-hospital:' + hospital) });
    const quote = { action: 'quote', group: 'O+', hospital, locationProof, template: 'short', phone: owner.mobile };
    const verification = await json(await POST(req({ action: 'requestCode', phone: owner.mobile })));
    await json(await POST(req({ ...quote, challenge: verification.id })), 400);
    await json(await POST(req({ action: 'verifyCode', challenge: verification.id, code: '000000' })), 400);
    await json(await POST(req({ action: 'verifyCode', challenge: verification.id, code: verification.simulationCode })));
    await json(await POST(req({ ...quote, phone: close.mobile, challenge: verification.id })), 400);
    const first = await json(await POST(req({ ...quote, challenge: verification.id })));
    assert.equal(first.count, 1);
    assert.equal(first.pricePaisa, 3500);
    const order = { action: 'start', id: first.id, count: first.count, agree: true };
    await json(await POST(req(order)));
    await json(await POST(req(order)));
    assert.equal(await runDonorBroadcastSimulation(), true);
    assert.equal(await runDonorBroadcastSimulation(), false);
    const saved = await db.donorBroadcastRequest.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal(saved.status, 'SIMULATED');
    assert.equal(saved.simulated_count, 1);
    assert.equal(saved.private_payload, '');
    assert.equal(await db.emergencySmsDelivery.count(), 0);
    const second = await json(await POST(req({ ...quote, challenge: verification.id })));
    await json(await POST(req({ ...order, id: second.id })));
    const adminPassword = randomBytes(32).toString('hex');
    const admin = await db.adminUser.create({ data: { admin_id: 'broadcast-administrator', password: adminPassword, role: 'ADMIN' } });
    await json(await PATCH(new Request('http://localhost/api/admin/donor-broadcast?region=global', { method: 'PATCH',
      headers: { origin: 'http://localhost', 'Content-Type': 'application/json', authorization: 'Bearer ' + signToken({
        user_id: admin.id, role: 'ADMIN', credential_version: staffCredentialVersion(admin.id, adminPassword),
      }) }, body: JSON.stringify({ enabled: false }) })));
    assert.equal((await db.donorBroadcastRequest.findUniqueOrThrow({ where: { id: second.id } })).status, 'STOPPED');
    for (const [query, mode] of [['region=bangladesh', 'off'], ['region=bangladesh&entry=country', 'sandbox'], ['region=india&entry=country', 'off']]) {
      assert.equal((await json(await GET(new Request('http://localhost/api/donor-broadcast?' + query)))).mode, mode);
    }
  } finally {
    await getPrisma().$disconnect();
    await sql.end();
  }
});
