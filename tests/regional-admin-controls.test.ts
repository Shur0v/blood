import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { Client } from 'pg';
import { getPrisma } from '../src/backend/config/db';
import { GET as overview } from '../src/app/api/admin/dashboard-overview/route';
import { GET as registeredUsers } from '../src/app/api/admin/users/route';
import { GET as publicSupport } from '../src/app/api/public/support-section/route';
import { PATCH as switchSupport } from '../src/app/api/admin/support-section/route';
import { POST as importBloodDonors } from '../src/app/api/admin/manual-blood-donors/csv-upload/route';
import { GET as publicBloodDonors } from '../src/app/api/public/donors/route';
import { signLocationProof } from '../src/backend/utils/locationProof';
import { AuthService } from '../src/backend/services/AuthService';
import { staffCredentialVersion } from '../src/backend/utils/staffCredential';
import { signToken } from '../src/backend/utils/jwt';

const fixture = process.env.TEST_REGIONAL_ADMIN_DATABASE_URL;
const adminId = randomUUID();
const passwordHash = randomBytes(32).toString('hex');
let sql: Client | undefined;

before(async () => {
  if (!fixture) return;
  const target = new URL(fixture);
  assert.equal(target.hostname, '127.0.0.1');
  assert.equal(target.port, '55615');
  Object.assign(process.env, {
    DATABASE_URL: fixture,
    JWT_SECRET: randomBytes(32).toString('hex'),
    SMTP_HOST: 'smtp.example.invalid',
    SMTP_USER: 'bloodnet@example.invalid',
    SMTP_PASS: 'unused-test-password',
    GEOAPIFY_API_KEY: 'unused-test-location-key',
    BLOODNET_BOOK_CHECKOUT_URL: 'https://book-store.lemonsqueezy.com/checkout/buy/book-id',
    BLOODNET_PATIENT_AID_APPROVED_HOST: 'aid.example.invalid',
    BLOODNET_PATIENT_AID_CHECKOUT_BANGLADESH: 'https://aid.example.invalid/bangladesh',
    BLOODNET_PATIENT_AID_CHECKOUT_PAKISTAN: 'https://book-store.lemonsqueezy.com/checkout/buy/book-id',
  });
  sql = new Client({ connectionString: fixture });
  await sql.connect();
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n, 0);
  for (const entry of fs.readdirSync('prisma/migrations', { withFileTypes: true }).filter(row => row.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    await sql.query(fs.readFileSync('prisma/migrations/' + entry.name + '/migration.sql', 'utf8'));
  }
  await getPrisma().adminUser.create({ data: { id: adminId, admin_id: 'fixture-admin', password: passwordHash, role: 'ADMIN' } });
});

after(async () => {
  if (!sql) return;
  await getPrisma().$disconnect();
  await sql.end();
});

function req(path: string, options: { admin?: boolean; aid?: boolean; origin?: string } = {}) {
  const { admin = true, aid, origin = 'http://localhost' } = options;
  const headers: Record<string, string> = { origin, 'Content-Type': 'application/json' };
  if (admin) headers.authorization = 'Bearer ' + signToken({
    user_id: adminId, role: 'ADMIN', credential_version: staffCredentialVersion(adminId, passwordHash),
  });
  return new Request('http://localhost/api/' + path, {
    method: aid === undefined ? 'GET' : 'PATCH', headers,
    body: aid === undefined ? undefined : JSON.stringify({ patientAid: aid }),
  });
}

async function payload(response: Response) {
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}

