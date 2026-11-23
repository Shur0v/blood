import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { getPrisma } from '@/src/backend/config/db';
import { getPublicBaseUrl } from '@/src/backend/config/env';
import { MedicalError, privateHeaders } from '@/src/backend/utils/medicalPrivacy';
import { securityJson } from '@/src/backend/utils/security';
import { readMaintenance } from '@/src/lib/maintenanceState.server';
import { parseAdminRegion } from '@/src/lib/adminRegions';
import { getSupportSection } from '@/src/lib/supportSection.server';

function scopeFor(req: Request) {
  const scope = parseAdminRegion(new URL(req.url).searchParams.get('region'));
  if (!scope) throw new MedicalError('Invalid region.', 400);
  return scope;
}

async function respond(scope: ReturnType<typeof scopeFor>) {
  const { checkout, ...section } = await getSupportSection(scope);
  return NextResponse.json({ success: true, data: { ...section, checkoutReady: Boolean(checkout) } }, { headers: privateHeaders });
}

export const GET = withActiveAdmin(async req => respond(scopeFor(req)));
export const PATCH = withActiveAdmin(async req => {
  const origin = req.headers.get('origin');
  if (!origin || ![new URL(req.url).origin, new URL(getPublicBaseUrl()).origin].includes(origin)) {
    throw new MedicalError('Invalid request origin.', 403);
  }
  if (readMaintenance().enabled) throw new MedicalError('Site maintenance is active.', 503);
  const scope = scopeFor(req);
  const parsed = z.object({ patientAid: z.boolean() }).strict().safeParse(await securityJson(req, 1024));
  if (!parsed.success) throw new MedicalError('Select a valid section mode.', 400);
  if (parsed.data.patientAid && !(await getSupportSection(scope)).patientAidReady) {
    throw new MedicalError('Configure an approved patient-aid checkout before publishing this mode.', 409);
  }
  const data = { patient_aid: parsed.data.patientAid };
  await getPrisma().supportSectionSettings.upsert({ where: { scope }, update: data, create: { scope, ...data } });
  return respond(scope);
});
