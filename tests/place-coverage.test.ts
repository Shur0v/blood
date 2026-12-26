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
