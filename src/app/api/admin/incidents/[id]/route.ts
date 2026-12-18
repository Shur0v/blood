import { NextRequest } from 'next/server';
import { review } from '@/src/connected/incidents';
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return review(req, (await ctx.params).id);
}
