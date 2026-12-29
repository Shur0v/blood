import type { Metadata } from 'next';
import { ArrowUpRight, PhoneCall } from 'lucide-react';
import { getPublicBaseUrl } from '@/src/backend/config/env';
import { getPlaceCoverage } from '@/src/backend/services/placeCoverage';
import { districtName } from '@/src/connected/areas';
import dhakaPlaces from '@/src/backend/data/dhakaPlaces.json';
import { stringifyJsonLd } from '@/src/lib/aiSeo';
import type { SearchPlace } from '@/src/lib/urgentSearch';
import UrgentDonorFinder from '@/src/components/UrgentDonorFinder';

export const dynamic = 'force-dynamic';

const title = 'Urgent blood donor search by area and blood group';
const description = 'Contact the hospital first. Use BloodNet’s free directory to find volunteer blood donors near the hospital by city, area and requested blood group.';
const path = '/emergency-blood-help';
const sources = {
  hotline: 'https://bangladesh.gov.bd/pages/static-pages/69a55ba386514399668e4e89',
  safety: 'https://www.who.int/news-room/fact-sheets/detail/blood-safety-and-availability',
};
export const metadata: Metadata = {
  title, description, alternates: { canonical: path },
  openGraph: { title, description, url: path, type: 'website', images: ['/opengraph-image'] },
  twitter: { title, description, card: 'summary_large_image', images: ['/opengraph-image'] },
};

const oldNames: Record<string,string> = {
  Chattogram: 'Chittagong', Bogura: 'Bogra', Jashore: 'Jessore', Cumilla: 'Comilla', Barishal: 'Barisal',
};
const dhaka = new Map(dhakaPlaces.map(place=>[place.area,place.aliases]));
async function searchData() {
  const coverage = await getPlaceCoverage();
  const places: SearchPlace[] = [];
  const parents = coverage.countries.flatMap(c=>c.locations).filter(p=>p.bloodPath);
  for (const p of parents) {
    const bn = p.country==='Bangladesh';
    const aliases = bn ? [districtName(p.city,true),p.englishName,p.district,oldNames[p.city],'বাংলাদেশ'].filter(Boolean) : [];
    places.push({ name:p.city, context:[p.district!==p.city?p.district:null,p.country].filter(Boolean).join(', '),
      path:p.bloodPath!, groups:p.bloodGroups, aliases, nested:false });
    for(const area of p.areas) {
      const local = new Set(bn && p.city==='Dhaka' ? dhaka.get(area.name) || [] : []);
      if (area.localName) local.add(area.localName);
      places.push({ name:area.name, context:p.city+', '+p.country, path:area.path,
        groups:Object.keys(area.groups), aliases:[...local,...aliases], nested:true });
    }
  }
  const featured = parents.sort((a,b)=>b.areaCount-a.areaCount || b.bloodListings-a.bloodListings).slice(0,8);
  const updated = parents.map(p=>p.updatedAt).sort().at(-1);
  return { places, featured, updated, countries:new Set(parents.map(p=>p.country)).size };
}

