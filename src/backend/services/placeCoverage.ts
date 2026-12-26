import { cache } from 'react';
import { Prisma } from '@prisma/client';
import { getPrisma } from '../config/db';
import { getPublicBaseUrl } from '../config/env';
import { toLocationSlug } from '../utils/locationSlug';
import { donorLocationPath, getDonorLocations, type DonorLocation } from './donorLocations';
import { bloodGroupToSlug, BLOOD_GROUPS } from '@/src/lib/seoRouting';
import admin from '../data/bdLocalities.json';
import places from '../data/bdCoverage.json';
import { FALLBACK_CITY_DATA } from '../data/locationFallbacks';

// Public map labels only. Bangladesh administrative names from BBS/OCHA 2023,
// populated place classes from OpenStreetMap contributors via Geofabrik.
// The lookup enriches active records only. It never creates inventory.
type Geography = { type: string; district?: string; upazila?: string };
const labels = new Map<string, Geography>(Object.entries(places.labels));
for (const {district,area} of admin) {
  labels.set(district+' / '+area, { district, type: area.endsWith('City Corporation') ? 'city corporation' : 'upazila' });
}
const mappedCities = new Set(FALLBACK_CITY_DATA.map(c=>c.country+'/'+c.city));
function geography(country:string,city:string,area?:string):Geography {
  const adminLabel=country.toLowerCase()==='bangladesh' && labels.get(area ? city+' / '+area : city);
  if(adminLabel)return adminLabel;
  if(!area && (mappedCities.has(country+'/'+city) || city.endsWith(' City')))return {type:'city'};
  return {type:'locality'};
}

// Homonymous provider towns have no neighborhood field. Identify their parent
// by picker ID, never by a person's address or live coordinates.
const disambiguate = Prisma.sql`CASE WHEN country='Bangladesh' AND city IN ('Kanchan','Aralia','Rampur','Konabari')
  THEN CASE encode(sha256(convert_to(provider,'UTF8')),'hex')
    ${Prisma.join(Object.entries(places.split).map(([id,name])=>Prisma.sql`WHEN ${id} THEN ${name}::text`),' ')}
  END END`;

// Same membership for the public cards and counts. An account's primary
// location commonly also appears as its first service location.
const memberships = Prisma.sql`
 WITH candidates AS (
   SELECT u.id, u.location_country AS country, u.location_city AS city, u.registration_area AS area,
     u.place_id AS provider, u.updated_at AS modified
   FROM "User" u WHERE u.is_active_donor
   UNION ALL
   SELECT u.id, s.country, s.city, s.neighborhood_name, s.provider_place_id, GREATEST(u.updated_at,s.created_at)
   FROM "UserServiceCity" s JOIN "User" u ON u.id=s.user_id WHERE u.is_active_donor
 ), areas AS (
   SELECT id, TRIM(country) AS country, TRIM(city) AS city,
     COALESCE(NULLIF(TRIM(area),''),${disambiguate}) AS area, modified FROM candidates
 )`;

type AreaRow = {country:string;city:string;area:string;group:string;total:number;modified:Date};
export const getAreaRows = cache(async () => getPrisma().$queryRaw<AreaRow[]>(Prisma.sql`
  ${memberships}
  SELECT MIN(a.country) AS country, MIN(a.city) AS city, MIN(a.area) AS area,
    u.blood_group AS "group", COUNT(DISTINCT a.id)::int AS total, MAX(a.modified) AS modified
  FROM areas a JOIN "User" u ON u.id=a.id
  WHERE a.area IS NOT NULL AND a.city<>'' AND a.country<>''
  GROUP BY LOWER(a.country),LOWER(a.city),LOWER(a.area),u.blood_group
  ORDER BY LOWER(a.country),LOWER(a.city),LOWER(a.area),u.blood_group
`));

export async function exactAreaCards(country:string, city:string, area:string, limit:number, offset:number, group?:string) {
  const rows = await getPrisma().$queryRaw<Array<{
    id:string;name:string;blood_group:string;mobile:string;verification_status:string;last_donation_date:Date|null;
    contact_notice:string|null;total:number;
  }>>(Prisma.sql`
    ${memberships}
    SELECT u.id, u.name, u.blood_group, u.mobile, u.verification_status, u.last_donation_date,
      CASE WHEN u.health_data->>'campaign_registered'='true' AND
        u.health_data->>'campaign_contact_notice' IN ('waiting','limited')
        THEN u.health_data->>'campaign_contact_notice' END AS contact_notice,
      COUNT(*) OVER()::int AS total
    FROM "User" u WHERE u.is_active_donor AND u.id IN (
      SELECT id FROM areas WHERE LOWER(country)=LOWER(${country}) AND LOWER(city)=LOWER(${city}) AND LOWER(area)=LOWER(${area})
    ) ${group ? Prisma.sql`AND u.blood_group=${group}` : Prisma.empty}
    ORDER BY u.created_at DESC, u.id ASC LIMIT ${limit} OFFSET ${offset}
  `);
  const total=rows[0]?.total ?? 0;
  return {
    success:true,
    data:rows.map(({total:_,...row})=>({...row,source_type:'REGISTERED',location_city:city,location_country:country})),
    pagination:{limit,total,nextCursor:offset+limit<total?String(offset+limit):null},
  };
}

