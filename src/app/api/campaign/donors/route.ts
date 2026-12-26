import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCampaignStaff } from '@/src/backend/utils/campaignStaff';
import { securityFailure, securityJson, securityRateLimit } from '@/src/backend/utils/security';
import { createCampaignRegistration } from '@/src/backend/services/campaignRegistration';
import { MAX_CAMPAIGN_ROWS } from '@/src/lib/campaignRegistration';

const headers = { 'Cache-Control': 'private, no-store' };
const requestSchema = z.object({
  batch: z.uuid(), staffConfirmed: z.literal(true), rows: z.array(z.unknown()).min(1).max(MAX_CAMPAIGN_ROWS),
}).strict();

export async function POST(req: Request) {
  try {
    const staff = await requireCampaignStaff(req);
    const parsed = requestSchema.safeParse(await securityJson(req, 5 * 1024 * 1024));
    if (!parsed.success) return NextResponse.json({ message: 'Confirm consent and phone checks and submit 1–1,000 donors.' }, { status: 400, headers });
    await securityRateLimit('campaign-publish', staff.user_id, 100, 10 * 60_000);
    const { rows, batch } = parsed.data;
    const results = [];
    for (let start = 0; start < rows.length; start += 4) {
      const group = rows.slice(start, start + 4);
      results.push(...await Promise.all(group.map(row => createCampaignRegistration(row, staff.user_id, batch))));
    }
    return NextResponse.json({ results }, { headers });
  } catch (error) { return securityFailure(error); }
}
