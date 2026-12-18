import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, randomUUID } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { Secret, TOTP } from 'otpauth';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import {
  medicalOrigin,
  privateHeaders,
  MedicalError,
  encryptMedical,
  decryptMedical,
} from '@/src/backend/utils/medicalPrivacy';
import { securityDigest, securityRateLimit, securityJson } from '@/src/backend/utils/security';
import { requireActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { getPublicBotStats } from '@/src/backend/services/seoData';
import defaults from './chapters.server.json';
import { areas } from './areas';
export const ok = (data: unknown) => NextResponse.json(data, { headers: privateHeaders });
export function failure(e: unknown) {
  const status = e instanceof MedicalError ? e.status : e instanceof z.ZodError ? 400 : 409;
  return NextResponse.json(
    {
      error:
        e instanceof MedicalError
          ? e.message
          : status === 400
            ? 'Check the required fields.'
            : 'Unable to complete request. Check the record and retry.',
    },
    { status, headers: privateHeaders },
  );
}
const login = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.-]{3,60}$/);
const slug = z.enum(['corporate', 'overview', 'fundraising', 'government', 'hospitals']);
const cookie = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge,
});
const random = () => randomBytes(32).toString('base64url');
const denied = () => new MedicalError('Sign in with valid access for this presentation.', 401);
export async function session(req: NextRequest, gov = false) {
  try {
    medicalOrigin(req);
    const db = getPrisma(),
      name = gov ? 'bnOfficial' : 'bnDeck';
    const token = req.cookies.get(name)?.value;
    if (req.method === 'DELETE') {
      if (token) {
        const digest = securityDigest(token);
        if (gov)
          await db.incidentViewerGrant.updateMany({ where: { session: digest }, data: { session: null } });
        else await db.presentationSession.deleteMany({ where: { digest } });
      }
      const res = ok({});
      res.cookies.set(name, '', cookie(0));
      return res;
    }
    const { id, password, code } = z
      .object({ id: login, password: z.string().min(1).max(70), code: z.string().optional() })
      .parse(await securityJson(req, 2048));
    await securityRateLimit(name, id, 10, 900000);
    await securityRateLimit(name + '-ip', req.headers.get('x-real-ip') || 'shared', 100, 900000);
    const key = random(),
      digest = securityDigest(key),
      now = new Date(),
      ttl = gov ? 1800 : 14400;
    const expires = new Date(Date.now() + ttl * 1000);
    const event = (action: string) =>
      db.presentationAccessEvent.create({ data: { login: id, event: name + ' ' + action } });
    if (gov) {
      const account = await db.incidentViewerGrant.findUnique({ where: { id } });
      if (
        !account ||
        account.disabled ||
        account.expires <= now ||
        !(await compare(password, account.hash)) ||
        !code
      )
        throw denied();
      const otp = new TOTP({
        secret: Secret.fromHex(decryptMedical(account.secret, 'viewer:' + id).toString('hex')),
      });
      const time = Date.now();
      if (otp.validate({ token: code, timestamp: time, window: 0 }) !== 0) throw denied();
      const lastStep = BigInt(Math.floor(time / 30000));
      const result = await db.incidentViewerGrant.updateMany({
        where: { id, disabled: false, lastStep: { lt: lastStep } },
        data: { session: digest, sessionEnd: expires, lastStep },
      });
      if (!result.count) throw denied();
    } else {
      const account = await db.presentationAccess.findUnique({ where: { id } });
      if (
        !account ||
        account.disabled ||
        account.revoked ||
        account.starts > now ||
        account.expires <= now ||
        !(await compare(password, account.hash))
      ) {
        await event('failed');
        throw denied();
      }
      await db.presentationSession.create({ data: { digest, version: account.version, login: id, expires } });
    }
    await event('signed in');
    const res = ok({});
    res.cookies.set(name, key, cookie(ttl));
    return res;
  } catch (e) {
    return failure(e);
  }
}
// Isolated presentation previews may only read the published network summary.
async function networkSummary() {
  if (process.env.PRESENTATION_PUBLIC_STATS !== '1') return getPublicBotStats();
  const response = await fetch('https://bloodnet.live/site-state.json', {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const count = z.number().int().nonnegative();
  return z
    .object({
      individualBloodListings: count,
      communityListings: count,
      activeCountries: count,
      activeCities: count,
      generatedAt: z.string().datetime(),
    })
    .parse((await response.json()).publicNetwork);
}
export async function deck(req: NextRequest, key: string) {
  try {
    const id = slug.parse(key),
      db = getPrisma(),
      now = new Date();
    const preview = req.nextUrl.searchParams.has('preview');
    let brand: unknown = null;
    if (preview)
      await requireActiveAdmin(req).then((s) => {
        if (s.role !== 'ADMIN') throw denied();
      });
    else if (id !== 'overview') {
      const token = req.cookies.get('bnDeck')?.value;
      if (!token) throw denied();
      const session = await db.presentationSession.findUnique({ where: { digest: securityDigest(token) } });
      if (!session || session.expires <= now) throw denied();
      const grant = await db.presentationAccess.findUnique({ where: { id: session.login } });
      if (
        !grant ||
        grant.version !== session.version ||
        grant.disabled ||
        grant.revoked ||
        grant.starts > now ||
        grant.expires <= now ||
        !grant.scopes.includes(id)
      )
        throw denied();
      if (id === 'corporate' || id === 'hospitals') brand = grant.brand;
    }
    const saved = await db.presentation.findUnique({ where: { slug: id } });
    const chapters = saved ? (preview ? saved.draft : saved.published) : defaults[id];
    if (!chapters) throw new MedicalError('Presentation withdrawn.', 404);
    const stats = await networkSummary().catch(() => null);
    const names =
      id === 'corporate'
        ? ['Riverstone Bank', 'NovaLink Telecom', 'Everleaf Industries', 'BrightPath Technologies']
        : id === 'hospitals'
          ? ['MeadowBridge Medical Centre', 'Greenhaven General Hospital', 'NorthRiver Diagnostics']
          : [];
    const brands = names.map((name, i) => ({ name, color: ['#134a91', '#90429a', '#13774b', '#9b4912'][i] }));
    if (brand) brands.unshift(brand as { name: string; color: string });
    const packages =
      id === 'corporate'
        ? [
            ['Campaign', 'প্রচার', '৳50,000–150,000'],
            ['Supporting', 'সহায়ক', '৳200,000–500,000'],
            ['Category', 'বিভাগ', '৳500,000–1,000,000'],
            ['National', 'জাতীয়', '৳1,000,000–2,000,000'],
            ['Founding', 'প্রতিষ্ঠাতা', '—'],
          ]
        : id === 'hospitals'
          ? [
              ['Verified', 'যাচাইকৃত', '—'],
              ['Local', 'স্থানীয়', '৳5,000'],
              ['Official', 'অফিসিয়াল', '৳10,000'],
              ['Strategic', 'কৌশলগত', '৳15,000+'],
            ]
          : [];
    return ok({
      chapters: z
        .array(chapter)
        .parse(chapters)
        .filter((c) => c.visible),
      brand,
      brands,
      packages,
      stats: stats && [
        stats.individualBloodListings,
        stats.communityListings,
        stats.activeCountries,
        stats.activeCities,
        stats.generatedAt,
      ],
    });
  } catch (e) {
    return failure(e);
  }
}
const line = z.string().trim().min(1).max(600);
const chapter = z
  .object({
    title: line,
    body: line,
    bn: line,
    detail: line,
    notes: line,
    notesBn: line,
    scene: line,
    animation: z.enum(['rise', 'fade', 'static']).optional(),
    picture: z
      .enum(['', 'volunteer', 'team', 'clinic', 'ward', 'reception', 'physician', 'earth'])
      .optional(),
    source: z.string().max(250).optional(),
    visible: z.boolean(),
  })
  .strict();
export async function manage(req: NextRequest) {
  try {
    const { user_id: actor } = await requireActiveAdmin(req);
    medicalOrigin(req);
    const db = getPrisma();
    if (req.method === 'GET') {
      const key = slug.parse(req.nextUrl.searchParams.get('slug') || 'overview');
      const saved = await db.presentation.findUnique({ where: { slug: key } });
      return ok({
        staff: await db.adminUser.findMany({
          where: { role: 'MANAGER' },
          select: { id: true, admin_id: true },
        }),
        grants: await db.incidentStaff.findMany(),
        draft: saved?.draft ?? defaults[key],
        updated: saved?.updatedAt ?? null,
        live: !saved || !!saved.published,
        revisions: await db.presentationRevision.findMany({
          where: { slug: key },
          select: { id: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        accounts: await db.presentationAccess.findMany({ omit: { hash: true, version: true } }),
        viewers: await db.incidentViewerGrant.findMany({
          select: { id: true, institution: true, area: true, disabled: true, expires: true },
        }),
        events: await db.presentationAccessEvent.findMany({ orderBy: { at: 'desc' }, take: 40 }),
      });
    }
    const data = await securityJson(req, 256000);
    const action = String(data.action);
    if (['save', 'publish', 'withdraw', 'restore'].includes(action)) {
      const key = slug.parse(data.slug);
      await db.$transaction(
        async (tx) => {
          const saved = await tx.presentation.findUnique({ where: { slug: key } });
          if ((saved?.updatedAt.toISOString() ?? null) !== data.updated)
            throw new MedicalError('Reload before editing this version.', 409);
          const prior = saved ? saved.published : defaults[key];
          const revision =
            action === 'restore'
              ? await tx.presentationRevision.findFirstOrThrow({
                  where: { slug: key, id: z.string().uuid().parse(data.revision) },
                })
              : null;
          const draft = z
            .array(chapter)
            .min(1)
            .max(40)
            .parse(revision?.content ?? (action === 'save' ? data.draft : (saved?.draft ?? defaults[key])));
          if (
            !draft.some((c) => c.visible) ||
            draft.some((c) => !defaults[key].some((d) => d.scene === c.scene))
          )
            throw new MedicalError('Check chapter visibility and scenes.');
          if (prior && action !== 'save')
            await tx.presentationRevision.create({ data: { slug: key, actor, content: prior } });
          const published =
            action === 'withdraw' ? Prisma.DbNull : action === 'save' ? (prior ?? Prisma.DbNull) : draft;
          await tx.presentation.upsert({
            where: { slug: key },
            create: { slug: key, draft, published },
            update: { draft, published },
          });
        },
        { isolationLevel: 'Serializable' },
      );
      return ok({});
    }
    if (action === 'grantStaff' || action === 'removeStaff') {
      const id = z.string().uuid().parse(data.id);
      await db.adminUser.findFirstOrThrow({ where: { id, role: 'MANAGER' } });
      const grant =
        action === 'grantStaff'
          ? {
              role: z.enum(['Reviewer', 'Supervisor']).parse(data.role),
              expires: z.coerce.date().min(new Date()).parse(data.expires),
            }
          : null;
      await db.$transaction([
        grant
          ? db.incidentStaff.upsert({ where: { id }, create: { id, ...grant }, update: grant })
          : db.incidentStaff.deleteMany({ where: { id } }),
        db.presentationAccessEvent.create({
          data: {
            login: id,
            event: (grant ? 'Incident ' + grant.role : 'Incident access revoked') + ' by ' + actor,
          },
        }),
      ]);
      return ok({});
    }
    const id = login.parse(data.id);
    const password = random().slice(0, 24);
    if (action === 'create' || action === 'viewer') {
      const expires = z.coerce.date().min(new Date()).parse(data.expires);
      const encoded = await hash(password, 12);
      if (action === 'viewer') {
        const area = line.parse(data.area);
        if (area !== 'BGD' && !areas.some((a) => a.id === area || a.id.startsWith(area + '.')))
          throw new MedicalError('Invalid area');
        const secret = new Secret({ size: 20 });
        await db.incidentViewerGrant.create({
          data: {
            id,
            area,
            expires,
            hash: encoded,
            institution: line.parse(data.institution),
            evidence: line.parse(data.evidence),
            approvedBy: actor,
            secret: encryptMedical(Buffer.from(secret.hex, 'hex'), 'viewer:' + id),
          },
        });
        return ok({ password, secret: secret.base32 });
      }
      const starts = z.coerce.date().max(expires).parse(data.starts);
      const scopes = z.array(slug).min(1).parse(data.scopes);
      const brand = data.brand
        ? z
            .object({ name: line, color: z.string().regex(/^#[a-f0-9]{6}$/i), campaign: line })
            .parse(data.brand)
        : undefined;
      await db.presentationAccess.create({ data: { id, hash: encoded, starts, expires, scopes, brand } });
      return ok({ password });
    }
    if (action === 'disableViewer')
      await db.incidentViewerGrant.update({ where: { id }, data: { disabled: true, session: null } });
    else {
      z.enum(['reset', 'suspend', 'resume', 'revoke']).parse(action);
      await db.presentationAccess.update({
        where: { id, revoked: false },
        data: {
          version: randomUUID(),
          disabled: action === 'reset' ? undefined : action !== 'resume',
          revoked: action === 'revoke',
          hash: action === 'reset' ? await hash(password, 12) : undefined,
        },
      });
    }
    await db.presentationAccessEvent.create({ data: { login: id, event: action + ' by ' + actor } });
    return ok(action === 'reset' ? { password } : {});
  } catch (e) {
    return failure(e);
  }
}