export type PublicArea = Geography & {
  name:string; path:string; listings:number; groups:Record<string,number>; updatedAt:string;
};
const fold=(text:string)=>text.trim().toLowerCase();
const key=(country:string,city:string)=>JSON.stringify([fold(country),fold(city)]);
export const placePolicy='A parent location is a country and a city, town, village or district label in the directory. Nested areas are counted within their parent. Counts describe directory pages. The same volunteer can serve more than one place. Map classifications are partial. Unclassified labels appear as localities. Different spellings may have separate pages. Active listings do not guarantee immediate availability.';

function areaSlug(name:string) {
  const slug=toLocationSlug(name.normalize('NFKD').replace(/\p{M}/gu,''));
  return slug || 'local-'+Buffer.from(fold(name)).toString('hex');
}
export function buildCoverage(locations:DonorLocation[], rows:AreaRow[]) {
  const byCity=new Map<string,Map<string,PublicArea>>();
  for(const r of rows){
    if(!r.total || !r.area.trim() || r.area.length>120 || /\d{6}|@|https?:|[<>\u0000-\u001f]/i.test(r.area))continue;
    const id=key(r.country,r.city);
    const areas=byCity.get(id) ?? new Map<string,PublicArea>();
    byCity.set(id,areas);
    const normalized=fold(r.area);
    const item:PublicArea=areas.get(normalized) ?? {
      ...geography(r.country,r.city,r.area),name:r.area,path:'',groups:{},listings:0,updatedAt:r.modified.toISOString()
    };
    if(bloodGroupToSlug(r.group)) item.groups[r.group]=(item.groups[r.group]||0)+r.total;
    item.listings+=r.total;
    if(r.modified.toISOString()>item.updatedAt)item.updatedAt=r.modified.toISOString();
    areas.set(normalized,item);
  }
  const parents=locations.map(row=>{
    const areas=Array.from(byCity.get(key(row.country,row.city))?.values() ?? []).sort((a,b)=>a.name.localeCompare(b.name,'en'));
    const bloodPath=row.bloodCount?donorLocationPath(row,'blood'):undefined;
    const used=new Set<string>();
    for(const area of areas){
      const slug=areaSlug(area.name);
      area.path=bloodPath+'/areas/'+(used.has(slug)?slug+'-'+Buffer.from(fold(area.name)).toString('hex'):slug);
      used.add(slug);
    }
    return {
      country:row.country,city:row.city,...geography(row.country,row.city),bloodPath,
      organPath:row.organCount?donorLocationPath(row,'organ'):undefined,
      bloodListings:row.bloodCount,organEntries:row.organCount,
      bloodGroups:BLOOD_GROUPS.filter(g=>row.bloodGroups.includes(g)),
      updatedAt:row.updatedAt.toISOString(),areaCount:areas.length,areas
    };
  });
  const countries=new Map<string,typeof parents>();
  for(const p of parents){
    const list=countries.get(p.country) ?? [];
    list.push(p); countries.set(p.country,list);
  }
  const summary=(list:typeof parents)=>{
    const areas=list.flatMap(p=>p.areas);
    const types:Record<string,number>={};
    for(const {type} of [...list,...areas]) types[type]=(types[type]||0)+1;
    return {parentLocations:list.length,nestedAreas:areas.length,locationPages:list.length+areas.length,types};
  };
  return { ...summary(parents),countries:Array.from(countries,([country,locations])=>({
    country,path:'/network/'+toLocationSlug(country),...summary(locations),locations
  })) };
}
export const getPlaceCoverage=cache(async()=>{
  const [locations,rows]=await Promise.all([getDonorLocations(),getAreaRows()]);
  return buildCoverage(locations,rows);
});
export async function locationAreas(country:string,city:string){
  const coverage=await getPlaceCoverage();
  return coverage.countries.find(c=>toLocationSlug(c.country)===country)?.locations.find(p=>toLocationSlug(p.city)===city);
}
export function coverageSummary(coverage:ReturnType<typeof buildCoverage>) {
  const {countries,...counts}=coverage;
  return {...counts,definition:placePolicy,directory:getPublicBaseUrl()+'/network/places',
    data:getPublicBaseUrl()+'/coverage.json',countries:countries.map(({locations,...country})=>country)};
}
