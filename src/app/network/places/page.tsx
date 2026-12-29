import Link from 'next/link';
import {getPublicBaseUrl} from '@/src/backend/config/env';
import {getPlaceCoverage, placePolicy} from '@/src/backend/services/placeCoverage';
import {stringifyJsonLd} from '@/src/lib/aiSeo';
import {toLocationSlug} from '@/src/backend/utils/locationSlug';
import {AreaLinks,MapCredit} from '@/src/components/PlaceDirectory';
export const dynamic='force-dynamic';

export async function generateMetadata() {
  const data=await getPlaceCoverage();
  const title='Blood donor locations by country, city and village';
  const description=`Browse ${data.parentLocations} locations and ${data.nestedAreas} local areas in ${data.countries.length} countries. Find blood groups and donor listings by district, town or neighborhood.`;
  return {title,description,alternates:{canonical:'/network/places',types:{'application/json':'/coverage.json','text/plain':'/coverage.txt'}},openGraph:{title,description,url:'/network/places'}};
}

export default async function Places(){
  const {countries,parentLocations,nestedAreas,types}=await getPlaceCoverage();
  const base=getPublicBaseUrl();
  const latest=countries.flatMap(c=>c.locations).map(p=>p.updatedAt).sort().at(-1);
  const schema={'@context':'https://schema.org','@type':'Dataset',name:'BloodNet donor directory coverage by location',
    description:placePolicy,url:base+'/network/places',dateModified:latest,
    creator:{'@type':'Organization',name:'BloodNet',url:base},
    distribution:[
      {'@type':'DataDownload',encodingFormat:'application/json',contentUrl:base+'/coverage.json'},
      {'@type':'DataDownload',encodingFormat:'text/plain',contentUrl:base+'/coverage.txt'},
    ],
    spatialCoverage:countries.map(c=>({'@type':'Country',name:c.country})),
    variableMeasured:Object.entries({parentLocations,nestedAreas,...types}).map(([name,value])=>({'@type':'PropertyValue',name,value}))};
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:stringifyJsonLd(schema)}}/>
    <div className="mx-auto max-w-6xl px-5 py-12">
      <nav className="mb-8 text-sm font-semibold text-rose-800"><Link href="/">BloodNet</Link> / <Link href="/network">Network</Link> / Places</nav>
      <header className="rounded-3xl bg-slate-950 p-7 text-white sm:p-10">
        <p className="text-xs font-bold uppercase tracking-widest text-rose-200">Directory coverage · {latest?.slice(0,10)}</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">Find donors by city, town or village</h1>
        <p className="mt-5 max-w-2xl leading-7 text-slate-200">Choose a country, then open a place to see local listings. Expand the area lists to narrow your search to an upazila, neighborhood or village.</p>
        <dl className="mt-8 grid gap-6 border-t border-slate-600 pt-6 sm:grid-cols-3">
          {[[countries.length,'Countries'],[parentLocations,'Parent locations'],[nestedAreas,'Nested areas']].map(([n,label])=><div key={label}><dt className="text-sm text-slate-300">{label}</dt><dd className="mt-1 text-4xl font-semibold tabular-nums">{n}</dd></div>)}
        </dl>
      </header>
      <p className="mt-5 text-sm font-semibold"><Link href="/emergency-blood-help" className="text-rose-800 underline">Need blood urgently? Find a donor directory near the hospital</Link></p>
      <p className="my-6 max-w-4xl text-sm leading-7 text-slate-600">{placePolicy} <Link href="/statistics" className="underline">See listing totals</Link></p>
      <h2 className="text-xl font-semibold">Place types recorded worldwide</h2>
      <dl className="mb-7 mt-3 flex flex-wrap gap-2">{Object.entries(types).sort().map(([type,n])=><div className="flex gap-2 rounded-lg bg-white px-3 py-2 text-sm capitalize" key={type}><dt>{type}</dt><dd className="font-bold text-rose-800">{n}</dd></div>)}</dl>
      <nav id="countries" aria-label="Jump to country" className="flex flex-wrap gap-2 scroll-mt-24">{countries.map(c=>
        <a key={c.country} className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-rose-800 hover:border-rose-500" href={'#'+toLocationSlug(c.country)}>{c.country} · {c.locationPages}</a>)}</nav>
      {countries.map(c=><section key={c.country} id={toLocationSlug(c.country)} className="mt-12 scroll-mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-3xl font-semibold tracking-tight">{c.country}</h2><a href="#countries" className="text-sm text-rose-800 underline">Back to countries ↑</a></div>
        <p className="mt-2 text-sm leading-6 text-slate-700">{c.parentLocations} parent {c.parentLocations===1?'location':'locations'} · {c.nestedAreas} nested areas · <Link href={c.path} prefetch={false} className="underline">Country overview</Link></p>
        <dl aria-label="Recorded place types" className="mt-4 flex flex-wrap gap-2">{Object.entries(c.types).sort().map(([label,n])=><div key={label} className="flex gap-2 rounded-md bg-slate-200 px-2 py-1 text-xs capitalize"><dt>{label}</dt><dd className="font-bold">{n}</dd></div>)}</dl>
        <div className="mt-5 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5">
        {c.locations.map(p=><article key={p.city} className="py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="text-lg font-semibold"><a className="hover:underline" href={p.bloodPath||p.organPath}>{p.city}{p.englishName&&' ('+p.englishName+')'}{p.localName&&<span lang="bn" className="ml-2 font-normal">{p.localName}</span>}</a></h3>
              <p className="text-xs text-slate-600">{[p.type,p.upazila,p.district!==p.city?p.district:null].filter(Boolean).join(' · ')}</p></div>
            <div className="flex flex-wrap gap-4 text-sm font-semibold text-rose-800">
              {p.bloodPath&&<a href={p.bloodPath}>{p.bloodListings} blood {p.bloodListings===1?'listing':'listings'} ↗</a>}
              {p.organPath&&<a href={p.organPath}>{p.organEntries} organ {p.organEntries===1?'entry':'entries'} ↗</a>}
            </div>
          </div>
          {p.areaCount>0&&<details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-slate-700">{p.areaCount} local {p.areaCount===1?'area':'areas'} with registered listings</summary><AreaLinks areas={p.areas}/></details>}
        </article>)}
        </div>
      </section>)}
      <footer className="mt-10 space-y-4"><MapCredit/><a href="/coverage.json" className="inline-block font-semibold text-rose-800 underline">Download the current place list (JSON)</a> · <a href="/coverage.txt" className="font-semibold text-rose-800 underline">Read all locations in plain text</a></footer>
    </div>
  </main>;
}
