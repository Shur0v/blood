import { incidentRetention } from '../src/backend/scripts/incidentRetention';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { TOTP, Secret } from 'otpauth';
import { getPrisma } from '../src/backend/config/db';
import { signToken } from '../src/backend/utils/jwt';
import { staffCredentialVersion } from '../src/backend/utils/staffCredential';
import { deck, manage, session } from '../src/connected/access';
import { metrics, submit, review } from '../src/connected/incidents';
import { areas } from '../src/connected/areas';
import { trend } from '../src/connected/rules';
import chapters from '../src/connected/chapters.server.json';
import sharp from 'sharp';

test('Bilingual story inventory and review thresholds', () => {
  assert.deepEqual(
    Object.values(chapters).map((c) => c.length),
    [12, 17, 10, 9, 12],
  );
  for (const c of Object.values(chapters).flat()) {
    assert.ok(c.title && c.body && c.notes && c.visible);
    assert.match(c.bn + c.detail + c.notesBn, /[অ-হ]/);
  }
  assert.equal(new Set(areas.map((a) => a.id)).size, 507);
  assert.equal(trend(15, 10, 10).flag, true);
  assert.equal(trend(15, 10, 9).flag, false);
  assert.equal(trend(15, 0, 10).percent, null);
});
test(
  'Isolated portal and incident integration',
  { skip: process.env.BN_CONNECTED_TEST !== '1' },
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    assert.equal(url.hostname, '127.0.0.1');
    assert.equal(url.port, '55477');
    assert.equal(url.pathname, '/postgres');
    const db = getPrisma();
    const id = randomUUID(),
      password = randomUUID();
    await db.adminUser.create({ data: { id, admin_id: id, password, role: 'ADMIN' } });
    const cookie =
      'bloodnet_session=' +
      signToken({ user_id: id, role: 'ADMIN', credential_version: staffCredentialVersion(id, password) });
    const call = (path: string, auth = '', body?: object) =>
      new NextRequest('http://127.0.0.1:3189/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { cookie: auth },
        body: body ? JSON.stringify(body) : undefined,
      });
    const admin = (body: object) => manage(call('admin/presentations', cookie, body));
    const expires = new Date(Date.now() + 86400000);
    const credentials = await (
      await admin({ id, action: 'create', starts: new Date(0), expires, scopes: ['corporate'] })
    ).json();
    assert.ok(credentials.password);
    const signin = await session(call('presentations/session', '', { id, password: credentials.password }));
    assert.equal(signin.status, 200, await signin.clone().text());
    const access = signin.headers.get('set-cookie')!.split(';')[0];
    const read = (slug: string) => deck(call('presentations/' + slug, access), slug);
    assert.equal((await read('corporate')).status, 200);
    assert.equal((await read('government')).status, 401);
    assert.equal((await read('overview')).status, 200);
    const grant = await db.presentationAccess.findUniqueOrThrow({ where: { id } });
    await db.presentationAccess.update({ where: { id }, data: { expires: new Date(0) } });
    assert.equal((await read('corporate')).status, 401);
    await db.presentationAccess.update({ where: { id }, data: { expires: grant.expires } });
    assert.equal((await deck(call('presentations/corporate?preview=1', access), 'corporate')).status, 401);
    assert.equal((await admin({ action: 'suspend', id })).status, 200);
    assert.equal((await read('corporate')).status, 401);
    assert.equal((await admin({ action: 'resume', id })).status, 200);
    assert.equal((await read('corporate')).status, 401);
    const fresh = await session(call('presentations/session', '', { id, password: credentials.password }));
    const newAccess = fresh.headers.get('set-cookie')!.split(';')[0];
    assert.equal((await deck(call('presentations/corporate', newAccess), 'corporate')).status, 200);
    await admin({ action: 'revoke', id });
    assert.equal((await deck(call('presentations/corporate', newAccess), 'corporate')).status, 401);
    const edition = await db.presentation.findUnique({ where: { slug: 'overview' } });
    assert.equal(edition, null);
    const draft = chapters.overview.map((ch, index) =>
      index === 0 ? { ...ch, title: 'Draft title', animation: 'fade' } : { ...ch, visible: index !== 1 },
    );
    const current = async () =>
      (await db.presentation.findUniqueOrThrow({ where: { slug: 'overview' } })).updatedAt.toISOString();
    const publish = async (action: string, revision?: string) =>
      admin({ slug: 'overview', action, revision, updated: await current() });
    assert.equal((await admin({ action: 'save', slug: 'overview', updated: null, draft })).status, 200);
    assert.equal((await admin({ action: 'save', slug: 'overview', updated: null, draft })).status, 409);
    assert.equal((await (await read('overview')).json()).chapters.length, 9);
    const preview = await (await deck(call('presentations/overview?preview=1', cookie), 'overview')).json();
    assert.equal(preview.chapters[0].title, 'Draft title');
    assert.equal(preview.chapters.length, 8);
    assert.equal((await publish('publish')).status, 200);
    assert.equal((await (await read('overview')).json()).chapters.length, 8);
    const revision = await db.presentationRevision.findFirstOrThrow({ where: { actor: id } });
    assert.equal((await publish('withdraw')).status, 200);
    assert.equal((await read('overview')).status, 404);
    assert.equal((await publish('restore', revision.id)).status, 200);
    assert.equal((await (await read('overview')).json()).chapters.length, 9);
    await db.presentationRevision.deleteMany({ where: { actor: id } });
    await db.presentation.delete({ where: { slug: 'overview' } });
    assert.equal((await read('corporate')).status, 401);
    const used = await db.communityIncident.findMany({ select: { area: true } });
    const area = areas.find((a) => !used.some((r) => r.area === a.id))!.id;
    const viewer = await (
      await admin({
        action: 'viewer',
        id,
        area,
        institution: 'Example',
        evidence: 'Demo verification',
        expires,
      })
    ).json();
    const code = new TOTP({ secret: Secret.fromBase32(viewer.secret) }).generate();
    const official = await session(
      call('government/session', '', { id, password: viewer.password, code }),
      true,
    );
    assert.equal(official.status, 200);
    const gov = official.headers.get('set-cookie')!.split(';')[0];
    const map = () => metrics(call('government/incidents/map', gov), true);
    assert.equal((await metrics(call('government/incidents/map', access), true)).status, 401);
    const end = (await (await map()).json()).end;
    const cases = Array.from({ length: 6 }, (_, i) => ({
      id: randomUUID(),
      reporter: randomUUID(),
      area: i === 5 ? areas[506].id : area,
      createdAt: new Date(end - 100000),
      observed: new Date(),
      category: 'Other',
    }));
    await db.communityIncident.createMany({ data: cases.slice(0, 4) });
    assert.equal((await (await map()).json()).rows.length, 0);
    await db.communityIncident.createMany({ data: cases.slice(4) });
    const rows = (await (await map()).json()).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 5);
    assert.ok(!('reporter' in rows[0]));
    assert.equal((await review(call('admin/incidents', gov))).status, 401);
    const user = await db.user.create({
      data: {
        name: 'Synthetic',
        email: id + '@example.invalid',
        mobile: id,
        profile_code: id.slice(0, 4).toUpperCase(),
        blood_group: 'B+',
        location_country: 'Bangladesh',
        location_city: 'Dhaka',
        location_lat: 23,
        location_lng: 90,
      },
    });
    const data = new FormData();
    for (const [name, value] of Object.entries({
      id,
      area,
      category: 'Other',
      description: 'Synthetic observation for testing',
      observed: new Date().toISOString(),
      faith: 'on',
    }))
      data.set(name, value);
    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: 'red' } })
      .png()
      .toBuffer();
    data.append('photos', new Blob([new Uint8Array(image)]), 'demo.png');
    const post = () =>
      submit(
        new NextRequest('http://127.0.0.1:3189/api/incidents', {
          method: 'POST',
          headers: { cookie: 'bloodnet_session=' + signToken({ role: 'USER', user_id: user.id }) },
          body: data,
        }),
      );
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 200);
    assert.equal(await db.incidentAttachment.count({ where: { incident: id } }), 1);
    assert.equal(
      (await review(call('admin/incidents', cookie, { state: 'Reviewing', note: 'Test review' }), id)).status,
      200,
    );
    assert.equal(
      (await review(call('admin/incidents', cookie, { state: 'Confirmed', note: 'Invalid transition' }), id))
        .status,
      409,
    );

    const manager = randomUUID();
    await db.adminUser.create({ data: { id: manager, admin_id: manager, role: 'MANAGER', password } });
    const managerAuth =
      'bloodnet_session=' +
      signToken({
        user_id: manager,
        role: 'MANAGER',
        credential_version: staffCredentialVersion(manager, password),
      });
    const queue = () => review(call('incidents/review', managerAuth));
    const photo = (await db.incidentAttachment.findFirstOrThrow({ where: { incident: id } })).id;
    const getPhoto = () => review(call('incidents/review?photo=' + photo, managerAuth));
    assert.equal((await queue()).status, 403);
    assert.equal((await admin({ action: 'grantStaff', id: manager, expires, role: 'Reviewer' })).status, 200);
    assert.equal((await (await queue()).json()).rows.length, 0);
    assert.notEqual((await getPhoto()).status, 200);
    assert.equal(
      (
        await review(
          call('admin/incidents', cookie, {
            state: 'Reviewing',
            note: 'Assign test case',
            assigned: manager,
          }),
          id,
        )
      ).status,
      200,
    );
    assert.equal((await (await queue()).json()).rows.length, 1);
    assert.equal((await getPhoto()).status, 200);
    assert.equal(
      (
        await review(
          call('incidents/review', managerAuth, {
            state: 'Reviewing',
            note: 'Unapproved assignment',
            assigned: id,
          }),
          id,
        )
      ).status,
      403,
    );
    assert.equal((await admin({ action: 'removeStaff', id: manager })).status, 200);
    assert.equal((await getPhoto()).status, 403);
    assert.equal((await queue()).status, 403);
    await db.adminUser.delete({ where: { id: manager } });
    const closed = new Date(Date.now() - 400 * 86400000);
    await db.communityIncident.update({ where: { id }, data: { closed, hold: true } });
    assert.equal((await incidentRetention()).eligibleFiles, 0);
    await db.communityIncident.update({ where: { id }, data: { hold: false } });
    assert.equal((await incidentRetention()).eligibleFiles, 1);
    assert.equal(await db.incidentAttachment.count({ where: { incident: id } }), 1);
    assert.equal((await incidentRetention(true)).eligibleDetails, 1);
    assert.equal(await db.incidentAttachment.count({ where: { incident: id } }), 0);
    const aged = await db.communityIncident.findUniqueOrThrow({ where: { id } });
    assert.equal(aged.description, null);
    assert.equal(aged.reporter, null);
    await db.incidentAttachment.deleteMany({ where: { incident: id } });
    await db.incidentReviewEvent.deleteMany({ where: { incident: id } });
    await db.communityIncident.deleteMany({ where: { id: { in: [id, ...cases.map((r) => r.id)] } } });
    await db.user.delete({ where: { id: user.id } });
    await db.adminUser.delete({ where: { id } });
    await db.incidentViewerGrant.delete({ where: { id } });
    await db.presentationAccess.delete({ where: { id } });
    await db.$disconnect();
  },
);
