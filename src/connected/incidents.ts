import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import {
  medicalOrigin,
  medicalUser,
  MedicalError,
  encryptMedical,
  decryptMedical,
  privateHeaders,
} from '@/src/backend/utils/medicalPrivacy';
import { securityDigest, securityJson, securityRateLimit } from '@/src/backend/utils/security';
import { boundedBody } from '@/src/backend/utils/boundedBody';
import { requireActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { ok, failure } from './access';
import { areas } from './areas';
import { categories, transitions, trend } from './rules';
const areaIds = new Set(areas.map((a) => a.id));
const uuid = z.string().uuid();
const encode = (value: string, id: string) => encryptMedical(Buffer.from(value), 'incident:' + id);
const decode = (value: Uint8Array | null, id: string) =>
  value ? decryptMedical(value, 'incident:' + id).toString() : '';
const summary = {
  id: true,
  area: true,
  category: true,
  observed: true,
  createdAt: true,
  state: true,
} as const;
export async function submit(req: NextRequest) {
  try {
    const reporter = medicalUser(req),
      db = getPrisma();
    if (!(await db.user.findUnique({ where: { id: reporter }, select: { id: true } })))
      throw new MedicalError('Sign in again.', 401);
    if (req.method === 'GET')
      return ok(
        await db.communityIncident.findMany({
          where: { reporter },
          select: summary,
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
      );
    await securityRateLimit('incident', reporter, 12, 3600000);
    const bytes = await boundedBody(req, 16 * 1024 * 1024);
    const form = await new Response(Buffer.from(bytes), {
      headers: { 'content-type': req.headers.get('content-type') || '' },
    }).formData();
    const { area, category, description, observed, id } = z
      .object({
        id: uuid,
        area: z.string().refine((a) => areaIds.has(a)),
        category: z.enum(categories as [string, ...string[]]),
        description: z.string().trim().min(20).max(2000),
        observed: z.coerce.date().max(new Date()),
        faith: z.literal('on'),
      })
      .parse(Object.fromEntries(form));
    const files = form.getAll('photos').filter((f): f is File => typeof f !== 'string' && f.size > 0);
    if (files.length > 3) throw new MedicalError('Select up to three images.');
    const attachments = [];
    for (const file of files) {
      if (file.size > 5242880) throw new MedicalError('Each photo must be 5 MB or smaller.');
      const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25000000 });
      const info = await image.metadata().catch(() => null);
      if (!info || !['jpeg', 'png', 'webp'].includes(info.format) || Number(info.pages) > 1)
        throw new MedicalError('Select a still JPEG, PNG or WebP photo.');
      const photoId = randomUUID();
      const safe = await image
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp()
        .toBuffer();
      attachments.push({ id: photoId, incident: id, payload: encryptMedical(safe, 'photo:' + photoId) });
    }
    await db.$transaction(async (tx) => {
      const prior = await tx.communityIncident.findUnique({ where: { id } });
      if (prior?.reporter === reporter) return;
      await tx.communityIncident.create({
        data: { id, area, category, description: encode(description, id), reporter, observed },
      });
      if (attachments.length) await tx.incidentAttachment.createMany({ data: attachments });
    });
    return ok({ id });
  } catch (e) {
    return failure(e);
  }
}

async function incidentStaff(req: NextRequest) {
  const principal = await requireActiveAdmin(req);
  if (principal.role === 'ADMIN') return { actor: principal.user_id, limited: false };
  const grant = await getPrisma().incidentStaff.findUnique({ where: { id: principal.user_id } });
  if (!grant || grant.expires <= new Date() || !['Reviewer', 'Supervisor'].includes(grant.role))
    throw new MedicalError('Incident access required.', 403);
  return { actor: principal.user_id, limited: grant.role === 'Reviewer' };
}
export async function review(req: NextRequest, id?: string) {
  try {
    const { actor, limited } = await incidentStaff(req);
    medicalOrigin(req);
    const db = getPrisma(),
      p = new URL(req.url).searchParams;
    if (req.method === 'GET') {
      const photo = p.get('photo');
      if (photo) {
        const file = await db.incidentAttachment.findUniqueOrThrow({ where: { id: uuid.parse(photo) } });
        await db.communityIncident.findFirstOrThrow({
          where: { id: file.incident, assigned: limited ? actor : undefined },
        });
        await db.presentationAccessEvent.create({
          data: { login: actor, event: 'Evidence opened · ' + file.id },
        });
        return new Response(new Uint8Array(decryptMedical(file.payload, 'photo:' + photo)), {
          headers: { ...privateHeaders, 'Content-Type': 'image/webp' },
        });
      }
      const before = p.get('before'),
        area = p.get('area') || undefined,
        category = p.get('category') || undefined,
        state = p.get('state') || undefined;
      const rows = await db.communityIncident.findMany({
        where: {
          assigned: limited ? actor : undefined,
          area: { startsWith: area || 'BGD' },
          category,
          state,
        },
        select: { ...summary, description: true, assigned: true, duplicate: true },
        orderBy: [{ createdAt: p.get('sort') === 'old' ? 'asc' : 'desc' }, { id: 'desc' }],
        take: 31,
        ...(before ? { cursor: { id: uuid.parse(before) }, skip: 1 } : {}),
      });
      const ids = rows.slice(0, 30).map((r) => r.id);
      const photos = await db.incidentAttachment.findMany({
        where: { incident: { in: ids } },
        select: { id: true, incident: true },
      });
      const logs = await db.incidentReviewEvent.findMany({
        where: { incident: { in: ids } },
        orderBy: { at: 'asc' },
      });
      return ok({
        limited,
        assignees: limited
          ? []
          : await db.adminUser.findMany({
              where: {
                OR: [
                  { role: 'ADMIN' },
                  {
                    role: 'MANAGER',
                    id: {
                      in: (await db.incidentStaff.findMany({ where: { expires: { gt: new Date() } } })).map(
                        (g) => g.id,
                      ),
                    },
                  },
                ],
              },
              select: { id: true, admin_id: true },
            }),
        more: rows.length > 30,
        rows: rows.slice(0, 30).map((r) => ({
          ...r,
          description: decode(r.description, r.id),
          photos: photos.filter((f) => f.incident === r.id).map((f) => f.id),
          events: logs.filter((l) => l.incident === r.id).map((l) => ({ ...l, note: decode(l.note, l.id) })),
        })),
      });
    }
    const key = uuid.parse(id);
    const data = z
      .object({
        state: z.string(),
        note: z.string().trim().min(3).max(1000),
        reference: z.string().trim().min(3).max(250).optional(),
        duplicate: uuid.optional(),
        assigned: uuid.optional(),
      })
      .parse(await securityJson(req, 8192));
    await db.$transaction(
      async (tx) => {
        const report = await tx.communityIncident.findUniqueOrThrow({ where: { id: key } });
        if (
          limited &&
          (report.assigned !== actor ||
            data.assigned ||
            !['Reviewing', 'Information requested', 'Accepted', 'Rejected', 'Duplicate'].includes(data.state))
        )
          throw new MedicalError('Supervisor required.', 403);
        if (
          !transitions[report.state]?.includes(data.state) &&
          !(data.assigned && data.state === report.state)
        )
          throw new MedicalError('Reload and check the current status.', 409);
        if (['Referred', 'Confirmed'].includes(data.state) && data.state !== report.state && !data.reference)
          throw new MedicalError('Provide the referral destination or official confirmation reference.', 400);
        if (data.assigned) {
          const person = await tx.adminUser.findUniqueOrThrow({ where: { id: data.assigned } });
          if (person.role !== 'ADMIN')
            await tx.incidentStaff.findFirstOrThrow({
              where: { id: person.id, expires: { gt: new Date() }, role: { in: ['Supervisor', 'Reviewer'] } },
            });
        }
        if (data.state === 'Duplicate') {
          if (!data.duplicate || data.duplicate === key)
            throw new MedicalError('Choose a different original report.');
          await tx.communityIncident.findFirstOrThrow({
            where: {
              id: data.duplicate,
              assigned: limited ? actor : undefined,
              area: report.area,
              category: report.category,
              duplicate: null,
              state: { notIn: ['Rejected', 'Duplicate'] },
            },
          });
          if (await tx.communityIncident.count({ where: { duplicate: key } }))
            throw new MedicalError('This record already has duplicates.');
        }
        const eventId = randomUUID();
        await tx.communityIncident.update({
          where: { id: key, state: report.state },
          data: {
            state: data.state,
            assigned: data.assigned,
            duplicate: data.state === 'Duplicate' ? data.duplicate : undefined,
            closed: ['Resolved', 'Duplicate', 'Rejected'].includes(data.state) ? new Date() : undefined,
          },
        });
        await tx.incidentReviewEvent.create({
          data: {
            id: eventId,
            actor,
            incident: key,
            state: data.state,
            note: encode(
              data.note +
                (data.reference ? ' · Reference ' + data.reference : '') +
                (data.assigned ? ' · Assigned to ' + data.assigned : ''),
              eventId,
            ),
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    return ok({});
  } catch (e) {
    return failure(e);
  }
}
export async function metrics(req: NextRequest, official = false) {
  try {
    const staff = official ? null : await incidentStaff(req);
    const db = getPrisma(),
      p = new URL(req.url).searchParams;
    let scope = 'BGD';
    if (official) {
      const token = req.cookies.get('bnOfficial')?.value;
      const grant =
        token &&
        (await db.incidentViewerGrant.findFirst({
          where: {
            session: securityDigest(token),
            disabled: false,
            expires: { gt: new Date() },
            sessionEnd: { gt: new Date() },
          },
        }));
      if (!grant) throw new MedicalError('Government sign-in required.', 401);
      scope = grant.area;
    }
    // Fixed non-overlapping cells. Larger official ranges combine only released weekly cells.
    const days = Number(z.enum(['7', '30', '90']).parse(p.get('days') || '7'));
    const unit = 86400000,
      offset = 6 * 3600000;
    const end = official ? Math.floor((Date.now() + offset) / (7 * unit)) * 7 * unit - offset : Date.now();
    const duration = (official ? Math.floor(days / 7) * 7 : days) * unit;
    const split = new Date(end - duration),
      start = new Date(end - duration * 2);
    const rows = await db.communityIncident.findMany({
      where: {
        area: { startsWith: scope },
        assigned: staff?.limited ? staff.actor : undefined,
        createdAt: { gte: start, lt: new Date(end) },
        reporter: { not: null },
        state: { notIn: ['Rejected', 'Duplicate'] },
      },
      select: { area: true, category: true, state: true, reporter: true, createdAt: true },
    });
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = JSON.stringify([
        row.area,
        row.category,
        row.state,
        official ? Math.floor((row.createdAt.getTime() + offset) / (7 * unit)) : 0,
      ]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
    const cells = new Map<string, typeof rows>();
    for (const group of groups.values()) {
      if (official && new Set(group.map((r) => r.reporter)).size < 5) continue;
      const { area, category, state } = group[0];
      const key = JSON.stringify([area, category, official ? state : 'All']);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(...group);
    }
    return ok({
      scope,
      end,
      days: duration / unit,
      refreshed: new Date(),
      limited: staff?.limited,
      rows: Array.from(cells.values(), (group) => {
        const { area, category, state } = group[0],
          current = group.filter((r) => r.createdAt >= split);
        const accounts = new Set(current.map((r) => r.reporter)).size,
          count = current.length,
          previous = group.length - count;
        return {
          area,
          category,
          state: official ? state : 'All',
          count,
          accounts: official ? undefined : accounts,
          previous: official && !previous ? null : previous,
          flag: !official && trend(count, previous, accounts).flag,
        };
      }),
    });
  } catch (e) {
    return failure(e);
  }
}
