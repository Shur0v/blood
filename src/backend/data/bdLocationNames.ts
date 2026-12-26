import chattogramPlaces from './chattogramPlaces.json';
import dhakaPlaces from './dhakaPlaces.json';
import localities from './bdLocalities.json';
import { FALLBACK_CITY_DATA } from './locationFallbacks';
import { normalizeLocationText } from '@/src/lib/locationCountry';

// BBS/OCHA Bangladesh administrative boundaries, 2023-05-21 (CC BY-IGO).
// Derived area points from public/bd-2023.geojson. See scripts/build-bd-localities.mjs.
const aliases: Record<string, string> = {
  'সাভার':'savar', 'কেরানীগঞ্জ':'keraniganj', 'কেরানিগঞ্জ':'keraniganj', 'দোহার':'dohar',
  'নবাবগঞ্জ':'nawabganj', 'ধামরাই':'dhamrai', 'ধামারাই':'dhamrai',
  'হাটহাজারী':'hathazari', 'সাতকানিয়া':'satkania', 'সীতাকুণ্ড':'sitakunda', 'সীতাকুন্ড':'sitakunda',
  'বাঁশখালী':'banshkhali', 'আনোয়ারা':'anwara', 'ফটিকছড়ি':'fatikchhari', 'রাউজান':'raozan',
  'লোহাগাড়া':'lohagara', 'সন্দ্বীপ':'sandwip', 'চন্দনাইশ':'chandanaish', 'মীরসরাই':'mirsarai',
  'মিরসরাই':'mirsarai', 'পটিয়া':'patiya', 'কর্ণফুলী':'karnaphuli', 'রাংগুনীয়া':'rangunia',
  'চকবাজার':'chawkbazar', 'বাকলিয়া':'bakalia', 'অগ্রাবাদ':'agrabad', 'আগ্রাবাদ':'agrabad',
  'বহদ্দারহাট':'bahaddarhat', 'ফতেয়াবাদ':'fatehabad', 'হালিশহর':'halishahar',
  'মুরাদপুর':'muradpur', 'পাহাড়তলী':'pahartali', 'নন্দীরহাট':'nandirhat', 'খুলশী':'khulshi',
  'খুলশি':'khulshi', 'দোহাজারী':'dohazari', 'নাজিরহাট':'nazirhat', 'টেরিবাজার':'teri bazar',
  'রাহাত্তারপুল':'rahattarpul', 'অলংকার':'alankar', 'ভাটিয়ারী':'bhatiari', 'পতেংগা':'patenga',
  'অক্সিজেনমোড়':'oxygen', 'সারল':'saral', 'চাম্বল':'chambal', 'ধলই':'dhalai', 'মালঘর':'malghar',
  'পারুয়া':'parua', 'নানুপুর':'nanupur', 'লালানগর':'lalanagar', 'কধুরখীল':'khudurkhil',
  'কর্ণেলহাট':'colonel hat', 'কর্নেলহাট':'colonel hat', 'কুমিরা':'kumira','খাগরিয়া':'khagaria',
  'জামালখান':'jamalkhan', 'মেখল':'mekhal', 'দেওয়ানহাট':'dewan hat', 'কালুরঘাট':'kalurghat',
  'আমান':'aman', 'বাজার':'bazar', anowara:'anwara', mirsharai:'mirsarai', sitakund:'sitakunda',
  chittagong: 'chattogram', ctg: 'chattogram', comilla: 'cumilla',
  'চট্টগ্রাম': 'chattogram', 'চট্রগ্রাম': 'chattogram', 'বাংলাদেশ': 'bangladesh',
  'রাঙ্গুনিয়া': 'rangunia', 'রাংগুনিয়া': 'rangunia', 'বোয়ালখালী': 'boalkhali',
  'বোয়ালখালি': 'boalkhali', 'অক্সিজেন': 'oxygen', 'কোতোয়ালী': 'kotwali', 'কোতোয়ালি': 'kotwali',
  'চান্দগাঁও': 'chandgaon', 'কাটগড়': 'katgor', 'কাটগড়': 'katgor', 'কাঠগড়': 'katgor',
  'পতেঙ্গা': 'patenga', 'উপজেলা': 'upazila', 'জেলা': 'district', 'ঢাকা': 'dhaka', 'কুমিল্লা': 'cumilla',
  katgar: 'katgor', kathgar: 'katgor', kotowali: 'kotwali', ranguniya: 'rangunia',
};
const normalized = new Map(Object.entries(aliases).map(([k,v]) => [normalizeLocationText(k), v]));
// Resolve whole local names before individual words (e.g. মিরপুর ১১).
const digits = (text: string) => text.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
const localNames = new Map(dhakaPlaces.flatMap(place => place.aliases.map(alias =>
  [digits(normalizeLocationText(alias)), normalizeLocationText(place.area)] as const)));
export function bdPlaceName(input: string) {
  const text = digits(normalizeLocationText(input));
  return localNames.get(text) ?? text.split(' ').map(word => normalized.get(word) || word).join(' ')
    .replace(/^chandgaon (?:a e|r a|আবাসিক এলাকা)(?= |$)/u, 'chandgaon residential area')
    .replace(/ (?:district|division|upazila|zilla)$/, '');
}

