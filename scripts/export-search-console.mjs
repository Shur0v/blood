import { createSign } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd(), false);

const property = 'sc-domain:bloodnet.live';
const origin = 'https://bloodnet.live';
const date = process.argv[2];
const output = process.argv[3];
if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !output) {
  throw new Error('Usage: node scripts/export-search-console.mjs YYYY-MM-DD /private/report.json (last fully reported date in Pacific time)');
}
const day = new Date(date+'T00:00:00Z');
if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== date || day.getTime() > Date.now()-2*86400000) {
  throw new Error('Specify a valid, fully reported past date.');
}
const credentialsFile = process.env.GOOGLE_SEARCH_CONSOLE_CREDENTIALS_FILE;
if (!credentialsFile) throw new Error('Search Console service-account credential path is not configured.');
const credentials = JSON.parse(await readFile(credentialsFile, 'utf8'));
if (credentials.type !== 'service_account' || !credentials.client_email || !credentials.private_key) throw new Error('Invalid service-account configuration.');
const epoch = Math.floor(Date.now()/1000);
const enc = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const unsigned = enc({alg:'RS256',typ:'JWT'})+'.'+enc({
  iss:credentials.client_email,scope:'https://www.googleapis.com/auth/webmasters.readonly',
  aud:'https://oauth2.googleapis.com/token',iat:epoch,exp:epoch+300
});
const assertion = unsigned+'.'+createSign('RSA-SHA256').update(unsigned).sign(credentials.private_key,'base64url');
async function request(url, options) {
  const response = await fetch(url,{...options, signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error('Google API returned HTTP '+response.status);
  return response.json();
}
const auth = await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
  grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion
})});
const headers = {Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'};
const api = 'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property);
const subtract = n => new Date(day.getTime()-n*86400000).toISOString().slice(0,10);
const periods = {latest28:{startDate:subtract(27),endDate:date},prior28:{startDate:subtract(55),endDate:subtract(28)},
  latest7:{startDate:subtract(6),endDate:date},latest90:{startDate:subtract(89),endDate:date}};
const geography = {dimension:'country',operator:'equals',expression:'bgd'};
const mobile = {dimension:'device',operator:'equals',expression:'MOBILE'};
const nonBrand = {dimension:'query',operator:'excludingRegex',expression:'(?i)blood[ .-]*net|ব্লাড ?নেট'};
async function query(period, dimensions, filters=[]) {
  const rows=[];
  for (let startRow=0; startRow<50000; startRow+=25000) {
    const result=await request(api+'/searchAnalytics/query',{method:'POST',headers,body:JSON.stringify({
      ...period,type:'web',dataState:'final',dimensions,rowLimit:25000,startRow,
      ...(filters.length?{dimensionFilterGroups:[{groupType:'and',filters}]}:{})
    })});
    rows.push(...(result.rows||[]));
    if ((result.rows||[]).length<25000) return {rows, truncated:false};
  }
  return {rows,truncated:true};
}
const report={checkedAt:new Date().toISOString(),property,periods,performance:{},inspection:{},
  notes:['Query rows may omit anonymized searches; use unfiltered totals for totals.','API inspection reflects the indexed version, not live tests.','Use console UI for indexing exclusions, manual actions, links, security, CWV and crawl reports.']};
for (const [key,period] of Object.entries(periods)) {
  report.performance[key]={
    propertyTotal:await query(period,[]),
    bangladeshTotal:await query(period,[],[geography]),
    countries:await query(period,['country']),
    devices:await query(period,['device'],[geography]),
    pages:await query(period,['page'],[geography]),
    disclosedNonBrand:await query(period,['query','page'],[geography,nonBrand]),
    mobileNonBrand:await query(period,['query','page'],[geography,mobile,nonBrand]),
  };
}
report.sitemaps = await request(api+'/sitemaps',{headers});
for (const path of ['/blood/o-negative/dhaka','/blood-donors/bangladesh/dhaka/o-negative',
  '/blood-donors/bangladesh/chattogram','/blood-donors/bangladesh/chittagong',
  '/blood-donors/india/dhaka','/blood-donors/bangladesh/dhaka']) {
  const result=await request('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{
    method:'POST',headers,body:JSON.stringify({inspectionUrl:origin+path,siteUrl:property,languageCode:'en-US'})
  });
  report.inspection[path]=result.inspectionResult?.indexStatusResult||null;
}
await writeFile(output,JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('Private Search Console report written. Review locally before sharing any search terms.');
