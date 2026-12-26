import Link from 'next/link';
import {getPlaceCoverage} from '@/src/backend/services/placeCoverage';
import { donorLocationPath, getDonorLocations } from '@/src/backend/services/donorLocations';

export default async function DonorLocationDirectory({limit,country}:{limit?:number;country?:string}) {
  let rows;
  try { rows = await getDonorLocations(); } catch { return <p className="mx-auto max-w-7xl px-4 py-6 text-sm text-slate-600">The donor location directory is temporarily unavailable. <Link href="/cities" className="underline">Try again</Link>.</p>; }
  if(country)rows=rows.filter(row=>row.country.toLowerCase()===country.toLowerCase());
  const coverage=country==='Bangladesh'?await getPlaceCoverage().then(data=>data.countries.find(c=>c.country===country)).catch(()=>undefined):undefined;
  const locations = limit ? [...rows].sort((a,b)=>b.updatedAt.getTime()-a.updatedAt.getTime()).slice(0,limit) : rows;
  if (!locations.length) return <p className="px-8 py-6 text-sm text-slate-600">No participating city listings are currently recorded{country?' for '+country:''}. <Link href="/countries" className="underline">Browse other countries</Link>.</p>;
  return <section aria-labelledby="active-donor-locations" className="mx-auto max-w-7xl px-4 py-12"><h2 id="active-donor-locations" className="text-2xl font-semibold tracking-tight text-slate-900">{country?'Donor locations in '+country:'Find blood and organ donors by location'}</h2><p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600">Explore cities with active donor entries. Each location page shows its current blood groups or organ pledges and helps you reach relevant volunteers.</p>
  {!!coverage?.nestedAreas&&<div className="mt-5 rounded-xl border border-rose-100 bg-rose-50 p-5 text-slate-900">
    <h3 className="font-semibold">Blood donor coverage across Bangladesh</h3>
    <p className="mt-2 max-w-3xl text-sm leading-7">{coverage.parentLocations} parent locations include {coverage.nestedAreas} nested service areas. The directory covers {coverage.types.upazila||0} upazilas, {coverage.types.town||0} towns and {coverage.types.village||0} villages identified in the map data. Use the area lists to look for a donor closer to your collection point.</p>
    <Link className="mt-3 inline-block text-sm font-semibold text-rose-800 underline" href="/network/places#bangladesh">Browse all {coverage.locationPages} Bangladesh locations →</Link>
  </div>}
  <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{locations.map(row=><li key={`${row.country}:${row.city}`} className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-semibold text-slate-900">{row.city}, {row.country}</h3><div className="mt-3 space-y-2 text-sm text-rose-700">{row.bloodCount>0&&<Link className="block underline underline-offset-4" href={donorLocationPath(row,'blood')}>{row.bloodCount.toLocaleString()} blood donor {row.bloodCount===1?'entry':'entries'}</Link>}{row.organCount>0&&<Link className="block underline underline-offset-4" href={donorLocationPath(row,'organ')}>{row.organCount.toLocaleString()} organ donor {row.organCount===1?'entry':'entries'}</Link>}</div></li>)}</ul>{limit&&rows.length>limit&&<Link href="/cities" className="mt-6 inline-block font-semibold text-rose-700 underline">Browse all donor locations</Link>}</section>;
}
