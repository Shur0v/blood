import { getPrisma } from '../config/db';
import { MedicalError } from './medicalPrivacy';
import { getSessionFromRequest, readRequestCookie } from './session';
import { requireActiveAdmin } from './activeAdmin';
import { verifyToken } from './jwt';
import { matchesStaffCredential } from './staffCredential';
import { CAMPAIGN_COOKIE, CAMPAIGN_ROLE } from '@/src/lib/campaignRegistration';

export async function requireCampaignStaff(req: Request) {
  if (getSessionFromRequest(req)?.role === 'ADMIN') return requireActiveAdmin(req);
  const token = readRequestCookie(req, CAMPAIGN_COOKIE);
  const session = token ? verifyToken(token) : null;
  if (!session || session.role !== CAMPAIGN_ROLE) throw new MedicalError('Sign in to the campaign workspace.', 401);
  const entry = await getPrisma().adminUser.findUnique({
    where: { id: session.user_id }, select: { role: true, password: true },
  });
  if (entry?.role !== CAMPAIGN_ROLE || !matchesStaffCredential(session.credential_version, session.user_id, entry.password)) {
    throw new MedicalError('Session expired. Sign in again.', 401);
  }
  return session;
}
