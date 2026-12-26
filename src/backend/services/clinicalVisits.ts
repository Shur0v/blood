import { isCampaignEmail } from '@/src/lib/campaignRegistration';
import { createPublicKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { getPrisma } from '../config/db';
import { getPublicBaseUrl } from '../config/env';
import { MedicalError } from '../utils/medicalPrivacy';
import { securityRateLimit } from '../utils/security';
import { authorizePrescriptionProvider } from './prescriptions';
import { normalizeProfileCode, PROFILE_CODE_PATTERN } from '@/src/lib/profileIdentifier';

const activeUntil = (time: Date) => ({ revoked_at: null, verified_until: { gt: time } });
const key = () => process.env.PRESCRIBE_CLINICAL_PUBLIC_KEY?.replace(/\\n/g, '\n').trim();
const clinicalDisabled = () => new MedicalError('Clinical integration is not configured.', 503);
type VisitDatabase = Pick<Prisma.TransactionClient, 'clinicalVisit'>;
export type ClinicalSection = 'reports' | 'prescriptions';

export async function clinicalActor(req: Request) {
  const pem = key();
  if (!pem) throw clinicalDisabled();
  authorizePrescriptionProvider(req);
  let subject: string;
  try {
    const claims = jwt.verify(req.headers.get('x-bloodnet-clinician-assertion') || '', createPublicKey(pem), {
      algorithms: ['ES256'], issuer: 'https://prescribe.site', audience: 'bloodnet-clinical', maxAge: '2m',
    });
    if (typeof claims === 'string' || typeof claims.exp !== 'number' || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw Error();
    subject = claims.sub;
  } catch { throw new MedicalError('Clinician authentication failed.', 401); }
  if (subject.startsWith('synthetic:')) {
    const host = new URL(getPublicBaseUrl()).hostname;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host) ||
      (process.env.NODE_ENV !== 'development' && process.env.PRESCRIBE_ALLOW_SYNTHETIC !== '1')) {
      throw new MedicalError('Synthetic clinician access requires an isolated BloodNet instance.', 403);
    }
  }
  const doctor = await getPrisma().clinicalDoctor.findFirst({ where: { partner_subject: subject, ...activeUntil(new Date()) }, select: { id: true } });
  if (!doctor) throw new MedicalError('Clinician access is unavailable.', 403);
  return doctor.id;
}

export async function openClinicalVisit(doctorId: string, input: unknown) {
  const parsed = z.object({ patientProfileId: z.string().transform(normalizeProfileCode).refine(v => PROFILE_CODE_PATTERN.test(v)),
    assignmentId: z.string().uuid(), encounterReference: z.string().uuid(), identityConfirmed: z.literal(true), permissionConfirmed: z.literal(true),
  }).strict().safeParse(input);
  if (!parsed.success) throw new MedicalError('Confirm the patient’s identity and permission during the in-person visit, then enter the practice, patient ID and visit reference.');
  await securityRateLimit('clinical-visit', doctorId, 24, 60 * 60_000);
  const now = new Date();
  const db = getPrisma();
  const { patientProfileId, assignmentId, encounterReference } = parsed.data;
  const assignment = await db.clinicalAssignment.findFirst({ where: { id: assignmentId, doctor_id: doctorId, ...activeUntil(now),
    Doctor: activeUntil(now), Practice: activeUntil(now) }, select: { id: true, Doctor: { select: { partner_subject: true } } } });
  if (!assignment) throw new MedicalError('Practice access is unavailable.', 403);
  const patient = await db.user.findUnique({ where: { profile_code: patientProfileId }, select: { id: true, email: true } });
  if (!patient || isCampaignEmail(patient.email) || (assignment.Doctor.partner_subject.startsWith('synthetic:') && !patient.email.toLowerCase().endsWith('.invalid'))) {
    throw new MedicalError('The current patient ID could not be confirmed.', 404);
  }
  const visit = await db.clinicalVisit.upsert({ where: { assignment_id_encounter_reference: { assignment_id: assignmentId, encounter_reference: encounterReference } },
    create: { user_id: patient.id, assignment_id: assignmentId, encounter_reference: encounterReference, expires_at: new Date(now.getTime() + 4 * 60 * 60_000) }, update: {},
    select: { id: true, user_id: true, expires_at: true, revoked_at: true } });
  if (visit.user_id !== patient.id || visit.revoked_at || visit.expires_at <= now) throw new MedicalError('This visit reference is unavailable.', 409);
  return { id: visit.id, expiresAt: visit.expires_at };
}

