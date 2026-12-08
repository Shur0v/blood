import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {packEncrypted,unpackEncrypted,fileHash} from '../src/backend/services/recoveryArchive';
import {guideFlows,guideStepCount,guideMarkdown,guideSearch} from '../src/lib/platformGuide';
import {platformSwitches} from '../src/lib/platformSwitches';
import {validStorageKey} from '../src/backend/services/recoveryMedia';
import {ADMIN_EVENT_CATALOG} from '../src/lib/adminNotifications';
import {readMaintenance,writeMaintenance,maintenanceAllows,maintenanceHtml} from '../src/lib/maintenanceState.server';
import { transferRecoveryFile } from '../src/lib/recoveryDownload';

test('backup download counts received bytes and saves the exact encrypted payload', async () => {
 const payload = Uint8Array.of(0, 255, 1, 4);
 const progress: number[] = [];
 const received: number[] = [];
 let closed = false;
 const destination = new WritableStream<Uint8Array>({
  write(chunk) { received.push(...chunk); },
  close() { closed = true; },
 });
 const result = await transferRecoveryFile(new Response(payload, { headers: { 'Content-Length': '4' } }),
  update => progress.push(update.received), destination);
 assert.equal(result, 'saved');
 assert.equal(closed, true);
 assert.deepEqual(received, [...payload]);
 assert.equal(progress[0], 0);
 assert.equal(progress.at(-1), 4);
});

