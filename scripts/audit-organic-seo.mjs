import { writeFile } from 'node:fs/promises';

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
const paths = ['/', ...priority, ...comparisons];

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
const report = { checkedAt: new Date().toISOString(), origin: origin.origin, maps,
  uniqueSitemapURLs: sitemapMembership.size,
  URLsRepeatedAcrossSitemaps: [...sitemapMembership.values()].filter(value => value.length > 1).length,
  priorityCount: priority.length, pages };
const output = process.argv[2];
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
else console.log(JSON.stringify(report, null, 2));
