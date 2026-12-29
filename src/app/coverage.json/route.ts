import { getPlaceCoverage, placePolicy } from '@/src/backend/services/placeCoverage';
import { getPublicBaseUrl } from '@/src/backend/config/env';
import { bloodGroupToSlug } from '@/src/lib/seoRouting';

export const dynamic='force-dynamic';
export async function GET() {
  try {
    const coverage=await getPlaceCoverage();
    return Response.json({
      name:'BloodNet public donor directory by location',baseUrl:getPublicBaseUrl(),
      generatedAt:new Date().toISOString(),description:placePolicy,
      text: getPublicBaseUrl()+'/coverage.txt',
      localNameSource:'https://bangladesh.gov.bd/views/upazila-list',
      source:'BloodNet active directory. Bangladesh place types from OpenStreetMap contributors via Geofabrik and BBS/OCHA 2023 administrative boundaries.',
      mapAttribution:'https://www.openstreetmap.org/copyright',
      ...coverage,countries:coverage.countries.map(c=>({...c,locations:c.locations.map(p=>({
        ...p,areas:p.areas.map(area=>({
          ...area,
          // Filters scroll within one canonical area. No extra group pages.
          groupFilters:Object.fromEntries(Object.keys(area.groups).map(group=>[group,area.path+'#group='+bloodGroupToSlug(group)])),
        })),groupPaths:Object.fromEntries(p.bloodGroups.map(group=>[group,p.bloodPath+'/'+bloodGroupToSlug(group)]))
      }))})),
    },{headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({error:'Coverage temporarily unavailable.'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
  }
}
