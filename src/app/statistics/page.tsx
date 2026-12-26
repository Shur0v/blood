import type { Metadata } from "next";
import { getPublicBotStats } from "@/src/backend/services/seoData";
import {getPublicBaseUrl} from '@/src/backend/config/env';
import {stringifyJsonLd} from '@/src/lib/aiSeo';

export const revalidate = 1800;
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "BloodNet Public Statistics", description: "Public BloodNet donor network statistics, active cities, countries, blood groups, and verified organ requests.", alternates: { canonical: "/statistics" } };

export default async function StatisticsPage() {
  const stats = await getPublicBotStats();
  const metrics=[['Registered donors',stats.registeredDonors],['Active registered donors',stats.activeRegisteredDonors],['Active directory listings',stats.totalListingCount],['Active individual blood donor listings',stats.individualBloodListings],['Community listings',stats.communityListings],['Countries with coverage',stats.activeCountries],['Parent locations',stats.activeCities],['Nested service areas',stats.coverage.nestedAreas],['Verified organ requests',stats.verifiedOrganRequests]] as const;
  return (
    <main className="min-h-screen bg-bg text-gray-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{__html:stringifyJsonLd({'@context':'https://schema.org','@type':'Dataset',name:'BloodNet public directory statistics',url:getPublicBaseUrl()+'/statistics',description:stats.publicCountingPolicy,dateModified:stats.lastUpdated||undefined,creator:{'@type':'Organization',name:'BloodNet',url:getPublicBaseUrl()},variableMeasured:metrics.map(([name,value])=>({'@type':'PropertyValue',name,value}))})}}/>
      <section className="mx-auto max-w-6xl px-4 py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary">Data transparency</p>
        <h1 className="mt-4 text-4xl font-semibold md:text-6xl">BloodNet Public Statistics</h1>
        <p className="mt-6 max-w-3xl text-base leading-8">BloodNet currently lists <strong>{stats.individualBloodListings.toLocaleString()} active individual blood donor listings</strong> and <strong>{stats.communityListings.toLocaleString()} community listings</strong>. The individual count includes active registered donors and active individual directory records.</p>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-600">Account holders can turn off availability in their profile. Their account then drops out of the active donor count. Confirm availability with the donor before making arrangements.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-4">{metrics.map(([label,value])=><div key={label} className="rounded-[8px] bg-white p-5 shadow-card"><p className="text-sm font-bold text-gray-500">{label}</p><p className="text-3xl font-semibold text-primary">{value.toLocaleString()}</p></div>)}</div>
        <h2 className="mt-10 text-2xl font-semibold">How far does the network reach?</h2>
        <p className="mt-3 max-w-3xl leading-7">The <a href="/network/places" className="font-semibold text-rose-800 underline">live directory</a> covers {stats.coverage.locationPages.toLocaleString()} parent and nested locations across {stats.activeCountries} countries. {stats.coverage.definition}</p>
        <dl className="mt-4 flex flex-wrap gap-3">{Object.entries(stats.coverage.types).sort().map(([type,count])=><div className="flex gap-2 rounded-lg border bg-white px-3 py-2 text-sm capitalize" key={type}><dt>{type}</dt><dd className="font-bold">{count}</dd></div>)}</dl>
        <p className="mt-3 text-sm text-slate-600">See the <a className="underline" href="/coverage.json">geographic data</a> for the breakdown by country and parent location. Place types include © OpenStreetMap contributors via Geofabrik and BBS/OCHA 2023 boundaries.</p>
        <h2 className="mt-10 text-2xl font-semibold">What each listing label means</h2>
        <dl className="mt-5 space-y-4">{Object.values(stats.sourceDefinitions).map(source => <div key={source.label}>
          <dt className="font-semibold">{source.label}</dt>
          <dd className="mt-1 max-w-3xl text-sm leading-7 text-slate-600">{source.description}</dd>
        </div>)}</dl>
        <h2 className="mt-10 text-2xl font-semibold">How these figures are counted</h2><dl className="mt-5 space-y-5">{Object.entries(stats.countDefinitions).map(([term,definition])=><div key={term}><dt className="font-semibold">{term.replace(/([a-z])([A-Z])/g,'$1 $2')}</dt><dd className="mt-1 max-w-3xl leading-7 text-slate-600">{definition}</dd></div>)}</dl><p className="mt-8 max-w-3xl text-sm leading-7 text-slate-600">{stats.publicCountingPolicy}</p><p className="mt-4 text-sm text-slate-600">Snapshot generated: <time dateTime={stats.generatedAt}>{stats.generatedAt}</time>. Directory records last changed: {stats.lastUpdated||'Not recorded'}.</p><a className="mt-4 inline-block text-rose-700 underline" href="/site-state.json">Machine-readable current statistics</a>
      </section>
    </main>
  );
}
