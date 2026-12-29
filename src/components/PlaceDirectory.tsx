import { getPublicBaseUrl } from '@/src/backend/config/env';
import { stringifyJsonLd } from '@/src/lib/aiSeo';
import { bloodGroupToSlug } from '@/src/lib/seoRouting';
import type { PublicArea } from '@/src/backend/services/placeCoverage';

export function AreaLinks({areas,group}:{areas:PublicArea[];group?:string}) {
  return <ul className="grid gap-x-6 md:grid-cols-2 lg:grid-cols-3">
    {areas.map(a=><li key={a.path} className="border-b border-slate-200">
      <a href={group?a.path+'#group='+bloodGroupToSlug(group):a.path} className="group flex items-center justify-between gap-3 py-3 text-sm">
        <span><strong className="text-slate-900 group-hover:text-rose-700 group-hover:underline">{a.name}</strong>{a.localName&&<span lang="bn" className="ml-2 text-slate-700">{a.localName}</span>}
          <span className="block text-xs text-slate-600">{[a.type,a.upazila && a.upazila!==a.name && !a.name.includes(a.upazila) ? a.upazila : ''].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="rounded-md bg-rose-50 px-2 py-1 font-semibold tabular-nums text-rose-800">{group?a.groups[group]:a.listings}</span>
      </a>
    </li>)}
  </ul>;
}

export function MapCredit(){
  return <p className="text-xs leading-6 text-slate-600">Bangladesh map labels use <a href="https://www.openstreetmap.org/copyright" className="underline">© OpenStreetMap contributors</a> via Geofabrik (ODbL) and BBS/OCHA administrative boundaries (2023, CC BY-IGO). Bangla upazila names follow the <a className="underline" href="https://bangladesh.gov.bd/views/upazila-list">Bangladesh National Portal</a>. Types describe the map labels where available. Unclassified places appear as localities.</p>;
}

export function AreaSummary({areas,city,group}:{areas:PublicArea[];city:string;group?:string}) {
  const listed=group?areas.filter(a=>a.groups[group]):areas;
  if(!listed.length)return null;
  const schema = {
    '@context':'https://schema.org', '@type':'ItemList',
    name:[group,'Blood donor listings by area in',city].filter(Boolean).join(' '),
    numberOfItems:listed.length,
    itemListElement:listed.map((a,i)=>({
      '@type':'ListItem',position:i+1,
      item:{'@type':'Place',name:a.name,alternateName:a.localName,url:getPublicBaseUrl()+a.path,
        containedInPlace:{'@type':'Place',name:city}},
    })),
  };
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:stringifyJsonLd(schema)}}/>
    <details className="mt-6 rounded-xl border border-slate-200 bg-white px-5 py-4">
    <summary className="cursor-pointer font-semibold text-rose-800">Explore {listed.length} {listed.length===1?'area':'areas'} in {city}{group?' with '+group+' listings':''}</summary>
    <p className="my-3 text-sm leading-6 text-slate-600">Counts show active {group} registrations in each area. {group?'Open an area to see the matching listings.':'Open a place to see all listed blood groups.'}</p>
    <AreaLinks areas={listed} group={group}/>
    <div className="mt-4"><MapCredit/></div>
  </details></>;
}
