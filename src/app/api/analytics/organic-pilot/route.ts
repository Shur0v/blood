import { NextResponse } from 'next/server';
import { PilotEventSchema } from '@/src/lib/organicPilot';
import { getPrisma } from '@/src/backend/config/db';
import { securityDigest } from '@/src/backend/utils/security';
import { boundedBody } from '@/src/backend/utils/boundedBody';

export async function POST(req:Request) {
  try {
    const origin=req.headers.get('origin');
    if(!origin||new URL(origin).host!==new URL(req.url).host && origin!=='https://bloodnet.live')
      return new NextResponse(null,{status:403});
    const parsed=PilotEventSchema.safeParse(JSON.parse(new TextDecoder().decode(await boundedBody(req,1024))));
    if(!parsed.success)return new NextResponse(null,{status:400});
    const {pageKey,session,stage}=parsed.data;
    const day=new Date().toISOString().slice(0,10);
    const digest=(name:string)=>securityDigest('organic-pilot:'+day+':'+pageKey+':'+session+':'+name);
    await getPrisma().$transaction(async tx=>{
      await tx.$executeRaw`DELETE FROM "OrganicPilotReceipt" WHERE created_at < now()-interval '2 days'`;
      const prerequisite=stage==='local_contact_tap'?'local_result_shown':stage==='organic_landing'?null:'organic_landing';
      if(prerequisite){
        const previous=await tx.$queryRaw<Array<{digest:string}>>`SELECT digest FROM "OrganicPilotReceipt" WHERE digest=${digest(prerequisite)}`;
        if(!previous.length)return;
      }
      const inserted=await tx.$executeRaw`INSERT INTO "OrganicPilotReceipt" (digest) VALUES (${digest(stage)}) ON CONFLICT DO NOTHING`;
      if(inserted)await tx.$executeRaw`INSERT INTO "OrganicPilotDaily" (day,page_key,stage,count)
        VALUES (${day}::date,${pageKey},${stage},1)
        ON CONFLICT (day,page_key,stage) DO UPDATE SET count="OrganicPilotDaily".count+1`;
    });
    return new NextResponse(null,{status:204,headers:{'Cache-Control':'no-store'}});
  } catch {return new NextResponse(null,{status:503,headers:{'Cache-Control':'no-store'}});}
}
