import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import { Client } from 'pg';
import { CAMPAIGN_COOKIE, CAMPAIGN_ROLE, isCampaignEmail, readCampaignTable, parseCampaignDate, campaignBirthDateLimits, campaignLocalNumber, validateCampaignMobile } from '../src/lib/campaignRegistration';
import { getPrisma } from '../src/backend/config/db';
import { AuthService } from '../src/backend/services/AuthService';
import { signLocationProof, verifyLocationProof } from '../src/backend/utils/locationProof';
import { findLoginUser } from '../src/backend/services/loginEmails';
import { getPublicBotStats } from '../src/backend/services/seoData';
import { parseCampaignPhone, verifiedCampaignLocation, campaignLocationOptions } from '../src/backend/services/campaignRegistration';
import { GET as cityOnly, PATCH as refine, POST as publish } from '../src/app/api/campaign/donors/route';
import { POST as campaignLogin } from '../src/app/api/campaign/session/route';
import { GET as listUsers } from '../src/app/api/admin/users/route';
import { GET as donors } from '../src/app/api/public/donors/route';
import { staffCredentialVersion } from '../src/backend/utils/staffCredential';
import { signToken } from '../src/backend/utils/jwt';

const fixture = process.env.TEST_CAMPAIGN_DATABASE_URL;
const staffId = randomUUID();
const adminId = randomUUID();
const staffPassword = 'fixture-campaign-password-681';
let staffCookie = '';
let adminCookie = '';
let connection: Client | undefined;
const call = (path: string, body?: object, cookie = '') => new Request('http://localhost' + path, {
  method: body ? 'POST' : 'GET',
  headers: { 'Content-Type': 'application/json', cookie, origin: 'http://localhost' },
  body: body && JSON.stringify(body),
});

