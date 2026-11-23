import { NextResponse } from 'next/server';
import { parseAdminRegion } from '@/src/lib/adminRegions';
import { getSupportSection } from '@/src/lib/supportSection.server';

const headers = { 'Cache-Control': 'no-store' };

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const scope = parseAdminRegion(params.get('region'));
  if (!scope) return NextResponse.json({ success: false }, { status: 400, headers });
  try {
    const { patientAid, checkout } = await getSupportSection(scope);
    const action = params.get('checkout');
    if (action) {
      if (!checkout || action !== (patientAid ? 'aid' : 'book')) {
        return NextResponse.json({ success: false, message: 'This checkout is currently unavailable.' }, { status: 404, headers });
      }
      return NextResponse.redirect(checkout, { status: 303, headers });
    }
    return NextResponse.json({ success: true, data: { patientAid, checkoutReady: Boolean(checkout) } }, { headers });
  } catch {
    return NextResponse.json({ success: false }, { status: 503, headers });
  }
}
