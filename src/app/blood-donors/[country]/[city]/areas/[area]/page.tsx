import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getPublicBaseUrl} from '@/src/backend/config/env';
import {locationAreas} from '@/src/backend/services/placeCoverage';
import {stringifyJsonLd} from '@/src/lib/aiSeo';
import {bloodGroupToSlug} from '@/src/lib/seoRouting';
import {AreaLinks,MapCredit} from '@/src/components/PlaceDirectory';
import AreaBloodListings from '@/src/components/AreaBloodListings';

export const dynamic='force-dynamic';
type Props={params:Promise<{country:string;city:string;area:string}>};
async function readPlace(params:Props['params']){
  const {country,city,area}=await params;
  const parent=await locationAreas(country,city);
  const place=parent?.areas.find(p=>p.path===parent.bloodPath+'/areas/'+area);
  if(!place||!parent?.bloodPath)notFound();
  const name=place.name.includes(', ')?parent.city+', '+place.name:place.name+', '+parent.city;
  const title='Blood donors in '+name+(parent.englishName?' ('+parent.englishName+')':'')+', '+parent.country;
  const groups=Object.keys(place.groups);
  const summary=`${place.listings} active registered ${place.listings===1?'listing':'listings'} in ${name}${groups.length?' for '+groups.join(', '):''}.`;
  const description=summary+' '+(place.localName?place.localName+' এলাকার রক্তদাতা। ':'')+'Confirm availability directly before travelling.';
  return {parent,place,title,description,groups,summary};
}
export async function generateMetadata({params}:Props){
  const {title,description,place}=await readPlace(params);
  return {title,description,alternates:{canonical:place.path},robots:{index:true,follow:true},
    openGraph:{title,description,url:place.path,type:'website',images:['/opengraph-image']},
    twitter:{card:'summary_large_image',title,description,images:['/opengraph-image']}};
}
export default async function Area({params}:Props){
  const {place,parent,title,description,summary,groups}=await readPlace(params);
  const base=getPublicBaseUrl();
  const crumbs=[['BloodNet','/'],['Locations','/network/places'],[parent.country,'/network/'+(await params).country],[parent.city,parent.bloodPath!],[place.name,place.path]];
  const region={'@type':'Place',name:parent.city,alternateName:parent.localName||parent.englishName,
    containedInPlace:{'@type':'Country',name:parent.country}};
  const schema=[{'@context':'https://schema.org','@type':'CollectionPage',name:title,url:base+place.path,description,
    dateModified:place.updatedAt,spatialCoverage:{'@type':'Place',name:place.name,alternateName:place.localName,containedInPlace:region},
    publisher:{'@id':base+'#medical-org'},about:{'@id':base+'#donor-search-service'},
    mainEntity:{'@type':'ItemList',name:'Registered blood donor listings by group in '+place.name,
      numberOfItems:groups.length,itemListElement:groups.map((g,i)=>({
        '@type':'ListItem',position:i+1,name:g+' · '+place.groups[g]+' registered '+(place.groups[g]===1?'listing':'listings'),
        url:base+place.path+'#group='+bloodGroupToSlug(g),
      }))},
    isPartOf:{'@type':'CollectionPage',url:base+parent.bloodPath,name:'Blood donors in '+parent.city}},
    {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:crumbs.map(([name,path],i)=>({'@type':'ListItem',position:i+1,name,item:base+path}))}];
  const other=parent.areas.filter(a=>a.path!==place.path);
  const related=other.filter(a=>groups.some(g=>a.groups[g])).sort((a,b)=>b.listings-a.listings).slice(0,6);
  const localName=place.localName;
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:stringifyJsonLd(schema)}}/>
    <div className="mx-auto max-w-7xl px-4 py-10">
      <nav className="flex flex-wrap gap-2 text-sm text-rose-800" aria-label="Breadcrumb">{crumbs.map(([label,path],i)=>i===crumbs.length-1?<span className="text-slate-600" key={path}>{label}</span>:<span key={path}><Link className="hover:underline" href={path}>{label}</Link> /</span>)}</nav>
      <header className="mt-8 grid gap-8 rounded-3xl border border-slate-200 bg-white p-6 sm:p-10 lg:grid-cols-[3fr_2fr]">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-rose-800">{[place.type,place.upazila!==place.name?place.upazila:null,place.district].filter(Boolean).join(' · ')}</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
          {localName&&<p className="mt-2 text-xl" lang="bn">{localName}{parent.localName&&', '+parent.localName} এলাকার রক্তদাতা</p>}
          <p className="mt-6 leading-7">{summary} Check each listing for waiting periods or contact restrictions before arranging a visit.</p>
          <p className="mt-4 text-sm text-slate-600">Latest listed record update · <time dateTime={place.updatedAt}>{place.updatedAt.slice(0,10)}</time></p>
        </div>
        <div className="rounded-2xl bg-slate-950 p-6 text-white">
          <h2 className="font-semibold">Local listings by blood group</h2>
          <dl className="my-4 grid grid-cols-2 gap-2">{groups.map(g=><div key={g} className="flex justify-between rounded-lg bg-slate-800 px-4 py-2"><dt className="font-bold text-rose-200"><a href={'#group='+bloodGroupToSlug(g)} className="underline underline-offset-4" aria-label={'Show '+g+' listings in '+place.name}>{g}</a></dt><dd>{place.groups[g]}</dd></div>)}</dl>
          <p className="text-sm leading-6 text-slate-300">Confirm availability directly. For an emergency, contact the hospital or local emergency services first. <Link className="text-white underline" href="/emergency-blood-help">Urgent blood request steps</Link></p>
        </div>
      </header>
    </div>
    <AreaBloodListings city={parent.city} country={parent.country} area={place.name} groups={groups}/>
    <section className="mx-auto max-w-7xl px-4 pb-14">
      <h2 className="text-2xl font-semibold">Widen your search in {parent.city}</h2>
      <p className="my-4 max-w-3xl leading-7">The <Link href={parent.bloodPath!} className="font-semibold text-rose-800 underline">{parent.city} directory</Link> includes {parent.bloodListings} blood {parent.bloodListings===1?'listing':'listings'} across {parent.areaCount} named {parent.areaCount===1?'area':'areas'} and any city-wide contacts. Choose a group to see the wider results.</p>
      <div className="mb-7 flex flex-wrap gap-2">{parent.bloodGroups.map(g=><Link prefetch={false} className="rounded-lg border border-rose-200 bg-white px-4 py-2 font-semibold text-rose-800" key={g} href={parent.bloodPath+'/'+bloodGroupToSlug(g)}>{g} in {parent.city}</Link>)}</div>
      {related.length>0&&<><h3 className="font-semibold">Other areas listing at least one of the same groups</h3><AreaLinks areas={related}/></>}
      <div className="my-7 flex flex-wrap gap-6 text-sm font-semibold text-rose-800 underline"><Link href="/guides/coordinate-an-urgent-blood-request">How to coordinate a request</Link><Link href="/network/places">Browse all locations</Link></div>
      <MapCredit/>
    </section>
  </main>;
}
