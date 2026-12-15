import { NextResponse } from 'next/server';
import { z } from 'zod';
import { changePatientClinicalAccess, patientClinicalVisits } from '@/src/backend/services/clinicalVisits';
import { medicalFailure, medicalUser, MedicalError, privateHeaders } from '@/src/backend/utils/medicalPrivacy';
import { securityJson } from '@/src/backend/utils/security';

export async function GET(req: Request) {
  try {
    const userId = medicalUser(req);
    const cursor = new URL(req.url).searchParams.get('before');
    if (cursor && !z.string().uuid().safeParse(cursor).success) throw new MedicalError('Invalid history cursor.');
    return NextResponse.json({ success: true, data: await patientClinicalVisits(userId, cursor ?? undefined) }, { headers: privateHeaders });
  } catch (error) { return medicalFailure(error); }
}

export async function PATCH(req: Request) {
  try {
    const userId = medicalUser(req);
    await changePatientClinicalAccess(userId, await securityJson(req, 2048));
    return NextResponse.json({ success: true }, { headers: privateHeaders });
  } catch (error) { return medicalFailure(error); }
}
