import assert from 'node:assert/strict';
import {test} from 'node:test';
import { pilotPageKey,isGoogleOrganic,isLocalPilotDonor,PilotEventSchema } from '../src/lib/organicPilot';

test('pilot keys distinguish both countries and group paths',()=>{
  assert.notEqual(pilotPageKey('/blood-donors/bangladesh/dhaka/o-negative'),pilotPageKey('/blood-donors/bangladesh/dhaka/o-positive'));
  assert.equal(pilotPageKey('/blood-donors/india/dhaka/o-positive'),null);
  assert.equal(pilotPageKey('/blood-donors/bangladesh/dhaka/incorrect'),null);
  assert.equal(pilotPageKey('/blood-donors/bangladesh/dhaka?phone=private'),null);
  assert.equal(pilotPageKey('/emergency-blood-help'),'p00');
});
test('classify Google referrers without collecting raw URLs or paid clicks',()=>{
  assert.equal(isGoogleOrganic('https://www.google.com.bd/search?q=sensitive',''),true);
  assert.equal(isGoogleOrganic('https://google.com.evil.example/',''),false);
  assert.equal(isGoogleOrganic('https://google.com/','?gclid=x'),false);
  assert.equal(isGoogleOrganic('',''),false);
});
test('local results and contact attempts require the requested country and group',()=>{
  const local={city:'Dhaka',country:'Bangladesh',group:'O-'};
  assert.equal(isLocalPilotDonor(local,'Dhaka','Bangladesh','O-'),true);
  assert.equal(isLocalPilotDonor({...local,country:'India'},'Dhaka','Bangladesh','O-'),false);
  assert.equal(isLocalPilotDonor({...local,group:'O+'},'Dhaka','Bangladesh','O-'),false);
});
test('strict event schema rejects private fields and unknown page keys',()=>{
  const event={pageKey:'p01',session:'f54a9ef4-4022-4b49-b583-9c046ec48ffd',stage:'organic_landing'};
  assert.ok(PilotEventSchema.safeParse(event).success);
  assert.equal(PilotEventSchema.safeParse({...event,phone:'private'}).success,false);
  assert.equal(PilotEventSchema.safeParse({...event,pageKey:'p99'}).success,false);
});
