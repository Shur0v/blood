import { NextRequest } from 'next/server';
import { session } from '@/src/connected/access';

export function POST(req: NextRequest) {
  return session(req);
}
export const DELETE = POST;
