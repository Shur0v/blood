import {toLocationSlug} from '../src/backend/utils/locationSlug';
import admin from '../src/backend/data/bdLocalities.json';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildCoverage,coverageSummary} from '../src/backend/services/placeCoverage';
import {renderUrlSetXml} from '../src/lib/sitemapXml';
import {indexNowUrls} from '../src/lib/indexNow';

const modified=new Date('2026-01-02T00:00:00Z');
const parent={city:'Dhaka',country:'Bangladesh',bloodCount:10,bloodGroups:['B+','A+'],organCount:0,organs:[],updatedAt:modified};
const sample={city:'Dhaka',country:'Bangladesh',area:'Uttara',group:'B+',total:2,modified};

test('aggregate counts stay separate from overlapping area counts and merge only within a parent',()=>{
  const coverage=buildCoverage([parent,{...parent,city:'Gazipur'}, {...parent,country:'Other'}],
    [sample,{...sample,city:'DHAKA',group:'A+',total:3},{...sample,city:'Gazipur'}, {...sample,city:'Missing'}]);
  assert.equal(coverage.parentLocations,3);
  assert.equal(coverage.nestedAreas,2);
  assert.equal(coverage.locationPages,5);
  assert.equal(coverage.countries[1].nestedAreas,0);
  const first=coverage.countries[0].locations[0];
  assert.equal(first.bloodListings,10);
  assert.equal(first.areas[0].listings,5);
  assert.deepEqual(first.areas[0].groups,{'B+':2,'A+':3});
  assert.equal(first.areas[0].path,'/blood-donors/bangladesh/dhaka/areas/uttara');
  assert.equal(coverageSummary(coverage).countries[0].nestedAreas,2);
  assert.equal(Object.hasOwn(coverageSummary(coverage).countries[0],'locations'),false);
});

test('inactive and malformed areas are omitted and canonical paths survive transliteration collisions',async()=>{
  const coverage=buildCoverage([parent],['Bāzār','Bazar','বাংলা','123456789','a@example.test',''].map(area=>({...sample,area})).concat([{...sample,total:0}]));
  assert.equal(coverage.nestedAreas,3);
  const paths=coverage.countries[0].locations[0].areas.map(a=>a.path);
  const urls=indexNowUrls('https://bloodnet.live',paths);
  assert.equal(urls.length,3);
  const xml=await renderUrlSetXml(urls.map(url=>({url,lastModified:modified}))).text();
  assert.equal(xml.match(/<lastmod>/g)?.length,3);
  assert.ok(!xml.includes('123456789'));
  assert.equal(buildCoverage([parent],[]).nestedAreas,0);
});

test('administrative types and map classes are used only on matching Bangladesh names',()=>{
  const coverage=buildCoverage([{...parent,city:'Dinajpur'},{...parent,city:'Elenga'}, {...parent,city:'Elenga',country:'Other'}],
    [{...sample,city:'Dinajpur',area:'Birganj'}]);
  assert.equal(coverage.types.upazila,1);
  assert.equal(coverage.types.town,1);
  assert.equal(buildCoverage([{...parent,country:'Japan',city:'Chiba City'}],[]).types.city,1);
  assert.equal(coverage.countries[1].types.locality,1);
});

test('a Bangla-only parent keeps its exact name and publishes every service area and group',()=>{
  const city='চন্দনীমহল';
  const data=buildCoverage([{...parent,city,bloodGroups:['A+','O+','B+']}],
    [['Khalishpur','A+'],['Khalishpur','O+'],['Senhati','B+']].map(([area,group])=>({...sample,city,area,group,total:1})));
  const place=data.countries[0].locations[0];
  assert.equal(place.city,city);
  assert.equal(place.bloodPath,'/blood-donors/bangladesh/chandanimahal-bn');
  assert.equal(place.englishName,'Chandanimahal');
  assert.deepEqual(place.areas.map(a=>a.path),['khalishpur','senhati'].map(slug=>place.bloodPath+'/areas/'+slug));
  assert.deepEqual(place.areas.map(a=>a.groups),[{'A+':1,'O+':1},{'B+':1}]);
  assert.equal(place.areas[1].localName,'সেনহাটি');
});

test('location URLs preserve existing ASCII paths and retain other writing systems',()=>{
  assert.equal(toLocationSlug("Cox's Bazar"),'coxs-bazar');
  assert.equal(toLocationSlug('  --- '),'');
  for(const city of ['東京','বাংলা','রাজশাহী'])assert.match(toLocationSlug(city),/^local-[0-9a-f]+$/);
  assert.notEqual(toLocationSlug('東京'),toLocationSlug('京都'));
  assert.equal(toLocationSlug('বগুড়া'),toLocationSlug('বগুড়া'));
});

test('Bangla labels are district-scoped and never create coverage without listings',()=>{
  const city='Kurigram', area='Chilmari';
  const data=buildCoverage([{...parent,city},parent],[{...sample,city,area},{...sample,area}]);
  assert.equal(data.locationPages,4);
  const [kurigram,dhaka]=data.countries[0].locations;
  assert.equal(kurigram.localName,'কুড়িগ্রাম');
  assert.equal(kurigram.areas[0].localName,'চিলমারী');
  assert.equal(dhaka.areas[0].localName,undefined);
  assert.equal(buildCoverage([{...parent,city}],[]).nestedAreas,0);
  assert.equal(buildCoverage([{...parent,bloodCount:0,organCount:1}],[sample]).nestedAreas,0);
});

test('every administrative service label resolves in its own parent',()=>{
  const cities=[...new Set(admin.map(a=>a.district))];
  const data=buildCoverage(cities.map(city=>({...parent,city})),
    admin.map(p=>({...sample,city:p.district,area:p.area})));
  assert.equal(data.nestedAreas,admin.length);
  for(const p of data.countries[0].locations){
    for(const a of p.areas)assert.match(a.localName||'',/\p{Script=Bengali}/u,a.path);
  }
});
