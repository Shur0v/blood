import { NextRequest } from 'next/server';
import { metrics } from '@/src/connected/incidents';
export function GET(req: NextRequest) {
  return metrics(req, false);
}