test('Overview and user pagination use profile country independently of service cities', { skip: !fixture }, async () => {
  const db = getPrisma();
  const countries = ['Bangladesh', 'India', 'Pakistan', 'Nepal', 'U.S.A.', ''];
  const accounts = await Promise.all(countries.map((country, index) => db.user.create({ data: {
    profile_code: String(2000 + index), name: 'Account ' + index, email: `region-${index}@example.invalid`,
    mobile: '+88017112345' + index, blood_group: 'O+', location_country: country, location_city: 'Fixture city',
    location_lat: 0, location_lng: 0,
  } })));
  await db.userServiceCity.createMany({ data: ['New Delhi', 'Mumbai'].map(city => ({
    user_id: accounts[0].id, country: 'India', city, formatted_location: city, lat: 0, lng: 0,
    provider_place_id: city, locked_until: new Date(),
  })) });
  const manual = { location_city: 'Fixture city', location_lat: 0, location_lng: 0, source: 'TEST', added_by_admin: 'TEST' };
  await db.manualBloodDonor.createMany({ data: [
    { ...manual, name: 'Active manual donor', mobile: '+8801712345601', blood_group: 'O+', location_country: 'India' },
    { ...manual, name: 'Inactive manual donor', mobile: '+8801712345602', blood_group: 'O+', location_country: 'India', is_active_donor: false },
  ] });
  await db.communityDonor.createMany({ data: [
    { ...manual, organization_name: 'India community', mobile: '+8801712345603', location_country: 'India' },
    { ...manual, organization_name: 'Inactive community', mobile: '+8801712345604', location_country: 'India', is_active: false },
    { ...manual, organization_name: 'USA community', mobile: '+8801712345605', location_country: 'U.S.A.' },
  ] });
  await db.report.create({ data: { target_type: 'USER', target_id: accounts[1].id, message: 'Synthetic report' } });
  await db.analyticsClickLog.createMany({ data: ['/india', '/india/cities/mumbai', '/indiana', '/pakistan'].map(page => ({
    page, component: 'Fixture action', device_type: 'desktop',
  })) });
  for (const [index, scope] of ['bangladesh', 'india', 'pakistan', 'nepal', 'us'].entries()) {
    const { data } = await payload(await overview(req('admin/dashboard-overview?region=' + scope)));
    assert.equal(data.kpis.totalRegisteredUsers, 1);
    assert.equal(data.kpis.totalActiveDonors, scope === 'india' ? 2 : 1);
    assert.equal(data.kpis.communityListings, scope === 'india' || scope === 'us' ? 1 : 0);
    assert.equal(data.directory.serviceCoverage, scope === 'india' ? 1 : 0);
    assert.equal(data.traffic.todayClicks, scope === 'india' ? 2 : scope === 'pakistan' ? 1 : 0);
    assert.equal(data.kpis.reportsSubmitted, scope === 'india' ? 1 : 0);
    const users = await payload(await registeredUsers(req('admin/users?limit=1&region=' + scope)));
    assert.equal(users.pagination.total, 1);
    assert.deepEqual(users.data.map((row: { id: string }) => row.id), [accounts[index].id]);
  }
  const { data: global } = await payload(await overview(req('admin/dashboard-overview?region=global')));
  assert.equal(global.kpis.totalActiveDonors, accounts.length + 1);
  assert.equal(global.kpis.communityListings, 2);
  assert.equal((await overview(req('admin/dashboard-overview?region=invalid'))).status, 400);
  assert.equal((await overview(req('admin/dashboard-overview?region=india', { admin: false }))).status, 401);
});

test('Patient Aid changes one scope and uses a different validated checkout', { skip: !fixture }, async () => {
  const path = 'public/support-section?region=bangladesh';
  const adminPath = 'admin/support-section?region=bangladesh';
  assert.equal((await payload(await publicSupport(req(path)))).data.patientAid, false);
  assert.equal((await switchSupport(req(adminPath, { aid: true, origin: 'https://other.invalid' }))).status, 403);
  assert.equal((await switchSupport(req('admin/support-section?region=pakistan', { aid: true }))).status, 409);
  assert.equal((await payload(await switchSupport(req(adminPath, { aid: true })))).data.patientAid, true);
  for (const scope of ['global', 'india', 'pakistan', 'nepal', 'us']) {
    assert.equal((await payload(await publicSupport(req('public/support-section?region=' + scope)))).data.patientAid, false);
  }
  const redirect = await publicSupport(req(path + '&checkout=aid'));
  assert.equal(redirect.status, 303);
  assert.equal(redirect.headers.get('location'), 'https://aid.example.invalid/bangladesh');
  assert.equal((await publicSupport(req(path + '&checkout=book'))).status, 404);
  await payload(await switchSupport(req(adminPath, { aid: false })));
  assert.equal((await publicSupport(req(path + '&checkout=book'))).headers.get('location'),
    'https://book-store.lemonsqueezy.com/checkout/buy/book-id');
});

