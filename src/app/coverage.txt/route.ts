import { getPublicBaseUrl } from '@/src/backend/config/env';
import { getPlaceCoverage, placePolicy } from '@/src/backend/services/placeCoverage';

export const dynamic = 'force-dynamic';

// A compact alternative to the interactive directory. Emit only public labels,
// aggregate counts and citation URLs. Do not serialize individual records.
export async function GET() {
  try {
    const base = getPublicBaseUrl();
    const data = await getPlaceCoverage();
    const lines = [
      'BloodNet | Public donor directory',
      base + '/network/places',
      data.countries.length+' countries, '+data.parentLocations+' parent locations, '+data.nestedAreas+' nested areas.',
      placePolicy,
      'Dates are the latest listed record updates (UTC). Blood groups refer to listings, not blood stock.',
      'Check availability directly. In an emergency contact the hospital or local emergency services first.',
      'Urgent donor search '+base+'/emergency-blood-help',
      'Structured data and group filters '+base+'/coverage.json',
      'Bangladesh labels from OpenStreetMap contributors, BBS/OCHA and the Bangladesh National Portal.',
      'https://www.openstreetmap.org/copyright | https://bangladesh.gov.bd/views/upazila-list',
    ];
    for (const c of data.countries) {
      lines.push('', '# '+c.country+' | '+c.parentLocations+' parent locations | '+c.nestedAreas+' nested areas | '+base+c.path);
      for (const p of c.locations) {
        const name = [p.city,p.englishName,p.localName,p.country].filter(Boolean).join(', ');
        if (p.bloodPath) lines.push([name,p.type,p.bloodListings+' blood listings',p.bloodGroups.join(' '),
          p.areaCount+' nested areas',p.updatedAt.slice(0,10),base+p.bloodPath].filter(Boolean).join(' | '));
        if (p.organPath) lines.push([name,p.organEntries+' organ entries',p.updatedAt.slice(0,10),base+p.organPath].join(' | '));
        for (const a of p.areas) {
          const groups = Object.entries(a.groups).map(([g,n])=>g+' '+n).join(', ');
          lines.push([[a.name,a.localName,p.city,p.englishName,p.country].filter(Boolean).join(', '),a.type,
            a.listings+' registered listings',groups,a.updatedAt.slice(0,10),base+a.path].filter(Boolean).join(' | '));
        }
      }
    }
    return new Response(lines.join('\n')+'\n', {headers:{
      'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store',
      Link:'<'+base+'/network/places>; rel="canonical"',
    }});
  } catch {
    return new Response('Directory temporarily unavailable.', {status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
  }
}
