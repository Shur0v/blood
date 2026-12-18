import { session } from '@/src/connected/access';
import { NextRequest } from 'next/server';
export const POST = (req: NextRequest) => session(req, true);
export const DELETE = POST;