export default async function EmergencyBloodHelpPage() {
  // Keep hospital guidance available even if the live directory is temporarily offline.
  const data = await searchData().catch(()=>null);
  const base = getPublicBaseUrl();
  const schema = [{
    '@context':'https://schema.org', '@type':'WebPage', url:base+path, name:title, description,
    inLanguage:['en','bn'], isPartOf:{'@id':base+'#website'}, publisher:{'@id':base+'#medical-org'},
    about:{'@id':base+'#donor-search-service'}, citation:Object.values(sources),
    relatedLink:[base+'/network/places',base+'/guides/coordinate-an-urgent-blood-request'],
  },{
    '@context':'https://schema.org', '@type':'BreadcrumbList',
    itemListElement:[['BloodNet','/'],['Blood donors','/blood'],['Urgent blood requests',path]].map(([name,url],i)=>({
      '@type':'ListItem', position:i+1, name, item:base+url,
    })),
  }];
  return <main className="min-h-screen bg-slate-50 text-slate-950">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:stringifyJsonLd(schema)}}/>
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-7">
      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap gap-2 text-sm text-slate-600">
        <a href="/" className="underline">BloodNet</a> / <a href="/blood" className="underline">Blood donors</a> / Urgent requests
      </nav>
      <div className="grid items-start gap-7 lg:grid-cols-2 lg:gap-12">
        <header>
          <p className="flex items-center gap-2 text-sm font-bold text-rose-800"><PhoneCall size={17} aria-hidden/> Hospital first</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-5xl">Need blood urgently?</h1>
          <p className="mt-5 text-lg font-semibold leading-7">Contact the treating hospital or local emergency services first. Never delay care while waiting for a donor to reply.</p>
          <p className="mt-4 leading-7 text-slate-700">If the hospital asks for volunteers, use BloodNet’s free directory to search near the collection site. A listing cannot confirm blood stock, a donor’s availability or a clinical match.</p>
          <div lang="bn" className="mt-5 rounded-xl border-l-4 border-rose-700 bg-rose-50 p-4 leading-7">
            <h2 className="font-bold">জরুরি রক্ত দরকার?</h2>
            <p>আগে হাসপাতালের সঙ্গে যোগাযোগ করুন। বাংলাদেশে জরুরি অ্যাম্বুলেন্সের জন্য <a href="tel:999" className="font-bold text-rose-900 underline">৯৯৯</a> নম্বরে কল করুন। রক্তদাতার উত্তরের অপেক্ষায় চিকিৎসা দেরি করবেন না।</p>
            <p className="mt-2">হাসপাতাল রক্তদাতা খুঁজতে বললে হাসপাতালের এলাকা লিখুন এবং তাদের জানানো রক্তের গ্রুপ বেছে নিন।</p>
          </div>
          <p className="mt-3 text-sm text-slate-700">In Bangladesh, call <a className="font-bold text-rose-800 underline" href="tel:999">999</a> for emergency services, including ambulance assistance. Elsewhere, use the local emergency number.</p>
        </header>
        {data?.places.length ? <UrgentDonorFinder places={data.places}/> :
          <p className="rounded-xl bg-white p-6">Local listings are temporarily unavailable. Stay in contact with the hospital. <a className="underline" href="/blood">Open the main donor search</a>.</p>}
      </div>
      <section className="my-10 grid gap-6 border-y border-slate-200 py-8 md:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold">What to ask the blood bank</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 leading-6 text-slate-700">
            <li>Does the hospital need volunteer donors? Confirm the requested group, component, collection desk and time.</li>
            <li>Who should the volunteer contact before travelling? Check any time limits or contact notices on their listing.</li>
            <li>What should we do if nobody replies? Ask the hospital for alternatives. The blood service checks eligibility and compatibility.</li>
          </ol>
        </div>
        <div className="rounded-2xl bg-slate-900 p-6 text-white">
          <h2 className="text-xl font-bold">A message for a volunteer</h2>
          <blockquote className="mt-4 leading-7">“The blood bank at [hospital, area] has asked for [group] donors for [date and time]. Could you contact [coordinator] privately before travelling? It’s fine if you can’t help.”</blockquote>
          <p lang="bn" className="mt-4 border-t border-slate-600 pt-4 leading-7">“[হাসপাতাল, এলাকা] থেকে [তারিখ ও সময়] [গ্রুপ] রক্তের জন্য দাতা চেয়েছেন। আসার আগে [সমন্বয়কারী]-এর সঙ্গে ব্যক্তিগতভাবে যোগাযোগ করতে পারবেন? সম্ভব না হলে কোনো সমস্যা নেই।”</p>
          <p className="mt-4 text-sm leading-6 text-slate-300">Keep reports, patient IDs and private numbers out of public posts. Tell volunteers when the request closes.</p>
        </div>
      </section>
      {data?.featured.length ? <section>
        <h2 className="text-2xl font-bold">Blood donor directories by area</h2>
        <p className="mt-2 max-w-3xl leading-7 text-slate-600">BloodNet lists blood donor contacts in {data.countries} countries. These locations have the most named service areas. Counts can overlap across locations.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.featured.map(p=><li key={p.bloodPath}><a href={p.bloodPath} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-rose-600">
            <span className="flex items-center justify-between font-bold text-rose-800">{p.city}<ArrowUpRight size={16} aria-hidden/></span>
            <span className="mt-2 block text-sm text-slate-700">{p.country} · {p.areaCount} areas</span>
            <span className="text-sm text-slate-700">{p.bloodListings} directory listings</span>
          </a></li>)}
        </ul>
        {data.updated && <p className="mt-3 text-sm text-slate-600">Most recent directory update · <time dateTime={data.updated}>{data.updated.slice(0,10)}</time> · <a className="underline" href="/statistics">How listings are counted</a></p>}
      </section> : null}
      <footer className="my-8 flex flex-wrap gap-5 text-sm font-semibold text-rose-800 underline">
        <a href="/guides/coordinate-an-urgent-blood-request">Full coordination checklist</a>
        <a href={sources.hotline}>Bangladesh national emergency numbers</a>
        <a href={sources.safety}>WHO guidance on blood safety</a>
      </footer>
    </div>
  </main>;
}
