import { z } from 'zod';

const cities=['dhaka','chattogram','cumilla'] as const;
const groups=['all','a-positive','a-negative','b-positive','b-negative','ab-positive','ab-negative','o-positive','o-negative'] as const;

export function pilotPageKey(path: string): string|null {
  if(path==='/emergency-blood-help')return 'p00';
  const match=path.match(/^\/blood-donors\/bangladesh\/([^/]+)(?:\/([^/]+))?\/?$/);
  if(!match)return null;
  const city=cities.findIndex(value=>value===match[1]);
  const group=groups.findIndex(value=>value===(match[2]||'all'));
  return city<0||group<0?null:'p'+String(1+city*groups.length+group).padStart(2,'0');
}

export const PilotEventSchema=z.object({
  pageKey:z.string().regex(/^p(?:0[0-9]|1[0-9]|2[0-7])$/),
  session:z.string().uuid(),
  stage:z.enum(['organic_landing','local_result_shown','no_local_result','results_load_error','local_contact_tap']),
}).strict();

export function isGoogleOrganic(referrer:string, search:string) {
  if(new URLSearchParams(search).has('gclid') || new URLSearchParams(search).has('gbraid') || new URLSearchParams(search).has('wbraid'))return false;
  try {
    const host=new URL(referrer).hostname.toLowerCase();
    return /^(?:www\.)?google\.(?:com|com\.bd|co\.in|com\.pk|co\.uk|ca|com\.au|de|fr|ae|co\.jp)$/.test(host);
  } catch {return false;}
}

export function isLocalPilotDonor(donor:{city:string;country:string;group:string}, city:string,country:string,group:string|null) {
  return donor.city.trim().toLowerCase()===city.trim().toLowerCase() &&
    donor.country.trim().toLowerCase()===country.trim().toLowerCase() && (!group||donor.group===group);
}