test('bulk donor CSV verifies quoted areas, retains city scope and supports private area search', { skip: !fixture }, async (t) => {
  const previousKey = process.env.GEOAPIFY_API_KEY;
  process.env.GEOAPIFY_API_KEY = 'fixture-location-provider';
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEOAPIFY_API_KEY;
    else process.env.GEOAPIFY_API_KEY = previousKey;
  });
  const city = { city: 'Cumilla', country: 'Bangladesh', country_code: 'bd', county: 'Cumilla District',
    state: 'Chattogram Division', result_type: 'city', place_id: 'fixture-cumilla', lat: 23.46, lon: 91.18 };
  const area = { ...city, name: 'Kotbari', suburb: 'Kotbari', result_type: 'suburb', place_id: 'fixture-kotbari', lat: 23.42, lon: 91.12 };
  const town = { ...city, city: 'Barura', result_type: 'town', place_id: 'fixture-barura', lat: 23.38, lon: 91.07 };
  const marketTown = { ...city, city: 'Daudkandi', result_type: 'town', place_id: 'fixture-daudkandi' };
  const village = { ...marketTown, village: 'Elliotganj', name: 'Elliotganj', result_type: 'village', place_id: 'fixture-elliotganj', lat: 23.55, lon: 90.86 };
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    const query = new URL(input).searchParams.get('text')?.toLowerCase() || '';
    return Response.json({ results: query.includes('elliotganj') ? [village, marketTown] : query.includes('daudkandi') ? [marketTown]
      : query.includes('kotbari') ? [area, city] : query.includes('barura') ? [town] : query.includes('cumilla') ? [city] : [] });
  });
  const request = (csvText: string, preview = false) => new Request('http://localhost/api/admin/manual-blood-donors/csv-upload', {
    method: 'POST', headers: req('admin/dashboard-overview').headers, body: JSON.stringify({ csvText, preview }),
  });
  const { data } = await payload(await importBloodDonors(request([
    'Name,Location,Blood Group,Number',
    '"Md. Test, Jr.","Kotbari, Comilla, Bangladesh",O+,01712345672',
    'Legacy city,Dhaka,B-,01812345673',
    'Wrong city,"Kotbari, Dhaka, Bangladesh",O+,01612345675',
    'Unknown area,"Unknown Fixture Place, Cumilla, Bangladesh",O+,01712345676',
    'Duplicate,"Kotbari, Comilla, Bangladesh",O+,01712345672',
  ].join('\r\n'))));
  assert.equal(data.createdCount, 2);
  assert.equal(data.failedCount, 3);
  assert.match(data.failures[0].reason, /Could not verify/);
  assert.match(data.failures[2].reason, /Duplicate/);
  const stored = await getPrisma().manualBloodDonor.findUniqueOrThrow({ where: { mobile: '+8801712345672' } });
  assert.equal(stored.name, 'Md. Test, Jr.');
  assert.equal(stored.location_city, 'Cumilla');
  assert.equal(stored.location_formatted, 'Kotbari, Cumilla, Bangladesh');
  assert.equal(stored.location_lat, area.lat);
  assert.equal(stored.location_lng, area.lon);
  assert.deepEqual(stored.health_data, { isBulkCsvEntry: true, importArea: { name: 'Kotbari', placeId: area.place_id } });
  const result = await payload(await publicBloodDonors(new Request('http://localhost/api/public/donors?country=Bangladesh&search=Kotbari')));
  assert.deepEqual(result.data.map((row: { id: string }) => row.id), [stored.id]);
  assert.doesNotMatch(JSON.stringify(result.data), /internal_(area|lat|lng)|fixture-kotbari/);

  const extra = [
    'Town donor,"Barura, Cumilla District, Chattogram Division, Bangladesh",B-,০১৭১২৩৪৫৬৭৭',
    'Area donor,"Kotbari, Cumilla, Cumilla District, Chattogram Division, Bangladesh",O+,01712345678',
    'Village donor,"Elliotganj, Daudkandi, Cumilla District, Bangladesh",O+,01712345680',
    'Wrong district,"Barura, Dhaka District, Bangladesh",B-,01712345679',
    'Masked phone,"Barura, Cumilla District, Bangladesh",B-,PHONE_R01',
  ].join('\n');
  const checked = (await payload(await importBloodDonors(request(extra, true)))).data;
  assert.equal(checked.verifiedCount, 3);
  assert.equal(checked.createdCount, 0);
  assert.equal(checked.verifiedLocations[0].verified, 'Barura, Bangladesh');
  assert.equal(checked.verifiedLocations[1].verified, 'Kotbari, Cumilla, Bangladesh');
  assert.equal(checked.verifiedLocations[2].verified, 'Elliotganj, Daudkandi, Bangladesh');
  assert.match(checked.failures[0].reason, /parent locations/);
  assert.match(checked.failures[1].reason, /phone placeholder/);
  assert.equal(await getPrisma().manualBloodDonor.count({ where: { mobile: '+8801712345677' } }), 0);
  const uploaded = (await payload(await importBloodDonors(request(extra)))).data;
  assert.equal(uploaded.createdCount, 3);
  const storedTown = await getPrisma().manualBloodDonor.findUniqueOrThrow({ where: { mobile: '+8801712345677' } });
  assert.equal(storedTown.location_city, 'Barura');
  assert.equal(storedTown.location_lat, town.lat);
  const storedVillage = await getPrisma().manualBloodDonor.findUniqueOrThrow({ where: { mobile: '+8801712345680' } });
  assert.equal(storedVillage.location_city, 'Daudkandi');
  assert.equal(storedVillage.location_lat, village.lat);
});

