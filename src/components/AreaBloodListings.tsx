'use client';

import { useEffect, useState } from 'react';
import { areaFilter } from '@/src/lib/urgentSearch';
import { bloodGroupToSlug } from '@/src/lib/seoRouting';
import CityLandingDonorGrid from './CityLandingDonorGrid';

type Props = { country: string; city: string; area: string; groups: string[] };

export default function AreaBloodListings({country,city,area,groups}: Props) {
  const [group,setGroup] = useState<string | null>(null);
  useEffect(()=>{
    const sync = () => setGroup(areaFilter(window.location.hash) || '');
    sync();
    window.addEventListener('hashchange',sync);
    return () => window.removeEventListener('hashchange',sync);
  },[]);
  const missing = group && !groups.includes(group);
  return <>
    <div className="mx-auto max-w-7xl px-4 pb-5">
      {groups.map(g=><span key={g} id={'group='+bloodGroupToSlug(g)} className="block scroll-mt-24" aria-hidden="true"/>)}
      <label className="flex flex-wrap items-center gap-3 font-semibold">Filter listings in {area}
        <select className="rounded-lg border border-slate-400 bg-white px-3 py-2 text-slate-950"
          disabled={group===null} value={group || ''} onChange={event=>{
            const value=event.target.value;
            const fragment=value ? '#group='+bloodGroupToSlug(value) : '';
            window.history.replaceState(window.history.state,'',location.pathname+location.search+fragment);
            setGroup(value);
          }}>
          <option value="">All groups</option>
          {missing && <option value={group}>{group}</option>}
          {groups.map(g=><option key={g} value={g}>{g}</option>)}
        </select>
      </label>
      {missing && <p className="mt-4" role="status">No current {group} listings in {area}. Check the wider directory below or contact the hospital.</p>}
    </div>
    {group!==null && !missing && <CityLandingDonorGrid key={group} mode="blood" city={city} country={country} area={area} bloodGroup={group||undefined}/>}
  </>;
}
