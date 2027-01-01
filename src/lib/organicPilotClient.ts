'use client';
import { isGoogleOrganic,pilotPageKey,type PilotEventSchema } from './organicPilot';
import type { z } from 'zod';
type Stage=z.infer<typeof PilotEventSchema>['stage'];
let entry:{pageKey:string;session:string;started:number;sent:Set<Stage>}|null=null;
let attempted=false;
let pending=Promise.resolve();

export function trackPilot(stage:Stage) {
  if(typeof window==='undefined')return;
  if(!attempted){
    attempted=true;
    const pageKey=pilotPageKey(location.pathname);
    const navigation=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
    const originalPath=navigation?new URL(navigation.name).pathname:null;
    if(pageKey && originalPath===location.pathname && crypto?.randomUUID){
      try {
        const previous=JSON.parse(sessionStorage.getItem('bloodnet-organic-pilot')||'null');
        const valid=navigation?.type==='reload' && previous?.pageKey===pageKey && Date.now()-previous.started<30*60*1000;
        if(!valid && !isGoogleOrganic(document.referrer,location.search)){sessionStorage.removeItem('bloodnet-organic-pilot');return;}
        const session=valid?previous.session:crypto.randomUUID();
        const started=valid?previous.started:Date.now();
        sessionStorage.setItem('bloodnet-organic-pilot',JSON.stringify({pageKey,session,started}));
        entry={pageKey,session,started,sent:new Set()};
      } catch {entry=null;}
    }
  }
  if(!entry||entry.pageKey!==pilotPageKey(location.pathname)||Date.now()-entry.started>=30*60*1000)return;
  const current=entry;
  if(current.sent.has(stage))return;
  current.sent.add(stage);
  // Serialize the landing and result stages so the server can enforce prerequisites.
  pending=pending.then(async()=>{
    const response=await fetch('/api/analytics/organic-pilot',{
      method:'POST',referrerPolicy:'origin',headers:{'Content-Type':'application/json'},keepalive:true,
      body:JSON.stringify({pageKey:current.pageKey,session:current.session,stage})
    });
    if(!response.ok)current.sent.delete(stage);
  }).catch(()=>{current.sent.delete(stage);});
}
