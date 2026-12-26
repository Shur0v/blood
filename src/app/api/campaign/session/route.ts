import { NextResponse } from 'next/server';
import { staffLogin } from '@/src/backend/services/staffLogin';
import { requireCampaignStaff } from '@/src/backend/utils/campaignStaff';
import { securityFailure } from '@/src/backend/utils/security';
import { CAMPAIGN_COOKIE, CAMPAIGN_ROLE } from '@/src/lib/campaignRegistration';

export const POST = staffLogin(CAMPAIGN_ROLE);
export async function GET(req: Request) {
  try {
    const session = await requireCampaignStaff(req);
    return NextResponse.json({ authenticated: true, role: session.role }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return securityFailure(error); }
}
export function DELETE() {
  const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'private, no-store' } });
  response.cookies.delete(CAMPAIGN_COOKIE);
  return response;
}