// Approximate locality points. OSM contributors via Mapcarta (ODbL), node IDs below.
// Katgor reference https://bangladesh.worldplaces.me/view-place/83760949-katgor-patenga-chattogram.html
const urban = [
  { area:'Oxygen', code:'osm-1688177523', lat:22.39361, lng:91.82169 },
  { area:'Kotwali', code:'osm-1329028719', lat:22.33373, lng:91.83706 },
  { area:'Chandgaon Residential Area', code:'osm-1358973791', lat:22.37866, lng:91.84679 },
  { area:'Katgor', code:'katgor-patenga', lat:22.25954, lng:91.7917 },
].map(row => ({ ...row, district:'Chattogram', division:'Chattogram' }));

// Approximate locality centroids and landmarks, never private addresses.
// GeoNames BD (CC BY 4.0, geonames.org), OpenStreetMap contributors via Geofabrik
// and Mapcarta (ODbL, openstreetmap.org/copyright). IDs refer to names or OSM nodes.
// Thana coordinates from Wikipedia (Bakalia Thana, Patenga Thana) and Teri Bazar
// from bangladesh.worldplaces.me/places-in-chittagong/55849088-teri-bazaar.html.
const chattogram = chattogramPlaces.map(place => ({ ...place, district:'Chattogram', division:'Chattogram' }));
// Dhaka neighborhood and landmark reference points © OpenStreetMap contributors,
// via Geofabrik (ODbL, https://www.openstreetmap.org/copyright).
// Preserve stable place IDs for existing registrations.
const legacyDhaka = new Set(['Badda', 'Merul Badda', 'Banasree', 'Gulshan', 'Mohakhali']);
const districtByPlace = new Map([['Tongi', 'Gazipur'], ['Kashimpur', 'Gazipur'], ['Fatullah', 'Narayanganj']]);
const dhaka = dhakaPlaces.map(({ area, parent, code, lat, lng }) => ({
  area, parent, lat, lng, district: districtByPlace.get(area) ?? 'Dhaka', division: 'Dhaka',
  code: legacyDhaka.has(area) ? 'dhaka:' + normalizeLocationText(area).replaceAll(' ', '-') : code,
}));
const cities = new Map(FALLBACK_CITY_DATA.filter(item => item.country === 'Bangladesh').map(item => [item.city,item]));
// Keep parent coordinates consistent across neighborhoods, even outside the eight city defaults.
for (const row of localities) {
  if (!cities.has(row.district) && /Sadar|City Corporation/.test(row.area))
    cities.set(row.district, { city: row.district, country:'Bangladesh', lat:row.lat, lon:row.lng });
}
const areas = [...localities,...urban,...chattogram,...dhaka].map(row => {
  const { area, code, district, division, lat, lng } = row;
  const city = cities.get(district);
  const parent = area === 'Katgor' ? 'Patenga' : 'parent' in row && typeof row.parent === 'string' ? row.parent : null;
  const parents = parent ? [parent, district] : [district];
  const name = bdPlaceName(area);
  return {
    name, place: {
      city: district, country: 'Bangladesh', state: division, district,
      districtKey: ['bd',division,district].map(normalizeLocationText).join('|'),
      csvParents: parents,
      formatted_location: [area,...parents,'Bangladesh'].join(', '),
      provider_place_id: 'fallback-' + normalizeLocationText(district).replaceAll(' ', '-') + '-bangladesh',
      latitude: city?.lat ?? lat, longitude: city?.lon ?? lng, point: { lat, lng },
      registrationArea: { name:area, placeId:'bloodnet:bd:' + code },
    },
  };
});

export function bdAreaMatches(text: string) {
  const input = bdPlaceName(text.split(',')[0]);
  if (input.length < 2) return [];
  return areas.filter(({name}) => name.startsWith(input) || input.startsWith(name + ' ')).map(row => row.place);
}

export function exactBdArea(query: string, requireDistrict = true) {
  const parts = query.split(',').map(bdPlaceName);
  if (parts.at(-1) === 'bangladesh') parts.pop();
  if (!parts.length || parts.some(part => !part)) return;
  const exact = bdAreaMatches(parts[0]).filter(place => {
    const name = bdPlaceName(place.registrationArea.name);
    const district = bdPlaceName(place.city);
    if (parts.length === 1 && parts[0] === name + ' ' + district) return true;
    if (requireDistrict && !parts.slice(1).includes(district)) return false;
    return parts[0] === name && parts.slice(1).every(parent => place.csvParents.some(value => bdPlaceName(value) === parent));
  });
  return exact.length === 1 ? exact[0] : undefined;
}

// Only normalize complete known place queries. Preserve free-form personal names and unrelated searches.
export function canonicalDonorArea(query: string) {
  const place = exactBdArea(query, false);
  if (!place) return query;
  if (bdPlaceName(query) === bdPlaceName(place.registrationArea.name)) return place.registrationArea.name;
  return [place.registrationArea.name, ...place.csvParents].join(', ');
}