test('manual donor claims require email and mobile codes before creating a single account', { skip: !fixture }, async (t) => {
  const { POST: verifyRegistration } = await import('../src/app/api/auth/otp/verify/route');
  const db = getPrisma();
  const email = 'campaign-claim@example.invalid';
  const mobile = '+8801712345690';
  const city = { city: 'Dhaka', country: 'Bangladesh', formatted_location: 'Dhaka, Bangladesh', latitude: 23.81, longitude: 90.41, provider_place_id: 'campaign-claim-test' };
  const listing = await db.manualBloodDonor.create({ data: {
    name: 'Campaign fixture', mobile, blood_group: 'A+', location_city: city.city, location_country: city.country,
    location_lat: city.latitude, location_lng: city.longitude, source: 'TEST', added_by_admin: 'TEST',
  } });
  await new AuthService().storeOTP(email, '123456');
  const submit = (extra: Record<string, unknown> = {}) => verifyRegistration(new Request('http://localhost/api/auth/otp/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      mode: 'register', email, otp: '123456', name: 'Campaign fixture', mobile, bloodGroup: 'A+',
      dateOfBirth: '2000-01-01T00:00:00.000Z', locations: [{ ...city, token: signLocationProof(city) }], ...extra,
    }),
  }));

  const gateway = 'https://sms.example.invalid/send';
  const gatewayVars = ['CAMPAIGN_SMS_GATEWAY_URL', 'CAMPAIGN_SMS_GATEWAY_TOKEN'] as const;
  const previous = gatewayVars.map(key => process.env[key]);
  for (const key of gatewayVars) delete process.env[key];
  t.after(() => gatewayVars.forEach((key, index) => {
    const value = previous[index];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }));
  assert.equal((await submit()).status, 503);
  assert.equal(await db.user.count({ where: { mobile } }), 0);

  process.env.CAMPAIGN_SMS_GATEWAY_URL = gateway;
  process.env.CAMPAIGN_SMS_GATEWAY_TOKEN = 'test-token';
  let code = '';
  const sms = t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(String(url), gateway);
    const message = JSON.parse(String(init.body));
    assert.equal(message.to, mobile);
    code = message.message.match(/\b\d{6}\b/)?.[0] ?? '';
    return Response.json({ accepted: true });
  });
  assert.equal((await submit({ otp: '654321' })).status, 401);
  assert.equal(sms.mock.callCount(), 0);
  const challenge = await submit();
  assert.equal(challenge.status, 202);
  assert.equal((await challenge.json()).code, 'MOBILE_OTP_REQUIRED');
  assert.equal(challenge.headers.get('set-cookie'), null);
  assert.match(code, /^\d{6}$/);
  assert.equal(await db.user.count({ where: { mobile } }), 0);
  assert.equal((await submit({ mobileOtp: code === '111111' ? '111112' : '111111' })).status, 401);

  const completed = await submit({ mobileOtp: code });
  assert.equal(completed.status, 200);
  assert.match(completed.headers.get('set-cookie') || '', /bloodnet_session=/);
  assert.equal(await db.user.count({ where: { mobile } }), 1);
  assert.equal((await db.manualBloodDonor.findUniqueOrThrow({ where: { id: listing.id } })).is_active_donor, false);
  assert.equal((await submit({ mobileOtp: code })).status, 401);

  const newEmail = 'ordinary-signup@example.invalid';
  await new AuthService().storeOTP(newEmail, '123456');
  assert.equal((await submit({ email: newEmail, mobile: '+8801712345691' })).status, 200);
  assert.equal(sms.mock.callCount(), 1);
});
