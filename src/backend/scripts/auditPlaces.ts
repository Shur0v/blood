import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { getIndividualListingTotal } from '../services/seoData';
import { getPrisma } from '../config/db';
import { getPublicBaseUrl } from '../config/env';
import type { buildCoverage } from '../services/placeCoverage';
import { bloodGroupToSlug } from '../../lib/seoRouting';

nextEnv.loadEnvConfig(process.cwd(), false);
type Parent = ReturnType<typeof buildCoverage>['countries'][number]['locations'][number];
type PublishedParent = Omit<Parent,'areas'> & {groupPaths:Record<string,string>;areas:(Parent['areas'][number] & {groupFilters:Record<string,string>})[]};
type Coverage = {countries:{path:string;locations:PublishedParent[]}[];parentLocations:number;nestedAreas:number};
type Row = {country:string; city:string; area:string|null; group:string; n:number};
const key = (...parts:string[]) => JSON.stringify(parts.map(s=>s.trim().toLowerCase()));
const base = new URL(getPublicBaseUrl()).origin;
const host = new URL(process.env.SEO_TEST_BASE_URL || base).origin;

async function get(path:string) {
  const response = await fetch(host+path, {redirect:'error',signal:AbortSignal.timeout(60000)});
  assert.equal(response.status,200,path);
  return response.text();
}
function sitemap(xml:string) {
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>{
    const url = new URL(m[1]);
    assert.equal(url.origin,base);
    assert(!url.search && !url.hash);
    return url.pathname;
  });
  assert.equal(paths.length,new Set(paths).size,'Duplicate sitemap URLs');
  return new Set(paths);
}

// Deliberately independent of the directory slug, area and sitemap pipelines.
// The query returns aggregate counts only. Never print unmatched raw labels.
async function main() {
  const [json,txt,html,cityXml,areaXml,networkXml,stats,index,robots,mainXml] = await Promise.all([
    '/coverage.json','/coverage.txt','/network/places','/sitemap-location.xml','/sitemap-areas.xml',
    '/sitemap-network.xml','/site-state.json','/sitemap-index.xml','/robots.txt','/sitemap.xml',
  ].map(get));
  const mainPaths=new Set([...mainXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname));
  const data:Coverage = JSON.parse(json);
  const network = JSON.parse(stats).publicNetwork;
  const summary = network.coverage;
  assert.equal(await getIndividualListingTotal(),network.individualBloodListings,'Overall total must count each active individual listing once');
  const cities=sitemap(cityXml),areas=sitemap(areaXml),countries=sitemap(networkXml);
  const links=new Set([...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]));
  const textLinks=new Set(txt.split('\n').map(line=>line.split(' | ').at(-1)));
  for(const name of ['location','areas','network']) {
    const url=base+'/sitemap-'+name+'.xml';
    assert(index.includes('<loc>'+url+'</loc>')&&robots.includes(url),'Missing sitemap '+name);
  }
  assert(areas.delete('/network/places')&&countries.delete('/network'));
  const parents=data.countries.flatMap(c=>c.locations);
  const byLocation=new Map(parents.map(p=>[key(p.country,p.city),p]));
  assert.equal(byLocation.size,data.parentLocations);
  assert.equal(data.parentLocations,summary.parentLocations);
  assert.equal(data.nestedAreas,summary.nestedAreas);
  assert.equal(areas.size,data.nestedAreas);
  const check=(path:string,source:Set<string>)=>{
    assert(source.delete(path),'Missing or duplicate canonical URL '+path);
    assert(links.has(path),'Missing HTML link '+path);
    assert(textLinks.has(base+path),'Missing text entry '+path);
  };
  let filters=0;
  for(const country of data.countries) {
    check(country.path,countries);
    for(const p of country.locations) {
      if(p.bloodPath)check(p.bloodPath,cities);
      if(p.organPath)check(p.organPath,cities);
      for(const group of p.bloodGroups){
        const city=p.bloodPath!.split('/').at(-1);
        for (const link of ['/city/'+city,'/blood/'+city,'/blood/'+bloodGroupToSlug(group)+'/'+city]) {
          assert(mainPaths.has(link),'Missing city search page '+link);
        }
        const path=p.bloodPath+'/'+bloodGroupToSlug(group);
        assert.equal(p.groupPaths[group],path);
        assert(cities.delete(path),'Missing or duplicate group path '+path);
      }
      assert.equal(p.areas.length,p.areaCount);
      for(const area of p.areas){
        assert(area.path.startsWith(p.bloodPath+'/areas/'));
        check(area.path,areas);
        for(const group of Object.keys(area.groups)){
          assert(p.bloodGroups.some(g=>g===group));
          assert.equal(area.groupFilters[group],area.path+'#group='+bloodGroupToSlug(group));
          filters++;
        }
      }
    }
  }
  assert.equal(cities.size+areas.size+countries.size,0,'Unexpected sitemap entries');
  const rows=await getPrisma().$queryRaw<Row[]>`
    WITH registered AS (
      SELECT id,location_country AS country,location_city AS city,registration_area AS area,blood_group
      FROM "User" WHERE is_active_donor
      UNION ALL
      SELECT u.id,s.country,s.city,s.neighborhood_name,u.blood_group
      FROM "UserServiceCity" s JOIN "User" u ON u.id=s.user_id WHERE u.is_active_donor
    )
    SELECT LOWER(TRIM(country)) AS country,LOWER(TRIM(city)) AS city,
      NULLIF(LOWER(TRIM(area)),'') AS area,blood_group AS "group",COUNT(DISTINCT id)::int AS n
    FROM registered GROUP BY 1,2,3,4`;
  const missing=rows.filter(r=>{
    const p=byLocation.get(key(r.country,r.city));
    if(!p?.bloodPath || !p.bloodGroups.some(g=>g===r.group))return true;
    if(!r.area)return false;
    const label=r.area;
    const area=p.areas.find(a=>key(a.name)===key(label));
    return (area?.groups[r.group]||0)<r.n;
  });
  console.log(JSON.stringify({countries:data.countries.length,parents:parents.length,areas:data.nestedAreas,
    areaGroupFilters:filters,registrationGroups:rows.length,missing:missing.length}));
  assert.equal(missing.length,0,'Check registration groups privately for missing locations or invalid labels.');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Directory audit failed');process.exitCode=1})
  .finally(()=>getPrisma().$disconnect());
