import { areas } from '@/src/connected/areas';
export function GET() {
  return Response.json(areas);
}
