import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const load=createRequire(path.resolve(process.env.BLOODNET_UI_TEST_PACKAGE||'package.json')),{JSDOM}=load('jsdom');
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://localhost/private/console-test/workspace/documentation',pretendToBeVisual:true});
for(const key of ['window','document','HTMLElement','Element','SVGElement','Node','Event','MouseEvent','KeyboardEvent','FocusEvent','CustomEvent','MutationObserver','FormData','location','history','localStorage','sessionStorage'])globalThis[key]=dom.window[key];
globalThis.self=dom.window;globalThis.innerWidth=1280;globalThis.innerHeight=900;Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.matchMedia=window.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});HTMLElement.prototype.scrollIntoView=function(){};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let copied='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{copied=value;}},configurable:true});let downloaded;URL.createObjectURL=blob=>{downloaded=blob;return 'blob:synthetic-guide';};URL.revokeObjectURL=()=>{};window.HTMLAnchorElement.prototype.click=function(){};
const {default:React,act}=await import('react');globalThis.React=React;const {createRoot}=await import('react-dom/client');let root=createRoot(document.getElementById('root'));
const {default:Guide}=await import(pathToFileURL(process.cwd()+'/src/components/PlatformGuide.tsx'));const {guideFlows,guideStepCount}=await import(pathToFileURL(process.cwd()+'/src/lib/platformGuide.ts'));
const button=text=>[...document.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
function setValue(node,value){const setter=Object.getOwnPropertyDescriptor(node.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:node.tagName==='SELECT'?window.HTMLSelectElement.prototype:window.HTMLInputElement.prototype,'value').set;setter.call(node,value);node.dispatchEvent(new Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));}
await act(async()=>root.render(React.createElement(Guide)));
assert.equal(document.querySelectorAll('[data-workflow]').length,guideFlows.length);assert.equal(document.querySelectorAll('.bn-guide-card').length,guideStepCount);
const first=document.getElementById('step-platform-1');await act(async()=>first.querySelector('button').focus());assert.ok(document.querySelector('[role=tooltip]'));await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(document.querySelector('[role=tooltip]'),null);
await act(async()=>first.querySelector('button').click());assert.equal(first.querySelector('.bn-guide-expanded').hidden,false);assert.match(first.querySelector('.bn-guide-expanded').textContent,/Visitors browse public directories/);
await act(async()=>first.querySelector('input[type=checkbox]').click());assert.equal(JSON.parse(localStorage.getItem('bloodnet-guide-reviewed-v1')).length,1);
await act(async()=>setValue(document.querySelector('[aria-label="Search the complete platform guide"]'),'unfindable-workflow-xyz'));assert.equal(document.querySelectorAll('[data-workflow]').length,0);assert.match(document.body.textContent,/No matching workflows/);await act(async()=>button('Show complete guide').click());assert.equal(document.querySelectorAll('[data-workflow]').length,guideFlows.length);
await act(async()=>setValue(document.querySelector('[aria-label="Guide chapter"]'),'Recovery & migration'));assert.ok(document.querySelectorAll('[data-workflow]').length>3);assert.equal(document.querySelector('[data-workflow=location]'),null);
await act(async()=>setValue(document.querySelector('[aria-label="Guide chapter"]'),'all'));await act(async()=>button('Download full guide').click());const exported=await downloaded.text();for(const flow of guideFlows)assert.ok(exported.includes(flow.title));assert.match(exported,/Switch Directory/);assert.match(exported,/Technical catalog/);
await act(async()=>document.querySelector('#step-platform-1 [aria-label^="Copy link"]').click());assert.match(copied,/#step-platform-1$/);
await act(async()=>root.unmount());history.replaceState(null,'','#step-location-2');root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(Guide)));assert.equal(document.getElementById('details-location-2').hidden,false);assert.equal(document.querySelector('#step-platform-1 input').checked,true);
await act(async()=>root.unmount());root=createRoot(document.getElementById('root'));
let read=false,requests=[];const fixture={id:'00000000-0000-4000-8000-000000000001',type:'account.created',family:'registration',title:'Synthetic registration',detail:'A safe account summary.',country:'India',city:'Chennai',href:'/private/console-test/workspace/users',reminder:false,occurredAt:'2026-10-26T00:00:00Z'};
globalThis.fetch=async(url,init={})=>{requests.push({url:String(url),method:init.method||'GET'});if(init.method==='PATCH'){read=JSON.parse(init.body).read;return Response.json({success:true});}return Response.json({success:true,data:{items:[{...fixture,read}],unreadCount:read?0:1,countries:['India'],nextCursor:null}});};
const {AdminNotificationProvider,AdminNotificationBell,default:Notifications}=await import(pathToFileURL(process.cwd()+'/src/components/AdminNotifications.tsx'));
await act(async()=>root.render(React.createElement(AdminNotificationProvider,null,React.createElement(AdminNotificationBell),React.createElement(Notifications))));assert.match(document.querySelector('.bn-notice').className,/registration.*peach/);await act(async()=>document.querySelector('[aria-controls="admin-notification-preview"]').click());assert.ok(document.getElementById('admin-notification-preview'));await act(async()=>document.querySelector('.bn-notice-foot button').click());assert.ok(requests.some(r=>r.method==='PATCH'));assert.equal(document.querySelector('.bn-badge'),null);const calls=requests.length;await act(async()=>new Promise(resolve=>setTimeout(resolve,80)));assert.equal(requests.length,calls,'No recurring notification reload');
await act(async()=>root.unmount());root=createRoot(document.getElementById('root'));let maintenance={enabled:false,deadline:'',message:'',finishing:false},command;
globalThis.fetch=async(url,init={})=>{if(String(url).includes('/maintenance')){if(init.method==='POST'){command=JSON.parse(init.body);maintenance={enabled:command.action==='start',deadline:new Date(Date.now()+60000).toISOString(),message:command.message,finishing:false};}return Response.json({success:true,data:maintenance});}return Response.json({success:true,data:{jobs:[],workerAvailable:true,restoreEnabled:false,target:'synthetic_database'}});};
const {default:DatabasePage}=await import(pathToFileURL(process.cwd()+'/src/app/private/console-0be5626d4305f192e37e/workspace/database/page.tsx'));await act(async()=>root.render(React.createElement(DatabasePage)));assert.equal(document.querySelector('h1').textContent,'Database');assert.match(document.body.textContent,/single encrypted .bloodnet file/);assert.ok([...document.querySelectorAll('button')].some(n=>n.textContent.includes('Upload & inspect')));assert.ok([...document.querySelectorAll('button')].find(n=>n.textContent.includes('Download full recovery package')).disabled);await act(async()=>[...document.querySelectorAll('button')].find(n=>n.textContent.includes('Start maintenance')).click());assert.ok(document.querySelector('[role=dialog]'));await act(async()=>setValue(document.getElementById('recovery-admin-password'),'synthetic-admin-password'));await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(command.action,'start');assert.equal(document.querySelector('[role=dialog]'),null);assert.match(document.body.textContent,/Software Under Maintenance/);
const readyBackup = { id: 'fixture-backup', kind: 'backup', status: 'READY', stage: 'Ready' };
let transfer;
window.showSaveFilePicker = async () => ({ createWritable: async () => new WritableStream() });
globalThis.fetch = async (url, init = {}) => {
 if (String(url).endsWith('/download') && init.method !== 'POST') {
  return new Response(new ReadableStream({ start(controller) { transfer = controller; } }), { headers: { 'Content-Length': '4' } });
 }
 if (String(url).endsWith('/download')) return Response.json({ success: true });
 if (String(url).endsWith('/maintenance')) return Response.json({ success: true, data: maintenance });
 return Response.json({ success: true, data: { jobs: [readyBackup], workerAvailable: true, restoreEnabled: false } });
};
await act(async()=>button('Refresh').click());
await act(async()=>button('Download').click());
await act(async()=>setValue(document.getElementById('recovery-admin-password'),'synthetic-admin-password'));
await act(async()=>{
 document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
 await new Promise(resolve=>setTimeout(resolve,0));
 transfer.enqueue(Uint8Array.of(1,2));
});
const downloadBar = document.querySelector('progress[aria-label="Recovery package download"]');
assert.equal(downloadBar.value, 2);
assert.equal(downloadBar.max, 4);
assert.match(document.body.textContent,/2 B of 4 B · 50%/);
await act(async()=>{ transfer.enqueue(Uint8Array.of(3,4)); transfer.close(); });
assert.match(document.body.textContent,/Backup downloaded and saved as bloodnet-fixture-backup.bloodnet/);
await act(async()=>root.unmount());dom.window.close();console.log('Admin guide, notifications, maintenance and measured backup download progress passed.');
