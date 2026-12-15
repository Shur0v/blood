import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import { reauthenticateAdmin } from '@/src/backend/services/adminReauthentication';
import { requireActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { MedicalError, medicalFailure, medicalOrigin, privateHeaders } from '@/src/backend/utils/medicalPrivacy';
import { securityJson } from '@/src/backend/utils/security';

const date = z.string().datetime({ offset: true }).refine(value => Date.parse(value) > Date.now());
const id = z.string().uuid();
const evidence = z.string().trim().min(3).max(240);
const password = z.string().min(1).max(1024);
const review = { password, evidence, verifiedUntil: date };
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('doctor'), ...review, subject: z.string().trim().min(1).max(128), registration: z.string().trim().toUpperCase().min(2).max(90), name: z.string().trim().min(2).max(160) }).strict(),
  z.object({ action: z.literal('practice'), ...review, id: id.optional(), name: z.string().trim().min(2).max(160), address: z.string().trim().min(2).max(300), region: z.string().trim().min(2).max(120) }).strict(),
  z.object({ action: z.literal('assignment'), ...review, doctorId: id, practiceId: id, governmentEvidence: evidence.optional(), governmentUntil: date.optional() }).strict(),
  z.object({ action: z.literal('revoke'), password, type: z.enum(['doctor','practice','assignment']), id }).strict(),
]);

export async function GET(req: Request) {
  try {
    await requireActiveAdmin(req);
    const db = getPrisma();
    const search = (new URL(req.url).searchParams.get('q') || '').trim().slice(0, 120);
    const contains = { contains: search, mode: 'insensitive' as const };
    const doctor = search ? { OR: [{ name: contains }, { registration: contains }, { partner_subject: contains }] } : {};
    const practice = search ? { OR: [{ name: contains }, { region: contains }] } : {};
    const [doctors, practices, assignments] = await Promise.all([
      db.clinicalDoctor.findMany({ where: doctor, orderBy: { name: 'asc' }, take: 100 }),
      db.clinicalPractice.findMany({ where: practice, orderBy: { name: 'asc' }, take: 100 }),
      db.clinicalAssignment.findMany({ where: search ? { OR: [{ Doctor: doctor }, { Practice: practice }] } : {},
        orderBy: { id: 'asc' }, take: 100, include: { Doctor: { select: { name: true } }, Practice: { select: { name: true, region: true } } } }),
    ]);
    return NextResponse.json({ success: true, data: { doctors, practices, assignments } }, { headers: privateHeaders });
  } catch (error) { return medicalFailure(error); }
}

export async function POST(req: Request) {
  try {
    await requireActiveAdmin(req);
    medicalOrigin(req);
    const parsed = action.safeParse(await securityJson(req, 8192));
    if (!parsed.success) throw new MedicalError('Enter valid clinical verification details.');
    const input = parsed.data;
    const admin = await reauthenticateAdmin(req, input.password);
    const db = getPrisma();
    let result: { id: string };
    if (input.action === 'revoke') {
      const data = { revoked_at: new Date(), reviewed_by: admin.user_id };
      const where = { id: input.id };
      result = input.type === 'doctor' ? await db.clinicalDoctor.update({ where, data })
        : input.type === 'practice' ? await db.clinicalPractice.update({ where, data })
          : await db.clinicalAssignment.update({ where, data });
    } else {
      const data = { evidence_ref: input.evidence, verified_until: new Date(input.verifiedUntil), reviewed_by: admin.user_id, revoked_at: null };
      if (input.action === 'doctor') {
        const current = await db.clinicalDoctor.findUnique({ where: { partner_subject: input.subject }, select: { registration: true } });
        if (current && current.registration !== input.registration) throw new MedicalError('This clinician identity already belongs to a different registration.', 409);
        result = current
          ? await db.clinicalDoctor.update({ where: { partner_subject: input.subject, registration: input.registration }, data: { ...data, name: input.name } })
          : await db.clinicalDoctor.create({ data: { ...data, name: input.name, partner_subject: input.subject, registration: input.registration } });
      } else if (input.action === 'practice') {
        const practice = { ...data, name: input.name, address: input.address, region: input.region };
        if (input.id) {
          const current = await db.clinicalPractice.findUniqueOrThrow({ where: { id: input.id } });
          if (current.address !== input.address || current.region !== input.region) throw new MedicalError('Register a separate location when a practice moves or changes region.', 409);
          result = await db.clinicalPractice.update({ where: { id: input.id }, data: practice });
        } else result = await db.clinicalPractice.create({ data: practice });
      } else {
        if (Boolean(input.governmentEvidence) !== Boolean(input.governmentUntil) || (input.governmentUntil && new Date(input.governmentUntil) > data.verified_until)) {
          throw new MedicalError('Government access requires separate evidence and an expiry within the practice assignment.');
        }
        const assignment = { ...data, government_evidence_ref: input.governmentEvidence || null,
          government_verified_until: input.governmentUntil ? new Date(input.governmentUntil) : null };
        result = await db.clinicalAssignment.upsert({ where: { doctor_id_practice_id: { doctor_id: input.doctorId, practice_id: input.practiceId } },
          create: { ...assignment, doctor_id: input.doctorId, practice_id: input.practiceId }, update: assignment });
      }
    }
    return NextResponse.json({ success: true, data: { id: result.id } }, { headers: privateHeaders });
  } catch (error) { return medicalFailure(error); }
}