export async function authorizeClinicalVisit(doctorId: string, visitId: string, section?: ClinicalSection, db: VisitDatabase = getPrisma()) {
  if (!z.string().uuid().safeParse(visitId).success) throw new MedicalError('Visit access is unavailable.', 403);
  const now = new Date();
  const visit = await db.clinicalVisit.findFirst({ where: { id: visitId, revoked_at: null, expires_at: { gt: now },
    Assignment: { doctor_id: doctorId, ...activeUntil(now), Doctor: activeUntil(now), Practice: activeUntil(now) },
  }, include: { Assignment: { include: { Doctor: true, Practice: true } }, User: { select: { profile_code: true } } } });
  if (!visit) throw new MedicalError('Visit access is unavailable.', 403);
  if (section) {
    const governmentAccess = (visit.Assignment.government_verified_until?.getTime() ?? 0) > now.getTime();
    const patientGrant = visit.patient_granted_at && (section === 'reports' ? visit.patient_report_access : visit.patient_prescription_access);
    if (!governmentAccess && !patientGrant) throw new MedicalError('Patient authorization is required for this section of the visit.', 403);
  }
  return visit;
}

export async function recordClinicalAccess(doctorId: string, visitId: string, section: ClinicalSection, resourceRef = '') {
  await authorizeClinicalVisit(doctorId, visitId, section);
  await getPrisma().clinicalAccessEvent.upsert({ where: { visit_id_section_resource_ref: { visit_id: visitId, section, resource_ref: resourceRef } },
    create: { visit_id: visitId, section, resource_ref: resourceRef }, update: {} });
}

export async function patientClinicalVisits(userId: string, before?: string) {
  const db = getPrisma();
  const now = new Date();
  const cursor = before ? await db.clinicalVisit.findFirst({ where: { id: before, user_id: userId }, select: { id: true, created_at: true } }) : null;
  if (before && !cursor) throw new MedicalError('Invalid history cursor.');
  const [visits, accessCount] = await Promise.all([
    db.clinicalVisit.findMany({ where: { user_id: userId, ...(cursor ? { OR: [{ created_at: { lt: cursor.created_at } }, { created_at: cursor.created_at, id: { lt: cursor.id } }] } : {}) },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 21,
      select: { id: true, created_at: true, expires_at: true, patient_report_access: true, patient_prescription_access: true, revoked_at: true,
        Events: { orderBy: { opened_at: 'desc' }, take: 20, select: { section: true, opened_at: true, resource_ref: true } },
        Assignment: { select: { Doctor: { select: { name: true, registration: true, verified_until: true, revoked_at: true } },
          Practice: { select: { name: true, address: true, region: true, verified_until: true, revoked_at: true } },
          verified_until: true, revoked_at: true, government_verified_until: true } } } }),
    db.clinicalVisit.count({ where: { user_id: userId, Events: { some: {} } } }),
  ]);
  return { accessCount, nextCursor: visits.length > 20 ? visits[19].id : null, visits: visits.slice(0, 20).map(visit => ({
    id: visit.id, createdAt: visit.created_at, expiresAt: visit.expires_at,
    canManage: !visit.revoked_at && visit.expires_at > now && [visit.Assignment, visit.Assignment.Doctor, visit.Assignment.Practice].every(row => !row.revoked_at && row.verified_until > now),
    revoked: Boolean(visit.revoked_at), government: Boolean(visit.Assignment.government_verified_until && visit.Assignment.government_verified_until > now),
    permissions: { reports: visit.patient_report_access, prescriptions: visit.patient_prescription_access },
    doctor: { name: visit.Assignment.Doctor.name, registration: visit.Assignment.Doctor.registration },
    practice: { name: visit.Assignment.Practice.name, address: visit.Assignment.Practice.address, region: visit.Assignment.Practice.region },
    events: visit.Events.map(event => ({ section: event.section, openedAt: event.opened_at, file: Boolean(event.resource_ref) })),
  })) };
}

export async function changePatientClinicalAccess(userId: string, input: unknown) {
  const parsed = z.discriminatedUnion('action', [
    z.object({ action: z.literal('grant'), visitId: z.string().uuid(), reports: z.boolean(), prescriptions: z.boolean() }).strict(),
    z.object({ action: z.literal('revoke'), visitId: z.string().uuid() }).strict(),
  ]).safeParse(input);
  if (!parsed.success) throw new MedicalError('Invalid visit access request.');
  const inputData = parsed.data, now = new Date();
  const grant = inputData.action === 'grant';
  if (grant && !inputData.reports && !inputData.prescriptions) throw new MedicalError('Select at least one section to share.');
  const changed = await getPrisma().clinicalVisit.updateMany({ where: { id: inputData.visitId, user_id: userId, revoked_at: null,
    ...(grant ? { expires_at: { gt: now }, Assignment: { ...activeUntil(now), Doctor: activeUntil(now), Practice: activeUntil(now) } } : {}),
  }, data: grant ? { patient_granted_at: now, patient_report_access: inputData.reports, patient_prescription_access: inputData.prescriptions }
    : { revoked_at: now, patient_report_access: false, patient_prescription_access: false } });
  if (!changed.count) throw new MedicalError('This visit can no longer be updated.', 404);
}
