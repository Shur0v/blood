import { NextRequest } from 'next/server';
import { deck } from '@/src/connected/access';
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  return deck(req, (await ctx.params).slug);
}
