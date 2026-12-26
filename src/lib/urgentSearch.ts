import { bloodGroupFromSlug, bloodGroupToSlug, type BloodGroup } from './seoRouting';

export type SearchPlace = {
  name: string;
  context: string;
  path: string;
  groups: string[];
  aliases: string[];
  nested: boolean;
};

export function locationText(text: string) {
  // Strip Latin accents, retain Bangla vowel signs, and accept both sets of digits.
  return text.normalize('NFKD').toLowerCase().replace(/([a-z])\p{M}+/gu, '$1')
    .replace(/[০-৯]/g, n => String(n.charCodeAt(0) - 0x09e6))
    .replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

export function searchIndex(places: SearchPlace[]) {
  return places.map(place => {
    const names = [place.name, ...place.aliases].map(locationText);
    return { place, names, text: [...names, locationText(place.context)].join(' ') };
  });
}

export function searchPlaces(index: ReturnType<typeof searchIndex>, query: string, group: BloodGroup | '') {
  const q = locationText(query);
  if (!q) return [];
  const words = q.split(' ');
  return index.filter(({ place, text }) =>
    (!group || place.groups.includes(group)) && words.every(w => text.includes(w))
  ).map(({ place, names }) => ({
    place, score: names.includes(q) ? 0 : names.some(n => n.startsWith(q)) ? 1 : 2,
  })).sort((a,b) => a.score-b.score || Number(a.place.nested)-Number(b.place.nested))
    .map(({ place }) => place);
}

// Fragments filter a single area page without generating a new indexable URL.
export function resultPath(place: SearchPlace, group: BloodGroup | '') {
  if (!group) return place.path;
  const slug = bloodGroupToSlug(group);
  if (!slug || !place.groups.includes(group)) return null;
  return place.path + (place.nested ? '#group=' : '/') + slug;
}

export function areaFilter(hash: string) {
  return /^#group=(?:a|b|ab|o)-(?:positive|negative)$/.test(hash) ? bloodGroupFromSlug(hash.slice(7)) : null;
}