test('backup download rejects truncated files and delegates large transfers without buffering them', async () => {
 let aborted = false;
 const destination = new WritableStream<Uint8Array>({ abort() { aborted = true; } });
 await assert.rejects(transferRecoveryFile(new Response(Uint8Array.of(1), { headers: { 'Content-Length': '2' } }),
  () => {}, destination), /before the full file arrived/);
 assert.equal(aborted, true);
 const response = new Response(Uint8Array.of(1), { headers: { 'Content-Length': String(200 * 1024 ** 2) } });
 assert.equal(await transferRecoveryFile(response, () => {}), 'browser-download');
});
test('the notification event catalog covers every transactional trigger and uses real reviewed fields',()=>{
 const migration=fs.readFileSync('prisma/migrations/20261027090000_admin_operations/migration.sql','utf8');
 const triggers=[...migration.matchAll(/CREATE TRIGGER bloodnet_admin_event AFTER INSERT OR UPDATE OR DELETE ON "(\w+)"/g)].map(match=>match[1]);
 assert.deepEqual([...ADMIN_EVENT_CATALOG.map(event=>event.table)].sort(),triggers.sort());
 const schema=fs.readFileSync('prisma/schema.prisma','utf8');
 for(const event of ADMIN_EVENT_CATALOG){const model=schema.match(new RegExp('model '+event.table+' \\{([\\s\\S]*?)\\n\\}'))?.[1];assert.ok(model);for(const field of event.fields)assert.match(model,new RegExp('\\b'+field+'\\s'));}
});
import {downloadGrant,validDownloadGrant,progressToken,verifyProgressToken} from '../src/backend/services/recoveryStore';
const temporary=()=>fs.mkdtempSync(path.join(os.tmpdir(),'bloodnet-operations-unit-'));
function clean(dir:string){assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep+'bloodnet-operations-unit-'));fs.rmSync(dir,{recursive:true,force:true});}
test('the guide has unique searchable steps, real source references and switch destinations',()=>{assert.ok(guideStepCount>100);assert.equal(new Set(guideFlows.map(f=>f.id)).size,guideFlows.length);const steps=guideFlows.flatMap(f=>f.steps);assert.equal(new Set(steps.map(s=>s.id)).size,steps.length);for(const flow of guideFlows){assert.ok(flow.steps.length>=3,flow.id);for(const source of flow.sources)assert.ok(fs.existsSync(source),source);}assert.ok(guideSearch(guideFlows.find(f=>f.id==='location')!).includes('timezone'));assert.match(guideMarkdown(),/patient-ID|patient ID/);for(const control of platformSwitches){assert.ok(control.href.startsWith('/private/console-'));assert.ok(control.effect.length>20);assert.ok(control.reverse.length>10);}assert.equal(new Set(platformSwitches.map(s=>s.id)).size,platformSwitches.length);});
test('encrypted packages round-trip exact binary data and reject wrong passwords and tampering',async()=>{const dir=temporary();try{const original=Buffer.from([0,255,13,10,0,7]),source=path.join(dir,'source');fs.writeFileSync(source,original);fs.writeFileSync(path.join(dir,'manifest'),'{}');const file=path.join(dir,'backup.bloodnet');await packEncrypted([{name:'database.dump',file:source},{name:'manifest.json',file:path.join(dir,'manifest')}],file,'test-only-recovery-password');assert.ok(!fs.readFileSync(file).includes(Buffer.from('database.dump')));await assert.rejects(unpackEncrypted(file,path.join(dir,'wrong'),'another-test-password'),/Wrong recovery password/);await unpackEncrypted(file,path.join(dir,'valid'),'test-only-recovery-password');assert.deepEqual(fs.readFileSync(path.join(dir,'valid','database.dump')),original);assert.equal(await fileHash(source),await fileHash(path.join(dir,'valid','database.dump')));const bytes=fs.readFileSync(file);bytes[45]^=1;fs.writeFileSync(file,bytes);await assert.rejects(unpackEncrypted(file,path.join(dir,'tampered'),'test-only-recovery-password'),/damaged/);}finally{clean(dir);}});
test('authenticated archives still reject traversal, duplicates, unsupported and incomplete inventories',async()=>{const dir=temporary();try{const source=path.join(dir,'a');fs.writeFileSync(source,'test');for(const [name,entries]of [['traversal',[{name:'../escape',file:source}]],['duplicate',[{name:'database.dump',file:source},{name:'database.dump',file:source}]],['missing',[{name:'manifest.json',file:source}]]] as const){const file=path.join(dir,name+'.bloodnet');await packEncrypted([...entries],file,'test-only-recovery-password');await assert.rejects(unpackEncrypted(file,path.join(dir,name),'test-only-recovery-password'),/Unsafe|Incomplete/);}assert.equal(fs.existsSync(path.join(dir,'escape')),false);for(const key of ['local/slider/../secrets','/etc/passwd','local/slider/a\\b','slider//a','other/./file'])assert.equal(validStorageKey(key),false,key);assert.equal(validStorageKey('local/slider/2026-10-26/example.webp'),true);}finally{clean(dir);}});
test('maintenance deadlines persist and expired recovery locks cannot reopen public traffic',()=>{const dir=temporary(),oldRoot=process.env.BLOODNET_OPERATIONS_DIR,oldPublic=process.env.BLOODNET_PUBLIC_RUNTIME_DIR;process.env.BLOODNET_OPERATIONS_DIR=dir;process.env.BLOODNET_PUBLIC_RUNTIME_DIR=path.join(dir,'public');try{writeMaintenance({enabled:true,deadline:new Date(Date.now()+60000).toISOString(),message:'Check <safe> & details',lock:null,failed:false,updatedAt:''});assert.equal(readMaintenance().enabled,true);assert.match(maintenanceHtml(),/Check &lt;safe&gt; &amp; details/);writeMaintenance({...readMaintenance(),deadline:new Date(0).toISOString()});assert.equal(readMaintenance().enabled,true,'Expiry waits for the helper to clear both traffic and database write gates');writeMaintenance({...readMaintenance(),enabled:true,lock:'active-job'});assert.equal(readMaintenance().enabled,true);writeMaintenance({...readMaintenance(),lock:null,failed:true});assert.equal(readMaintenance().enabled,true);assert.equal(maintenanceAllows('/api/users/me/profile','PATCH'),false);assert.equal(maintenanceAllows('/api/integrations/prescriptions','POST'),false);assert.equal(maintenanceAllows('/api/analytics/clicks','POST'),false);assert.equal(maintenanceAllows('/api/admin/recovery/jobs','POST'),true);assert.equal(maintenanceAllows('/private/console-example/workspace','GET'),true);assert.equal(maintenanceAllows('/api/admin/users/x','PATCH'),false);assert.equal(maintenanceAllows('/blood/odisha','GET'),false);}finally{if(oldRoot===undefined)delete process.env.BLOODNET_OPERATIONS_DIR;else process.env.BLOODNET_OPERATIONS_DIR=oldRoot;if(oldPublic===undefined)delete process.env.BLOODNET_PUBLIC_RUNTIME_DIR;else process.env.BLOODNET_PUBLIC_RUNTIME_DIR=oldPublic;clean(dir);}});
test('progress grants cannot authorize downloads and downloads bind administrator, operation and expiry',()=>{const dir=temporary(),old=process.env.BLOODNET_OPERATIONS_DIR;process.env.BLOODNET_OPERATIONS_DIR=dir;try{const id='00000000-0000-4000-8000-000000000001',progress=progressToken(id),grant=downloadGrant(id,'admin-a');assert.equal(verifyProgressToken(progress,id),true);assert.equal(verifyProgressToken(progress,'another'),false);assert.equal(validDownloadGrant(progress,id,'admin-a'),false);assert.equal(validDownloadGrant(grant,id,'admin-a'),true);assert.equal(validDownloadGrant(grant,id,'admin-b'),false);assert.equal(verifyProgressToken(grant,id),false);}finally{if(old===undefined)delete process.env.BLOODNET_OPERATIONS_DIR;else process.env.BLOODNET_OPERATIONS_DIR=old;clean(dir);}});


import {NotificationTargetSchema,TARGET_KINDS,notificationPaths,notificationLink} from '../src/lib/notificationTargets';
test('every notification target has an allowlisted destination and arbitrary redirect URLs cannot escape administration',()=>{assert.deepEqual(Object.keys(notificationPaths).sort(),[...TARGET_KINDS].sort());for(const kind of TARGET_KINDS)assert.equal(NotificationTargetSchema.safeParse({kind,id:'reference'}).success,true);for(const href of ['https://attacker.invalid/path','//attacker.invalid/path','javascript:alert(1)','http://[','/api/users/me'])assert.equal(notificationLink(href,'notice'),'/private/console-0be5626d4305f192e37e/workspace?notification=notice');assert.equal(NotificationTargetSchema.safeParse({kind:'User',id:'reference',payload:'private contents'}).success,false);assert.equal(NotificationTargetSchema.safeParse({kind:'UnknownDatabaseModel',id:'reference'}).success,false);});
