import assert from 'node:assert/strict';
import {test} from 'node:test';
import {areaFilter,locationText,resultPath,searchIndex,searchPlaces,type SearchPlace} from '../src/lib/urgentSearch';
import {BLOOD_GROUPS} from '../src/lib/seoRouting';

const city: SearchPlace={name:'Dhaka',context:'Bangladesh',path:'/blood-donors/bangladesh/dhaka',groups:['B+','AB-'],aliases:['ঢাকা'],nested:false};
const area: SearchPlace={name:'Uttara',context:'Dhaka, Bangladesh',path:city.path+'/areas/uttara',groups:['B+'],aliases:['উত্তরা','ঢাকা'],nested:true};
const other={...area,context:'Other, Bangladesh',path:'/blood-donors/bangladesh/other/areas/uttara',aliases:['উত্তরা']};
const index=searchIndex([area,other,city]);

test('emergency search handles Bangla names, digits and accented Latin place names',()=>{
  assert.deepEqual(searchPlaces(index,'ঢাকা উত্তরা','B+'),[area]);
  assert.equal(locationText('মিরপুর ১১'),locationText('মিরপুর 11'));
  assert.equal(locationText('বগুড়া'),locationText('বগুড়া'));
  assert.equal(locationText('Bāmnipur'),locationText('Bamnipur'));
  assert.equal(locationText("Cox’s Bazar"),locationText('Coxs Bazar'));
  assert.deepEqual(searchPlaces(index,'Dhaka',''),[city,area]);
  assert.deepEqual(searchPlaces(index,'uttara',''),[area,other]);
});

test('no substitution or widening for a group with no local entries',()=>{
  assert.deepEqual(searchPlaces(index,'Uttara','AB-'),[]);
  assert.deepEqual(searchPlaces(index,'Dhaka','AB-'),[city]);
  assert.deepEqual(searchPlaces(index,'','B+'),[]);
  assert.equal(resultPath(area,'AB-'),null);
  assert.equal(resultPath(area,''),area.path);
  assert.equal(resultPath(city,'B+'),city.path+'/b-positive');
  assert.equal(resultPath(area,'B+'),area.path+'#group=b-positive');
});

test('area filter accepts only the eight known groups and preserves the canonical path',()=>{
  for(const group of BLOOD_GROUPS){
    const url=new URL(resultPath({...area,groups:[group]},group)!,'https://bloodnet.live');
    assert.equal(url.pathname,area.path);
    assert.equal(url.search,'');
    assert.equal(areaFilter(url.hash),group);
  }
  for(const hash of ['#group=constructor','#group=__proto__','#group=missing','#group=o-positive&x=1',''])assert.equal(areaFilter(hash),null);
});
