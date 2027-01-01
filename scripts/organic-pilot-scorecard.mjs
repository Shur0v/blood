import nextEnv from '@next/env';
import pg from 'pg';
nextEnv.loadEnvConfig(process.cwd(), false);
const date=process.argv[2];
if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Usage: node scripts/organic-pilot-scorecard.mjs YYYY-MM-DD (last complete UTC day)');
const end=new Date(date+'T00:00:00Z');
if(!Number.isFinite(end.getTime())||end.toISOString().slice(0,10)!==date||end.getTime()>=Date.now()-86400000)throw new Error('Select a valid completed day.');
const offset=days=>new Date(end.getTime()-days*86400000).toISOString().slice(0,10);
const periods=[{name:'previous28',start:offset(55),end:offset(28)},{name:'latest28',start:offset(27),end:date}];
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
await client.connect();
const rate=(n,d)=>d>=10&&n>=0&&n<=d?(100*n/d):null;
try {
  await client.query('BEGIN READ ONLY');
  const results=[];
  for(const period of periods){
    const result=await client.query('SELECT stage,sum(count)::int as total FROM "OrganicPilotDaily" WHERE day BETWEEN $1::date AND $2::date AND page_key<>$3 GROUP BY stage',[period.start,period.end,'p00']);
    const totals=Object.fromEntries(result.rows.map(row=>[row.stage,row.total]));
    const landing=totals.organic_landing||0,local=totals.local_result_shown||0,contact=totals.local_contact_tap||0;
    const suppress=n=>n>=10?n:null;
    results.push({...period,landing:suppress(landing),local:suppress(local),contact:suppress(contact),empty:suppress(totals.no_local_result||0),errors:suppress(totals.results_load_error||0),localResultRate:local>=10?rate(local,landing):null,contactAttemptRate:contact>=10?rate(contact,local):null});
  }
  console.log(JSON.stringify({utc:true,smallCellsSuppressed:true,periods:results,notes:'Directory landing sessions only. Emergency-help landings are excluded. Contact taps do not measure completed calls or donations.'},null,2));
  await client.query('ROLLBACK');
} finally {await client.end();}
