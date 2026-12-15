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
    result_type: 'city', place_id: 'fixture-cumilla', lat: 23.46, lon: 91.18 };
  const area = { ...city, name: 'Kotbari', suburb: 'Kotbari', result_type: 'suburb', place_id: 'fixture-kotbari', lat: 23.42, lon: 91.12 };
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    const query = new URL(input).searchParams.get('text')?.toLowerCase() || '';
    return Response.json({ results: query.includes('kotbari') ? [area, city] : query.includes('cumilla') ? [city] : [] });
  });
  const request = (csvText: string) => new Request('http://localhost/api/admin/manual-blood-donors/csv-upload', {
    method: 'POST', headers: req('admin/dashboard-overview').headers, body: JSON.stringify({ csvText }),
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
});