before(async () => {
  if (!fixture) return;
  const target = new URL(fixture);
  assert.equal(target.hostname, '127.0.0.1');
  assert.equal(target.port, '55627');
  assert.match(target.pathname, /^\/bloodnet_campaign_test(?:_\d+)?$/);
  Object.assign(process.env, {
    DATABASE_URL: fixture,
    JWT_SECRET: 'synthetic-test-secret-for-campaign-only-606',
    SMTP_HOST: 'smtp.example.invalid', SMTP_USER: 'bloodnet@example.invalid', SMTP_PASS: 'fixture',
    GEOAPIFY_API_KEY: 'fixture', CAMPAIGN_SMS_GATEWAY_URL: 'https://sms.example.invalid/send',
    CAMPAIGN_SMS_GATEWAY_TOKEN: 'fixture',
  });
  connection = new Client({ connectionString: fixture });
  await connection.connect();
  assert.equal((await connection.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n, 0);
  for (const entry of readdirSync('prisma/migrations', { withFileTypes: true }).filter(row => row.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) {
    await connection.query(readFileSync('prisma/migrations/' + entry.name + '/migration.sql', 'utf8'));
  }
  const password = await bcrypt.hash(staffPassword, 12);
  await getPrisma().adminUser.createMany({ data: [
    { id: staffId, admin_id: 'fixture-campaign', password, role: CAMPAIGN_ROLE },
    { id: adminId, admin_id: 'fixture-admin', password, role: 'ADMIN' },
  ] });
  adminCookie = 'bloodnet_session=' + signToken({ user_id: adminId, role: 'ADMIN', credential_version: staffCredentialVersion(adminId,password) });
});
after(async () => {
  if (!connection) return;
  await getPrisma().$disconnect();
  await connection.end();
});

test('campaign CSV preserves Bangla names, quoted locality and local phone digits', () => {
  const rows = readCampaignTable('Name,Mobile,Blood Group,Location,Last Donation,Email\r\nশাপলা,০১৭৭০০০০০০০,O+,"Village, Cumilla, Bangladesh",2025-02-03,');
  assert.equal(rows[0].name, 'শাপলা');
  assert.equal(rows[0].location, 'Village, Cumilla, Bangladesh');
  assert.equal(rows[0].mobile, '1770000000');
  assert.equal(parseCampaignPhone(rows[0].mobile)?.number, '+8801770000000');
  for (const raw of ['+880 1770 000000', '008801770000000', '০১৭৭০০০০০০০', '1770000000']) {
    assert.equal(campaignLocalNumber(raw), '1770000000');
    const phone = validateCampaignMobile(raw);
    assert.ok(phone.ok);
    assert.equal(phone.normalized.full_phone_number, '+8801770000000');
    assert.equal(phone.normalized.local_phone_number, '1770000000');
  }
  assert.equal(validateCampaignMobile('+919876543210').ok, false);
  assert.deepEqual(campaignBirthDateLimits('2028-02-29'), { earliest: '1928-01-01', latest: '2010-02-28' });
  assert.equal(parseCampaignDate('২০২৫-০২-০৩', '2025-02-04')?.toISOString(), '2025-02-03T00:00:00.000Z');
  assert.equal(parseCampaignDate('2025-02-30', '2025-03-01'), undefined);
  assert.throws(() => readCampaignTable('Name,Phone,O+,"Unclosed'));
  assert.throws(() => readCampaignTable(Array(1001).fill('N,01770000000,O+,Cumilla').join('\n')));
});

test('campaign CSV and the picker agree on reviewed areas even without provider access', async () => {
  const previous = { key: process.env.GEOAPIFY_API_KEY, secret: process.env.JWT_SECRET };
  delete process.env.GEOAPIFY_API_KEY;
  process.env.JWT_SECRET = randomUUID();
  try {
    const [choice] = await campaignLocationOptions('Banasree', staffId);
    assert.equal(choice.label, 'Banasree, Dhaka, Bangladesh');
    const result = await verifiedCampaignLocation(choice.label, staffId);
    assert.equal(result.status, 'verified');
    const picked = verifyLocationProof(choice.token, staffId);
    assert.equal(picked?.registrationArea?.name, 'Banasree');
    const imported = verifyLocationProof(result.selection.token, staffId);
    assert.deepEqual(imported?.registrationArea, picked?.registrationArea);
    assert.equal(imported?.city, 'Dhaka');
    const mirpur = await verifiedCampaignLocation('মিরপুর-১১, ঢাকা', staffId);
    assert.equal(mirpur.status, 'verified');
    const proof = verifyLocationProof(mirpur.selection.token, staffId);
    assert.equal(proof?.registrationArea?.name, 'Mirpur 11');
    assert.deepEqual(proof?.campaignPoint, { lat: 23.81567, lng: 90.36613 });
    const nested = await verifiedCampaignLocation('আশুলিয়া, সাভার, ঢাকা', staffId);
    assert.equal(nested.status, 'verified');
    assert.equal(nested.selection.label, 'Ashulia, Savar, Dhaka, Bangladesh');
    assert.notEqual((await verifiedCampaignLocation('Ashulia, Chattogram', staffId)).status, 'verified');
    assert.equal(verifyLocationProof(result.selection.token, randomUUID()), null);
    assert.notEqual((await verifiedCampaignLocation('Banasree, Cumilla, Bangladesh', staffId)).status, 'verified');
    for (const [input, area] of [
      ['Rangunia, Chittagong', 'Rangunia'], ['রাঙ্গুনিয়া, চট্টগ্রাম', 'Rangunia'],
      ['Boalkhali, Chattogram', 'Boalkhali'], ['কাটগড়, পতেঙ্গা, চট্টগ্রাম', 'Katgor'],
      ['Oxygen, Chattogram', 'Oxygen'], ['Kotwali, Chattogram', 'Kotwali'],
      ['Chandgaon A/E, Chattogram', 'Chandgaon Residential Area'],
      ['আমান বাজার, হাটহাজারী, চট্টগ্রাম', 'Aman Bazar'],
      ['মুরাদপুর, চট্টগ্রাম', 'Muradpur'], ['বাকলিয়া, চট্টগ্রাম', 'Bakalia'],
      ['Parua, Rangunia, Chattogram', 'Parua'], ['Malghar, Anwara, Chattogram', 'Malghar'],
    ]) {
      const [choice] = await campaignLocationOptions(input, staffId);
      assert.ok(choice, input);
      const picked = verifyLocationProof(choice.token, staffId);
      assert.equal(picked?.registrationArea?.name, area);
      assert.equal(picked?.city, 'Chattogram');
      assert.notEqual(picked?.campaignPoint?.lat, 22.3569);
      for (const query of [input, choice.label]) {
        const csv = await verifiedCampaignLocation(query, staffId);
        assert.equal(csv.status, 'verified', query);
        assert.deepEqual(verifyLocationProof(csv.selection.token, staffId)?.registrationArea, picked?.registrationArea);
      }
    }
    assert.ok((await campaignLocationOptions('Rangunia Chittagong', staffId))[0]?.label.startsWith('Rangunia,'));
    assert.notEqual((await verifiedCampaignLocation('Rangunia, Dhaka', staffId)).status, 'verified');
    assert.equal((await campaignLocationOptions('Unknown village, Chattogram', staffId)).length, 0);
  } finally {
    if (previous.key === undefined) delete process.env.GEOAPIFY_API_KEY;
    else process.env.GEOAPIFY_API_KEY = previous.key;
    if (previous.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous.secret;
  }
});

test('campaign access, 1,000 User rows, masked email, precise search and same-record OTP claim', { skip: !fixture, timeout: 180_000 }, async () => {
  const auth = await campaignLogin(call('/api/campaign/session', { adminId: 'fixture-campaign', password: staffPassword }));
  assert.equal(auth.status, 200);
  const cookie = auth.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=strict/i);
  staffCookie = cookie.split(';')[0];
  assert.ok(staffCookie.startsWith(CAMPAIGN_COOKIE + '='));
  assert.equal((await listUsers(call('/api/admin/users', undefined, staffCookie.replace(CAMPAIGN_COOKIE, 'bloodnet_session')))).status, 401);
  const batch = randomUUID();
  const token = signLocationProof({
    campaignStaffId: staffId, country: 'Bangladesh', city: 'Cumilla', formatted_location: 'Fixture Village, Cumilla, Bangladesh',
    provider_place_id: 'fixture-cumilla', latitude: 23.46, longitude: 91.18,
    registrationArea: { name: 'Fixture Village', placeId: 'fixture-cumilla-village' },
    campaignPoint: { lat: 23.44, lng: 91.17 },
  });
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    name: i ? 'Campaign ' + i : 'শাপলা', mobile: '01770000' + String(i).padStart(3, '0'),
    contactNotice: i ? undefined : 'waiting',
    bloodGroup: 'O+', lastDonation: '2025-02-03', email: '', dateOfBirth: i ? '' : '2000-05-06', token,
  }));
  assert.equal((await publish(call('/api/campaign/donors', { batch, rows: [rows[0]], staffConfirmed: true }))).status, 401);
  assert.equal((await publish(call('/api/campaign/donors', { batch, rows: [...rows,rows[0]], staffConfirmed: true }, staffCookie))).status, 400);
  for (let start = 0; start < rows.length; start += 40) {
    const result = await publish(call('/api/campaign/donors', { batch, rows: rows.slice(start,start+40), staffConfirmed: true }, staffCookie));
    assert.equal(result.status, 200);
    const payload = await result.json();
    assert.ok(payload.results.every((entry: {status:string}) => entry.status === 'created'), JSON.stringify(payload.results.filter((entry: {status:string}) => entry.status !== 'created')));
  }
  const db = getPrisma();
  assert.equal(await db.user.count(), 1000);
  const pending = await db.user.findUniqueOrThrow({ where: { mobile: '+8801770000000' }, include: { ServiceCities: true } });
  assert.ok(isCampaignEmail(pending.email));
  assert.equal(await findLoginUser(pending.email), null);
  assert.equal(pending.is_active_donor, true);
  assert.equal(pending.ServiceCities[0].neighborhood_place_id, 'fixture-cumilla-village');
  assert.equal(pending.ServiceCities[0].lat, 23.44);
  assert.equal(pending.last_donation_date?.toISOString(), '2025-02-03T00:00:00.000Z');
  assert.equal(pending.date_of_birth?.toISOString(), '2000-05-06T00:00:00.000Z');
  const list = await (await listUsers(call('/api/admin/users?search=শাপলা', undefined, adminCookie))).json();
  assert.equal(list.data[0].id, pending.id);
  assert.equal(list.data[0].email, '');
  assert.equal(list.data[0].campaignClaimPending, true);
  const directory = await (await donors(call('/api/public/donors?bloodGroup=O%2B&country=Bangladesh&search=Fixture%20Village'))).json();
  assert.equal(directory.data[0].source_type, 'REGISTERED');
  assert.equal(directory.data[0].internal_lat, undefined);
  assert.equal(directory.data[0].internal_formatted, undefined);
  const waiting = await (await donors(call('/api/public/donors?search=শাপলা'))).json();
  assert.equal(waiting.data[0].contact_notice, 'waiting');
  assert.equal((await getPublicBotStats()).registeredDonors, 1000);

  const { AuthController } = await import('../src/backend/controllers/AuthController');
  const codes = new AuthService();
  const email = 'CampaignOwner@example.invalid';
  const otp = '321654';
  const claim = { email, otp, mobile: '01770000000', mode: 'register', campaignClaim: true };
  const realFetch = globalThis.fetch;
  let code = '';
  globalThis.fetch = async (_input, init) => {
    const message = JSON.parse(String(init?.body));
    assert.equal(message.to, pending.mobile);
    code = message.message.match(/\b\d{6}\b/)?.[0] || '';
    return Response.json({ accepted: true });
  };
  try {
    await codes.storeOTP(email, otp);
    const first = await AuthController.verifyOtp(call('/api/auth/otp/verify', claim));
    assert.equal(first.status, 202);
    assert.match(code, /^\d{6}$/);
    const wrong = code === '111111' ? '111112' : '111111';
    assert.equal((await AuthController.verifyOtp(call('/api/auth/otp/verify', { ...claim, mobileOtp: wrong }))).status, 401);
    const result = await AuthController.verifyOtp(call('/api/auth/otp/verify', { ...claim, mobileOtp: code }));
    assert.equal(result.status, 200, JSON.stringify(await result.clone().json()));
    assert.equal((await result.json()).user.id, pending.id);
    assert.equal((await AuthController.verifyOtp(call('/api/auth/otp/verify', { ...claim, mobileOtp: code }))).status, 401);
  } finally { globalThis.fetch = realFetch; }
  const claimed = await db.user.findUniqueOrThrow({ where: { id: pending.id } });
  assert.equal(claimed.email, email.toLowerCase());
  assert.equal(claimed.verification_status, 'UNVERIFIED');
  assert.equal(claimed.registration_area_place_id, pending.registration_area_place_id);
  assert.equal(claimed.last_donation_date?.toISOString(), pending.last_donation_date?.toISOString());
  assert.equal(claimed.date_of_birth?.toISOString(), pending.date_of_birth?.toISOString());
  await db.user.update({ where: { id: pending.id }, data: { is_active_donor: false } });
  const repeated = await (await publish(call('/api/campaign/donors', { batch, rows: [rows[0]], staffConfirmed: true }, staffCookie))).json();
  assert.equal(repeated.results[0].status, 'duplicate');
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: pending.id } })).is_active_donor, false);
  const stats = await getPublicBotStats();
  assert.equal(stats.registeredDonors, 1000);
  assert.equal(stats.activeRegisteredDonors, 999);

  // The same staff member can refine a city-only entry exactly once without re-registering.
  const path = '/api/campaign/donors';
  assert.equal((await cityOnly(call(path))).status, 401);
  const oldKey = process.env.GEOAPIFY_API_KEY;
  delete process.env.GEOAPIFY_API_KEY;
  try {
    const [city] = await campaignLocationOptions('Chattogram', staffId);
    const [area] = await campaignLocationOptions('Rangunia, Chittagong', staffId);
    assert.equal(city.area, false);
    const input = { ...rows[0], token: city.token, mobile: '01771000000' };
    const created = await publish(call(path, { batch, rows: [input], staffConfirmed: true }, staffCookie));
    assert.equal((await created.json()).results[0].status, 'created');
    const list = await (await cityOnly(call(path, undefined, staffCookie))).json();
    assert.equal(list.rows.length, 1);
    assert.deepEqual(Object.keys(list.rows[0]).sort(), ['city','ending','id','name']);
    const id = list.rows[0].id;
    const patch = (token: string, cookie = staffCookie) => refine(new Request(call(path, { id, token }, cookie), { method: 'PATCH' }));
    assert.equal((await patch(area.token, '')).status, 401);
    assert.equal((await patch(city.token)).status, 400);
    assert.equal((await patch(token)).status, 409);
    const [other] = await campaignLocationOptions('Rangunia', adminId);
    assert.equal((await patch(other.token, adminCookie)).status, 409);
    assert.equal((await patch(area.token)).status, 200);
    assert.equal((await patch(area.token)).status, 409);
    assert.equal((await (await cityOnly(call(path, undefined, staffCookie))).json()).rows.length, 0);
    const saved = await db.user.findUniqueOrThrow({ where: { id }, include: { ServiceCities: true } });
    assert.equal(saved.registration_area, 'Rangunia');
    assert.equal(saved.ServiceCities.length, 1);
    assert.equal(saved.ServiceCities[0].neighborhood_name, 'Rangunia');
    assert.equal(saved.ServiceCities[0].lat, 22.44416);
    assert.equal(saved.is_active_donor, true);
    assert.equal((await getPublicBotStats()).individualBloodListings, stats.individualBloodListings + 1);
    const nearby = await (await donors(call('/api/public/donors?search=Rangunia&country=Bangladesh&bloodGroup=O%2B'))).json();
    assert.equal(nearby.data.length, 1);
    assert.equal(nearby.data[0].source_type, 'REGISTERED');
    for (const search of ['Rangunia, Chittagong', 'রাঙ্গুনিয়া, চট্টগ্রাম', 'Rangunia Chattogram']) {
      const page = await (await donors(call('/api/public/donors?search=' + encodeURIComponent(search) + '&country=Bangladesh&bloodGroup=O%2B'))).json();
      assert.equal(page.data.length, 1, search);
    }
  } finally { process.env.GEOAPIFY_API_KEY = oldKey; }
});
