import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import { authorizeClinicalVisit, clinicalActor, openClinicalVisit, recordClinicalAccess } from '@/src/backend/services/clinicalVisits';
import { medicalFileResponse, medicalHistoryResponse, medicalPrescriptionResponse } from '@/src/backend/services/medicalRecordReads';
import { acceptPrescription } from '@/src/backend/services/prescriptions';
import { MedicalError, medicalFailure, privateHeaders } from '@/src/backend/utils/medicalPrivacy';
import { securityJson, securityRateLimit } from '@/src/backend/utils/security';
import { boundedBody } from '@/src/backend/utils/boundedBody';
import { isMedicalFileSignature, optimizeMedicalImage } from '@/src/backend/services/medicalReports';

export const runtime = 'nodejs';
const id = z.string().uuid();
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('practices') }).strict(),
  z.object({ action: z.literal('open'), visit: z.unknown() }).strict(),
  z.object({ action: z.literal('history'), visitId: id, mode: z.enum(['reports', 'prescriptions']), filters: z.record(z.string(), z.string()).default({}) }).strict(),
  z.object({ action: z.literal('file'), visitId: id, reportId: id, fileId: id }).strict(),
  z.object({ action: z.literal('prescription'), visitId: id, prescriptionId: id }).strict(),
  z.object({ action: z.literal('send'), visitId: id, prescription: z.unknown() }).strict(),
]);

export async function POST(req: Request) {
  try {
    const doctorId = await clinicalActor(req);
    const mime = req.headers.get('content-type')?.split(';')[0] ?? '';
    if (['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
      await securityRateLimit('clinical-image', doctorId, 12, 60_000);
      const bytes = Buffer.from(await boundedBody(req, 5 * 1024 * 1024));
      if (!isMedicalFileSignature(bytes, mime)) throw new MedicalError('Unsupported image.');
      const optimized = await optimizeMedicalImage(bytes).catch(() => { throw new MedicalError('The image could not be processed.'); });
      return new Response(new Uint8Array(optimized.data), { headers: { ...privateHeaders, 'Content-Type': 'image/webp' } });
    }
    await securityRateLimit('clinical-request', doctorId, 120, 60_000);
    const parsed = command.safeParse(await securityJson(req, 64 * 1024));
    if (!parsed.success) throw new MedicalError('Invalid clinical request.');
    const input = parsed.data;
    const success = (data: unknown) => NextResponse.json({ success: true, data }, { headers: privateHeaders });
    if (input.action === 'practices') {
      const active = { revoked_at: null, verified_until: { gt: new Date() } };
      return success(await getPrisma().clinicalAssignment.findMany({ where: { doctor_id: doctorId, ...active, Practice: active }, take: 50,
        select: { id: true, Practice: { select: { name: true, region: true, address: true } } }, orderBy: { id: 'asc' } }));
    }
    if (input.action === 'open') return success(await openClinicalVisit(doctorId, input.visit));
    if (input.action === 'send') {
      const visit = await authorizeClinicalVisit(doctorId, input.visitId);
      const doctor = visit.Assignment.Doctor;
      const given = z.record(z.string(), z.unknown()).safeParse(input.prescription);
      if (!given.success) throw new MedicalError('Invalid prescription.');
      const result = await acceptPrescription(`prescribe-site:${doctorId}`, { ...given.data, patientProfileId: visit.User.profile_code,
        doctor: { name: doctor.name, registrationNumber: doctor.registration, clinic: visit.Assignment.Practice.name },
      }, { visitId: visit.id, doctorId, authorize: async tx => (await authorizeClinicalVisit(doctorId, visit.id, undefined, tx)).user_id });
      return success(result);
    }
    const section = input.action === 'history' ? input.mode : input.action === 'file' ? 'reports' : 'prescriptions';
    let visit = await authorizeClinicalVisit(doctorId, input.visitId, input.action === 'file' ? undefined : section);
    let response: Response;
    let resourceRef = '';
    if (input.action === 'history') {
      if (!Object.keys(input.filters).every(name => ['q','category','from','to','cursor','doctor','condition','medicine'].includes(name))) throw new MedicalError('Invalid history filters.');
      response = await medicalHistoryResponse(new Request(req.url, { method: 'POST', body: JSON.stringify({ ...input.filters, mode: input.mode }) }), visit.user_id, false);
    } else if (input.action === 'file') {
      const report = await getPrisma().medicalReport.findFirst({ where: { id: input.reportId, user_id: visit.user_id }, select: { record_kind: true } });
      if (!report) throw new MedicalError('File not found.', 404);
      const fileSection = report.record_kind === 'PRESCRIPTION' ? 'prescriptions' : 'reports';
      visit = await authorizeClinicalVisit(doctorId, visit.id, fileSection);
      response = await medicalFileResponse(req, visit.user_id, input.reportId, input.fileId);
      await recordClinicalAccess(doctorId, visit.id, fileSection, input.fileId);
      return response;
    } else {
      resourceRef = input.prescriptionId;
      response = await medicalPrescriptionResponse(visit.user_id, input.prescriptionId);
    }
    if (response.ok) await recordClinicalAccess(doctorId, visit.id, section, resourceRef);
    return response;
  } catch (error) { return medicalFailure(error); }
}
