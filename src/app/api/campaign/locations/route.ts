import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCampaignStaff } from '@/src/backend/utils/campaignStaff';
import { securityFailure, securityJson, securityRateLimit } from '@/src/backend/utils/security';
import { campaignLocationOptions, verifiedCampaignLocation } from '@/src/backend/services/campaignRegistration';

const textSchema = z.string().trim().min(2).max(160);
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(req: Request) {
  try {
    const staff = await requireCampaignStaff(req);
    const text = textSchema.safeParse(new URL(req.url).searchParams.get('text'));
    if (!text.success) return NextResponse.json({ message: 'Enter a locality and its parent areas.' }, { status: 400, headers });
    await securityRateLimit('campaign-location-suggestions', staff.user_id, 240, 10 * 60_000);
    return NextResponse.json({ selections: await campaignLocationOptions(text.data, staff.user_id) }, { headers });
  } catch (error) { return securityFailure(error); }
}
export async function POST(req: Request) {
  try {
    const staff = await requireCampaignStaff(req);
    const parsed = z.object({ locations: z.array(textSchema).min(1).max(12) }).strict().safeParse(await securityJson(req, 8192));
    if (!parsed.success) return NextResponse.json({ message: 'Send up to 12 valid locations per lookup.' }, { status: 400, headers });
    await securityRateLimit('campaign-location-review', staff.user_id, 120, 10 * 60_000);
    const results = [];
    for (let start = 0; start < parsed.data.locations.length; start += 4) {
      results.push(...await Promise.all(parsed.data.locations.slice(start, start + 4).map(async text => {
        try { return await verifiedCampaignLocation(text, staff.user_id); }
        catch { return { status: 'limited' }; }
      })));
    }
    return NextResponse.json({ results }, { headers });
  } catch (error) { return securityFailure(error); }
}
