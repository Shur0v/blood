import {test} from 'node:test';import assert from 'node:assert/strict';
import {compareDonors,distanceScore,selectServiceCity} from '../src/lib/donorOrdering';
import {discoverySnapshot} from '../src/lib/discoveryState';
import {donorFeedWindow,mixDonorFeed} from '../src/lib/donorFeedMix';

const feedDonor = (id: string, group: string | null, city = 'Dhaka') => ({
 id, blood_group: group, location_city: city, location_country: 'Bangladesh',
 source_type: group === null ? 'COMMUNITY' : 'MANUAL', is_community: group === null,
 internal_lat: 23.8, internal_lng: 90.4, searchRank: 0,
});

test('mixed donor pages keep their order across requests and window boundaries', () => {
 const rows = Array.from({length: 106}, (_, i) => feedDonor(String(i),
   [20, 25, 30, 68, 73, 80, 100].includes(i) ? 'O+' : 'B+'));
 const order = {sort: 'NEARBY' as const, viewerLat: 23.8, viewerLng: 90.4};
 const mixed = mixDonorFeed(rows, order, row => row.searchRank);
 const ids = (list: typeof rows) => list.map(row => row.id);
 assert.deepEqual(ids(mixed.slice(0, 4)), ids(rows.slice(0, 4)));
 for (const group of ['B+', 'O+']) {
  assert.deepEqual(ids(mixed.filter(row => row.blood_group === group)), ids(rows.filter(row => row.blood_group === group)));
 }
 for (const limit of [16, 18]) {
  const pages = [];
  for (let offset = 0; offset < rows.length; offset += limit) {
   const {skip, take, pageStart} = donorFeedWindow(offset, limit, true);
   const window = rows.slice(skip, skip + take);
   const page = mixDonorFeed(window, order, row => row.searchRank).slice(pageStart, pageStart + limit);
   assert.equal(window.length > pageStart + limit, offset + limit < rows.length);
   pages.push(page);
  }
  assert.deepEqual(ids(pages.flat()), ids(mixed));
  assert.equal(new Set(ids(pages.flat())).size, rows.length);
  assert.equal(new Set(pages[0].map(row => row.blood_group)).size, 2);
  assert.equal(new Set(pages[1].map(row => row.blood_group)).size, 2);
  assert.equal(new Set(pages[3].map(row => row.blood_group)).size, 2);
 }
 assert.deepEqual(donorFeedWindow(16, 16, false), {skip:16, take:17, pageStart:0});
});

test('mixing cannot borrow donors across search, city, source, distance or community boundaries', () => {
 const base = Array.from({length:10}, (_, i) => feedDonor(`local-${i}`, 'B+'));
 const alternate = feedDonor('alternate', 'O+');
 const order = {sort: 'NEARBY' as const, viewerLat: 23.8, viewerLng: 90.4};
 for (const after of [
  [{...alternate, searchRank:1}],
  [{...alternate, location_city:'Chattogram'}],
  [{...alternate, source_type:'REGISTERED'}],
  [{...alternate, internal_lat:23.9}],
  [feedDonor('community', null), alternate],
 ]) {
  const rows = [...base, ...after];
  assert.deepEqual(mixDonorFeed(rows, order, row => row.searchRank), rows);
 }
 assert.deepEqual(mixDonorFeed(base, order, row => row.searchRank), base);
 const distantRank = [...Array.from({length:32},(_, i) => feedDonor(`batch-${i}`, 'B+')), alternate];
 assert.ok(mixDonorFeed(distantRank, order, row => row.searchRank).indexOf(alternate) >= 8);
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
