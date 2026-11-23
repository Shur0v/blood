'use client';
import PakistanLocalEditor from './pakistan/local/PakistanLocalEditor';
import {useNotificationEditor} from './NotificationFocus';
import ManagedImagePicker from './ManagedImagePicker';
import {useState,useRef} from 'react';
import IndiaLocalEditor from './india/local/IndiaLocalEditor';
import UsaEditor from './usa/UsaEditor';
import type {RegionalContentInput} from '@/src/lib/regionalContent';
import RegionalDesignEditor from './RegionalDesignEditor';
import {regionalDesignContrastError} from '@/src/lib/regionalDesign';
import {toLocationSlug} from '@/src/backend/utils/locationSlug';
import {regionForCountry, type CountryScope} from '@/src/lib/adminRegions';
type RecordRow=RegionalContentInput&{key:string};
type Place={country:string;city:string};
const blank=(country='Nepal',city:string|null=null):RegionalContentInput=>({country,city,title:'',summary:'',published:false,slides:[],design:{}});
export default function RegionalContentEditor({region, initialCountry}: {region?: CountryScope; initialCountry?: string} = {}){
 const selectedImage=useRef<import('@/src/lib/publicImages').ManagedImage|null>(null);
 const [records,setRecords]=useState<RecordRow[]>([]),[places,setPlaces]=useState<Place[]>([]),[value,setValue]=useState(blank()),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[imageUrls,setImageUrls]=useState<Record<string,string>>({}),[message,setMessage]=useState('');
 const focus=useNotificationEditor('RegionalPageContent',loaded,()=>{if(focus?.target)choose(focus.target.country||value.country,focus.target.city||null);});
 const pending=Boolean(focus)&&(!loaded||value.country!==focus?.target?.country||(value.city||'')!==(focus?.target?.city||''));
 const field='w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 dark:border-gray-700 dark:bg-[#0f1115] dark:text-slate-100';
 async function load(){
  if(loaded||busy)return;
  setBusy(true);
  try{
   const response=await fetch('/api/admin/regional-content',{cache:'no-store',credentials:'include'});
   const body=await response.json();
   if(!response.ok||!body.success)throw Error(body.message||'Could not load regional content.');
   const matches=(country:string)=>!region||regionForCountry(country)===region;
   const scopedPlaces=(body.data.locations as Place[]).filter(place=>matches(place.country));
   const scopedRecords=(body.data.records as RecordRow[]).filter(record=>matches(record.country));
   const country=scopedRecords.find(row=>!row.city&&(!region?row.country===initialCountry:true))?.country
     || scopedPlaces.find(place=>place.country.toLowerCase()===initialCountry?.toLowerCase())?.country
     || scopedPlaces[0]?.country || initialCountry || 'Nepal';
   setRecords(scopedRecords);
   setPlaces(scopedPlaces);
   setImageUrls(Object.fromEntries(body.data.assets.map((asset:{id:string;public_url:string})=>[asset.id,asset.public_url])));
   setValue(scopedRecords.find(row=>row.country===country&&!row.city)||blank(country));
   setLoaded(true);
  }catch(error){setMessage(error instanceof Error?error.message:'Could not load content.');}finally{setBusy(false);}
 }
 function choose(country:string,city:string|null){setValue(records.find(row=>row.country===country&&(row.city||null)===(city||null))||blank(country,city));setMessage('');}
 async function save(){setBusy(true);setMessage('');try{const payload={country:value.country,city:value.city,title:value.title,summary:value.summary,published:value.published,slides:value.slides,design:value.design||{}};const response=await fetch('/api/admin/regional-content',{method:'PUT',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),body=await response.json();if(!response.ok||!body.success)throw Error(body.message||'Save failed.');setRecords(current=>[...current.filter(row=>row.key!==body.data.key),body.data]);setValue(body.data);setMessage(value.published?'Regional update published. New page visits show this content.':'Draft saved. Public pages use the published country update or their normal fallback.');}catch(error){setMessage(error instanceof Error?error.message:'Save failed.');}finally{setBusy(false);}}
 return <>{(!region||region==='pakistan')&&<PakistanLocalEditor/>}{(!region||region==='india')&&<IndiaLocalEditor/>}{(!region||region==='us')&&<UsaEditor/>}<details id="editor-regional" data-notification-pending={pending?'true':'false'} className="rounded-2xl border border-gray-200 bg-white p-6 text-slate-900 shadow-sm dark:border-gray-800 dark:bg-[#1a1b23] dark:text-slate-100" onToggle={event=>{if(event.currentTarget.open)void load();}}><summary className="cursor-pointer text-lg font-semibold">Regional page content, design & images</summary><p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">Manage regional layouts, headings, colors, real community updates and images. Country settings apply to its cities; a published city override replaces them. Leave update text empty for design-only changes. Removing an image here does not delete the stored file.</p>
 {loaded&&<div className="mt-6 space-y-5"><div className="grid gap-4 md:grid-cols-2"><label>Country<select disabled={busy} className={field} value={value.country} onChange={event=>choose(event.target.value,null)}>{[...new Set([value.country,...places.map(place=>place.country)])].sort().map(country=><option key={country}>{country}</option>)}</select></label><label>City override<select disabled={busy} className={field} value={value.city||''} onChange={event=>choose(value.country,event.target.value||null)}><option value="">All cities in this country</option>{places.filter(place=>place.country===value.country).map(place=><option key={place.city}>{place.city}</option>)}</select></label></div>
 {value.city&&records.some(row=>row.country===value.country&&!row.city&&row.published)&&<button type="button" className="text-sm underline" onClick={()=>{const source=records.find(row=>row.country===value.country&&!row.city&&row.published)!;setValue({...value,title:source.title,summary:source.summary,slides:source.slides,design:source.design||{}});}}>Start from published country settings</button>}
 <a className="inline-block text-sm underline" href={'/blood-donors/'+toLocationSlug(value.country)+'/'+toLocationSlug(value.city||places.find(place=>place.country===value.country)?.city||'')} target="_blank" rel="noopener noreferrer">Open public regional page ↗</a>
 <label className="block">Update title<input maxLength={140} className={field} value={value.title} onChange={event=>setValue({...value,title:event.target.value})}/></label><label className="block">Regional description<textarea rows={4} maxLength={1200} className={field} value={value.summary} onChange={event=>setValue({...value,summary:event.target.value})}/></label>
 <RegionalDesignEditor country={value.country} city={value.city} value={value.design||{}} onChange={design=>setValue({...value,design})}/>
 {value.slides.length<6&&<ManagedImagePicker captionLimit={360} key={value.country+':'+value.city} allowDecorative={false} onSelected={image=>{selectedImage.current=image;setImageUrls(current=>({...current,[image.id]:image.url}));}} onChange={placement=>{if(placement&&value.slides.length<6)setValue(current=>({...current,slides:[...current.slides,{assetId:placement.assetId,alt:placement.alt||'Decorative community image',caption:placement.caption||placement.alt||'Community image',credit:selectedImage.current?.metadata.credit||'Credit not provided',sourceUrl:selectedImage.current?.metadata.sourcePage||'',eventDate:''}]}));}}/>}
 {value.slides.map((slide,index)=><fieldset key={slide.assetId+'-'+index} className="rounded-xl border border-slate-200 p-4"><legend className="px-2 font-semibold">Image {index+1}</legend><img src={imageUrls[slide.assetId]} alt="Uploaded regional image preview" className="mb-4 h-36 w-full rounded-lg object-cover"/><div className="grid gap-3 md:grid-cols-2">{(['alt','caption','credit','sourceUrl','eventDate'] as const).map(key=><label key={key}>{({alt:'Image description (required)',caption:'Caption (required)',credit:'Photo credit (required)',sourceUrl:'Source URL (HTTPS, optional)',eventDate:'Event / photo date (optional)'})[key]}<input type={key==='eventDate'?'date':key==='sourceUrl'?'url':'text'} className={field} value={slide[key]} onChange={event=>setValue({...value,slides:value.slides.map((item,i)=>i===index?{...item,[key]:event.target.value}:item)})}/></label>)}</div><div className="mt-4 flex gap-4"><button type="button" disabled={index===0||busy} onClick={()=>{const slides=[...value.slides];[slides[index-1],slides[index]]=[slides[index],slides[index-1]];setValue({...value,slides});}}>Move earlier</button><button type="button" disabled={busy} onClick={()=>setValue({...value,slides:value.slides.filter((_,i)=>i!==index)})}>Remove from page</button></div></fieldset>)}
 <p className="text-xs text-slate-500 dark:text-slate-400">Saving a published entry updates its public pages. Unticking publication removes this override and restores the country/default version.</p>
 <label className="flex items-center gap-3"><input type="checkbox" checked={value.published} onChange={event=>setValue({...value,published:event.target.checked})}/> Publish this update (confirm the images, dates and descriptions are accurate and approved for public use)</label><button disabled={busy||Boolean(regionalDesignContrastError(value.country,value.design))} type="button" onClick={()=>void save()} className="rounded-full bg-rose-700 px-6 py-3 font-semibold text-white disabled:opacity-50">{busy?'Working…':'Save regional content'}</button></div>}
 {!loaded&&message&&<button type="button" onClick={()=>void load()}>Retry loading</button>}{message&&<p role="status" className="mt-4 text-sm">{message}</p>}</details></>;
}
