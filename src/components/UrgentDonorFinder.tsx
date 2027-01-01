'use client';
import {trackPilot} from '@/src/lib/organicPilotClient';

import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { BLOOD_GROUPS, type BloodGroup } from '@/src/lib/seoRouting';
import { resultPath, searchIndex, searchPlaces, type SearchPlace } from '@/src/lib/urgentSearch';

export default function UrgentDonorFinder({ places }: { places: SearchPlace[] }) {
  useEffect(()=>{trackPilot('organic_landing');},[]);
  const [query,setQuery] = useState('');
  const [group,setGroup] = useState<BloodGroup | ''>('');
  const [limit,setLimit] = useState(6);
  const index = useMemo(() => searchIndex(places), [places]);
  const results = searchPlaces(index,query,group);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7" aria-labelledby="location-search">
    <h2 className="text-2xl font-bold" id="location-search">Find a donor directory</h2>
    <label htmlFor="hospital-place" className="mt-5 block text-sm font-semibold">City, district or area near the hospital</label>
    <div className="relative mt-2">
      <Search size={19} className="pointer-events-none absolute left-4 top-4 text-slate-500" aria-hidden/>
      <input id="hospital-place" type="search" autoComplete="off" maxLength={100}
        className="h-13 w-full rounded-xl border border-slate-400 bg-white py-3 pl-11 pr-3 text-base text-slate-950 focus:outline-2 focus:outline-rose-700"
        placeholder="Dhaka, উত্তরা, Bogura…" value={query} onChange={e=>{setQuery(e.target.value);setLimit(6)}}/>
    </div>
    <fieldset className="mt-4"><legend className="text-sm font-semibold">Blood group requested by the hospital</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {(['', ...BLOOD_GROUPS] as const).map(g=><button type="button" key={g} aria-pressed={g===group}
          className="min-h-11 min-w-12 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 hover:border-rose-700 aria-pressed:border-rose-800 aria-pressed:bg-rose-800 aria-pressed:text-white"
          onClick={()=>{setGroup(g);setLimit(6)}}>{g || 'All groups'}</button>)}
      </div>
    </fieldset>
    <div className="mt-4 text-sm leading-6 text-slate-600" role="status">
      {!query.trim() ? 'Enter a place to see local directories. Keep patient details out of the search box.' :
        results.length ? results.length+' matching '+(results.length===1?'place':'places')+(group?' with '+group+' listings':'') :
        'No directory matches these filters. Check the spelling or search the wider district. Ask the hospital about other arrangements.'}
    </div>
    {results.length>0 && <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
      {results.slice(0,limit).map(place=><li key={place.path}>
        <a href={resultPath(place,group)!} className="flex items-center justify-between gap-2 py-3 font-bold text-rose-800 hover:underline">
          <span>{place.name}{group && ' · '+group}<span className="block text-sm font-normal text-slate-600">{place.context}</span></span>
          <ArrowUpRight aria-hidden size={20}/>
        </a>
      </li>)}
    </ul>}
    {results.length>limit && <button type="button" onClick={()=>setLimit(n=>n+12)} className="mt-4 text-sm font-bold text-rose-800 underline">Show more places</button>}
    <a href="/network/places" className="mt-5 block w-fit text-sm font-bold text-rose-800 underline">Browse all locations</a>
    <noscript>Use the location directory to choose the hospital’s city and blood group.</noscript>
  </section>;
}
