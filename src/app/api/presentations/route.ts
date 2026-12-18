import { catalog } from '@/src/connected/catalog';
export function GET() {
  return Response.json(catalog);
}
