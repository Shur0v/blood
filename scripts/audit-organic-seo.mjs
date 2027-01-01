import { readFile, writeFile } from 'node:fs/promises';

const origin = new URL(process.env.SEO_TEST_BASE_URL || 'https://bloodnet.live');
const canonicalOrigin = 'https://bloodnet.live';
const cities = {
  dhaka: ['o-positive','b-positive','a-positive','ab-positive','o-negative','b-negative','ab-negative'],
  chattogram: ['o-positive','b-positive','a-positive','ab-positive','b-negative'],
  cumilla: ['o-positive','b-positive','a-positive','ab-positive'],
};
const priority = ['/emergency-blood-help', ...Object.entries(cities).flatMap(([city, groups]) => {
  const path = '/blood-donors/bangladesh/' + city;
  return [path, ...groups.map(group => path + '/' + group)];
})];
const comparisons = ['/blood/dhaka','/city/dhaka','/blood/o-negative/dhaka',
  '/blood-donors/india/dhaka','/blood-donors/bangladesh/chittagong',
  '/blood-donors/bangladesh/comilla','/blood-donors/bangladesh/invalid-location-qa'];
const reserve = [
  '/blood-donors/bangladesh/dhaka/a-negative',
  ...['o-negative','ab-negative','a-negative'].map(group=>'/blood-donors/bangladesh/chattogram/'+group),
  ...['o-negative','b-negative','ab-negative','a-negative'].map(group=>'/blood-donors/bangladesh/cumilla/'+group),
];
const paths = ['/', ...priority, ...reserve, ...comparisons];

async function read(path) {
  const response = await fetch(new URL(path, origin), {
    redirect: 'manual', signal: AbortSignal.timeout(30000),
    headers: { 'User-Agent': 'BloodNet-SEO-Audit/1.0', Accept: 'text/html, application/xml, text/plain' }
  });
  return { status: response.status, headers: response.headers, text: await response.text() };
}

function attribute(tag, name) {
  return tag.match(new RegExp('(?:^|\\s)' + name + '=["\\\']([^"\\\']*)["\\\']', 'i'))?.[1];
}
function decode(value) {
  return value?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
function tags(html, name) {
  return [...html.matchAll(new RegExp('<' + name + '\\b[^>]*>', 'gi'))].map(match => match[0]);
}
function meta(html, name) {
  return decode(attribute(tags(html, 'meta').find(tag => attribute(tag, 'name')?.toLowerCase() === name) || '', 'content'));
}
function extractLocations(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => decode(match[1]));
}

const sitemapIndex = await read('/sitemap-index.xml');
if (sitemapIndex.status !== 200) throw new Error('Sitemap index HTTP ' + sitemapIndex.status);
const sitemapUrls = extractLocations(sitemapIndex.text);
const sitemapMembership = new Map();
const maps = [];
for (const url of sitemapUrls) {
  const parsed = new URL(url);
  if (parsed.origin !== canonicalOrigin) throw new Error('Unexpected sitemap host');
  try {
    const response = await read(parsed.pathname);
    const urls = response.status === 200 ? extractLocations(response.text) : [];
    maps.push({ sitemap: parsed.pathname, status: response.status, count: urls.length,
      duplicates: urls.length - new Set(urls).size });
    for (const page of new Set(urls)) {
      const member = sitemapMembership.get(page) || [];
      member.push(parsed.pathname);
      sitemapMembership.set(page, member);
    }
  } catch (error) {
    maps.push({ sitemap: parsed.pathname, error: error.name });
  }
}
const pages = [];
for (const path of paths) {
  try {
    const response = await read(path);
    const canonical = tags(response.text, 'link').filter(tag => attribute(tag, 'rel') === 'canonical').map(tag => decode(attribute(tag, 'href')));
    const title = decode(response.text.match(/<title>([^<]+)<\/title>/i)?.[1]);
    const h1 = [...response.text.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => decode(m[1].replace(/<[^>]+>/g, '').trim()));
    const robots = [meta(response.text, 'robots'), response.headers.get('x-robots-tag')].filter(Boolean);
    pages.push({ path, status: response.status, redirect: response.headers.get('location'),
      canonical, title, h1, hasDescription: Boolean(meta(response.text, 'description')),
      robots, sitemapMembership: sitemapMembership.get(canonicalOrigin + path) || [] });
    console.log(path, response.status, canonical.join(', '));
  } catch (error) { pages.push({ path, error: error.name }); }
}
const inventoryFile = new URL('../docs/organic-seo-url-review.csv', import.meta.url);
const inventory = (await readFile(inventoryFile, 'utf8')).trim().split(/\r?\n/).slice(1);
const inventoryStatus = { sets: inventory.length, crossCountry: 0, qualifiedMissingFromSitemaps: 0 };
for (const row of inventory) {
  const fields = [...row.matchAll(/"((?:""|[^"])*)"(?:,|$)/g)].map(match=>match[1].replace(/""/g, '"'));
  const qualified = fields[4];
  if (!qualified?.startsWith('/blood-donors/bangladesh/')) throw new Error('Invalid inventory row');
  if (fields[3] === 'Check countries') inventoryStatus.crossCountry++;
  if (!sitemapMembership.has(canonicalOrigin+qualified)) inventoryStatus.qualifiedMissingFromSitemaps++;
}
const report = { inventoryStatus, checkedAt: new Date().toISOString(), origin: origin.origin, maps,
  uniqueSitemapURLs: sitemapMembership.size,
  URLsRepeatedAcrossSitemaps: [...sitemapMembership.values()].filter(value => value.length > 1).length,
  priorityCount: priority.length, pages };
const strict = process.argv.includes('--strict');
const output = process.argv.slice(2).find(value=>!value.startsWith('--'));
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
else console.log(JSON.stringify(report, null, 2));

if (strict) {
  const failures = [];
  for (const map of maps) {
    if (map.status!==200 || map.duplicates) failures.push('Sitemap '+map.sitemap+' failed validation');
  }
  for (const page of pages.filter(row=>priority.includes(row.path))) {
    if (page.status!==200 || page.canonical?.length!==1 || page.canonical[0]!==canonicalOrigin+page.path ||
        !page.title || page.h1?.length!==1 || !page.hasDescription ||
        !page.sitemapMembership?.length || page.robots?.some(rule=>/\bnoindex\b/i.test(rule))) {
      failures.push('Priority page failed validation '+page.path);
    }
  }
  for (const page of pages.filter(row=>reserve.includes(row.path))) {
    if (page.status!==200 || page.canonical?.length!==1 || page.canonical[0]!==canonicalOrigin+page.path) {
      failures.push('Reserve page failed validation '+page.path);
    }
  }
  if (new Set(pages.filter(row=>priority.includes(row.path)).map(row=>row.title)).size!==priority.length) {
    failures.push('Priority page titles are not unique');
  }
  const invalid=pages.find(row=>row.path.endsWith('/invalid-location-qa'));
  if (invalid?.status!==404) failures.push('Invalid location must return HTTP 404');
  for (const failure of failures) console.error(failure);
  if(failures.length)process.exitCode=1;
}