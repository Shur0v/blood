import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { Client } from 'pg';
import { getPrisma } from '../src/backend/config/db';
import { GET as platformStats } from '../src/app/api/public/platform-stats/route';
import { GET as publicDonors } from '../src/app/api/public/donors/route';
import { GET as siteStateJson } from '../src/app/site-state.json/route';
import { GET as siteStateText } from '../src/app/site-state.txt/route';

const fixture = process.env.TEST_INDIVIDUAL_COUNT_DATABASE_URL;
test('public feeds publish listing totals without disclosing worldwide account totals', { skip: !fixture }, async () => {
  const url = new URL(fixture!);
  assert.equal(url.hostname, '127.0.0.1');
  assert.match(url.pathname, /^\/bloodnet_individual_count_test_\d+$/);
  process.env.DATABASE_URL = fixture;
  const sql = new Client({ connectionString: fixture });
  await sql.connect();
  const db = getPrisma();
  try {
    assert.equal((await sql.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'")).rows[0].count, 0);
    for (const entry of readdirSync('prisma/migrations', { withFileTypes: true }).filter(entry => entry.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) {
      await sql.query(readFileSync('prisma/migrations/' + entry.name + '/migration.sql', 'utf8'));
    }
    const location = { location_city: 'Dhaka', location_country: 'Bangladesh', location_lat: 23.8, location_lng: 90.4 };
    const manual = { ...location, source: 'TEST', added_by_admin: 'TEST' };
    await db.manualBloodDonor.create({ data: { ...manual, name: 'Blood donor', mobile: '+8801700000462', blood_group: 'O+', is_active_donor: true } });
    await db.manualOrganDonor.create({ data: { ...manual, name: 'Same individual', mobile: '+880 1700 000462', organ_type: 'Kidney' } });
    await db.manualOrganDonor.create({ data: { ...manual, name: 'Organ donor', mobile: '+8801700000463', organ_type: 'Kidney' } });
    await db.communityDonor.create({ data: { ...manual, organization_name: 'Community organization', mobile: '+8801700000464', is_active: true } });
    const before = await platformStats();
    assert.equal(before.status, 200);
    const previous = (await before.json()).data.publicNetwork;
    assert.equal(previous.individualBloodListings, 1);
    assert.equal(previous.communityListings, 1);
    const account = await db.user.create({ data: { ...location, name: 'New registrant', profile_code: 'T462', email: 'count-fixture@example.invalid', mobile: '+8801700000465', blood_group: 'A+', is_active_donor: true } });
    const after = await platformStats();
    assert.equal(after.status, 200);
    const { publicNetwork } = (await after.json()).data;
    const state = await siteStateJson();
    assert.equal(state.status, 200);
    for (const snapshot of [publicNetwork, (await state.json()).publicNetwork]) {
      assert.equal(snapshot.individualBloodListings, 2);
      assert.equal(snapshot.activeBloodDonors, 2);
      assert.equal(snapshot.totalListingCount, 3);
      assert.equal(snapshot.communityListings, 1);
      assert.equal(snapshot.sourceDefinitions.MANUAL.label, 'Individual directory record');
      assert.match(snapshot.sourceDefinitions.REGISTERED.description, /with a BloodNet account/);
      assert.doesNotMatch(JSON.stringify(snapshot), /"(?:totalRegisteredAccounts|registeredAccounts|activeRegisteredAccounts|registeredUsers|registeredDonors|manualDonorEntries)"/);
    }
    const feed = await siteStateText();
    assert.equal(feed.status, 200);
    const feedText = await feed.text();
    assert.match(feedText, /Active individual blood donor listings: 2/);
    assert.match(feedText, /Individual directory record\. An individual donor record entered by BloodNet staff/);
    assert.doesNotMatch(feedText, /(?:registered (?:donor )?accounts|manual donor entries):/i);
    const searchResponse = await publicDonors(new Request('http://localhost/api/public/donors?bloodGroup=O%2B'));
    assert.equal(searchResponse.status, 200);
    const { meta } = await searchResponse.json();
    assert.equal(meta.globalActiveDonors, 2);
    assert.equal(meta.globalTotal, 3);
    await db.user.update({ where: { id: account.id }, data: { is_active_donor: false } });
    const unavailable = (await (await platformStats()).json()).data.publicNetwork;
    assert.equal(unavailable.individualBloodListings, 1);
    assert.equal(unavailable.communityListings, 1);
  } finally {
    await db.$disconnect();
    await sql.end();
  }
});
