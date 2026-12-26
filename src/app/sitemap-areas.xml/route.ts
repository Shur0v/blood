import { getPlaceCoverage } from '@/src/backend/services/placeCoverage';
import { getPublicBaseUrl } from '@/src/backend/config/env';
import { renderUrlSetXml } from '@/src/lib/sitemapXml';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const base=getPublicBaseUrl();
    const {countries}=await getPlaceCoverage();
    const locations=countries.flatMap(c=>c.locations);
    return renderUrlSetXml([
      {url:base+'/network/places',lastModified:locations.length?new Date(Math.max(...locations.map(p=>Date.parse(p.updatedAt)))):undefined},
      ...locations.flatMap(p=>p.areas.map(area=>({url:base+area.path,lastModified:new Date(area.updatedAt)})))
    ],'public, max-age=0, s-maxage=120, stale-while-revalidate=60');
  } catch {
    return new Response('Area sitemap temporarily unavailable.',{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
  }
}
