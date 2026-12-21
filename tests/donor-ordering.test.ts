import {test} from 'node:test';import assert from 'node:assert/strict';
import {compareDonors,distanceScore,selectServiceCity} from '../src/lib/donorOrdering';
import {discoverySnapshot} from '../src/lib/discoveryState';
import {mixDonorFeed} from '../src/lib/donorFeedMix';

const feedDonor = (id: string, group: string | null, city = 'Dhaka') => ({
 id, blood_group: group, location_city: city, location_country: 'Bangladesh',
 source_type: group === null ? 'COMMUNITY' : 'MANUAL', is_community: group === null,
 internal_lat: 23.8, internal_lng: 90.4, searchRank: 0,
});

test('long imported runs mix throughout All groups and keep a stable page sequence', () => {
 const rows = ['B+', 'O+', 'A+', 'AB+', 'O-', 'A-', 'B-', 'AB-'].flatMap((group, index) =>
   Array.from({length: index === 0 ? 240 : 48}, (_, position) => feedDonor(group + position, group)),
 );
 const mixed = mixDonorFeed(rows, row => row.searchRank, 'fixture');
 const ids = (list: typeof rows) => list.map(row => row.id);
 assert.equal(mixed[0], rows[0]);
 assert.deepEqual(ids(mixed).sort(), ids(rows).sort());
 for (const group of new Set(rows.map(row => row.blood_group))) {
  assert.deepEqual(ids(mixed.filter(row => row.blood_group === group)), ids(rows.filter(row => row.blood_group === group)));
 }
 for (const size of [16, 18]) {
  for (let offset = 0; offset <= rows.length - size; offset += size) {
   const page = mixDonorFeed(rows, row => row.searchRank, 'fixture').slice(offset, offset + size);
   assert.deepEqual(ids(page), ids(mixed.slice(offset, offset + size)));
   assert.ok(new Set(page.map(row => row.blood_group)).size > 1, 'page at ' + offset + ' should be mixed');
  }
 }
 assert.deepEqual(new Set(mixed.slice(0,16).map(row=>row.blood_group)), new Set(rows.map(row=>row.blood_group)));
 assert.doesNotMatch(mixed.map(row => row.blood_group === 'B+' ? 'B' : '.').join(''), /BBBB/);
 assert.notDeepEqual(ids(mixDonorFeed(rows,row=>row.searchRank,'another-instance')),ids(mixed));
});

test('mixing keeps community slots, search priority and geography, and spreads rare groups', () => {
 const batch = Array.from({length:50}, (_, i) => feedDonor('local-'+i, 'B+'));
 const rare = Array.from({length:5}, (_,i) => feedDonor('rare-'+i, 'O+'));
 const community = feedDonor('community', null);
 const other = feedDonor('other', 'AB-', 'Chattogram');
 const weaker = {...feedDonor('weaker','A+'),searchRank:1};
 const rows = [batch[0],community,other,...batch.slice(1),...rare,weaker];
 const mixed = mixDonorFeed(rows, row=>row.searchRank,'seed');
 assert.deepEqual(mixed.slice(0,3),rows.slice(0,3));
 assert.equal(mixed.at(-1),weaker);
 assert.ok(mixed.slice(3,16).some(row=>row.blood_group==='O+'));
 assert.ok(mixed.slice(32,48).some(row=>row.blood_group==='O+'));
 assert.deepEqual(mixDonorFeed(batch,row=>row.searchRank,'seed'),batch);
});
test('nearby distance precedes recency while newest preserves source and registration order',()=>{const row=(id:string,lat:number,date:string)=>({id,location_city:'Delhi',location_country:'India',internal_lat:lat,internal_lng:77,source_type:'REGISTERED',created_at:new Date(date),sort_at:new Date(date)});const near=row('near',28.6,'2020-01-01'),far=row('far',50,'2026-01-01');assert.deepEqual([far,near].sort((a,b)=>compareDonors(a,b,{sort:'NEARBY',viewerLat:28.6,viewerLng:77})).map(r=>r.id),['near','far']);assert.deepEqual([near,far].sort((a,b)=>compareDonors(a,b,{sort:'NEWEST',viewerLat:28.6,viewerLng:77})).map(r=>r.id),['far','near']);assert.equal(distanceScore(undefined,77,28,77),Infinity);});
test('service-city selection honors explicit search, viewer city and stable creation order',()=>{const city=(id:string,name:string,created:string)=>({id,city:name,country:'India',lat:1,lng:1,created_at:new Date(created)});const delhi=city('a','Delhi','2020-01-01'),mumbai=city('b','Mumbai','2026-01-01');assert.equal(selectServiceCity([delhi,mumbai],{sort:'NEARBY',search:'Mumbai',viewerCity:'Delhi'})?.id,'b');assert.equal(selectServiceCity([mumbai,delhi],{sort:'NEARBY',viewerCity:'Delhi'})?.id,'a');});

test('local registrations sort newest first before distance, while another city cannot jump ahead',()=>{
 const row=(id:string,city:string,source:string,date:string,lat:number)=>({id,name:id,location_city:city,location_country:'Bangladesh',internal_lat:lat,internal_lng:90.4,source_type:source,created_at:new Date(date),sort_at:new Date(date)});
 const old=row('old','Dhaka','REGISTERED','2020-01-01',23.8),fresh=row('new','Dhaka','REGISTERED','2026-01-01',23.9),manual=row('manual','Dhaka','MANUAL','2026-10-01',23.8),other=row('other','Chattogram','REGISTERED','2026-10-02',23.8);
 const sorted=[manual,other,old,fresh].sort((a,b)=>compareDonors(a,b,{sort:'NEARBY',priorityCountry:'Bangladesh',viewerCountry:'Bangladesh',viewerCity:'Dhaka',viewerLat:23.8,viewerLng:90.4}));
 assert.deepEqual(sorted.map(row=>row.id),['new','old','manual','other']);
});
test('discovery summaries exclude queries, blood groups, phones and coordinates',()=>{const summary=discoverySnapshot('/api/public/donors',new URLSearchParams({country:'Pakistan',search:'private name',bloodGroup:'B+',viewerLat:'23',viewerLng:'90'}),0);assert.deepEqual(summary,{kind:'blood',country:'Pakistan',scope:'local',count:0,empty:true,filtersRetained:true});assert.ok(!JSON.stringify(summary).includes('private name'));assert.ok(!JSON.stringify(summary).includes('B+'));});

import {ClickEventSchema,analyticsComponentLabel} from '../src/lib/analytics';
import {openFreshHome} from '../src/lib/homeNavigation';
test('Home always performs a fresh root document navigation, including repeated clicks',()=>{const visits:string[]=[];const location={assign:(url:string|URL)=>{visits.push(String(url));}};openFreshHome(location);openFreshHome(location);assert.deepEqual(visits,['/','/']);});
test('analytics records category interactions without blood groups or organ values',()=>{for(const label of ['Blood Filter O-','Organ Blood Filter AB+','Organ Filter Kidney']){const event=ClickEventSchema.parse({page:'india',component:label,deviceType:'mobile'});assert.match(event.component,/Filter change$/);assert.equal(event.component,analyticsComponentLabel(label));}assert.equal(analyticsComponentLabel('Blood Filter All'),'Blood Filter All');});
