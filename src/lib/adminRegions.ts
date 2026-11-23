import { normalizeCountryToken } from './geoCountry';

export const ADMIN_REGIONS = {
  global: { label: 'Global', country: '', aliases: [] },
  bangladesh: { label: 'Bangladesh', country: 'Bangladesh', aliases: ['Bangladesh', 'BD'] },
  india: { label: 'India', country: 'India', aliases: ['India', 'IN'] },
  pakistan: { label: 'Pakistan', country: 'Pakistan', aliases: ['Pakistan', 'PK'] },
  nepal: { label: 'Nepal', country: 'Nepal', aliases: ['Nepal', 'NP'] },
  us: { label: 'USA', country: 'United States', aliases: ['United States', 'United States of America', 'USA', 'US', 'U.S.', 'U.S.A.', 'U.S', 'U.S.A', 'America'] },
} as const;

export type AdminRegion = keyof typeof ADMIN_REGIONS;
export type CountryScope = Exclude<AdminRegion, 'global'>;

export function parseAdminRegion(value: string | null): AdminRegion | null {
  if (value === null) return 'global';
  return Object.hasOwn(ADMIN_REGIONS, value) ? value as AdminRegion : null;
}

export function regionForCountry(country?: string): AdminRegion | null {
  if (!country) return 'global';
  const canonical = normalizeCountryToken(country);
  return (Object.keys(ADMIN_REGIONS) as AdminRegion[]).find(key =>
    key !== 'global' && (normalizeCountryToken(ADMIN_REGIONS[key].country) === canonical ||
      (ADMIN_REGIONS[key].aliases as readonly string[]).some(alias => alias.toLowerCase() === country.trim().toLowerCase()))) ?? null;
}

export function regionCountryFilter(region: CountryScope) {
  return { in: [...ADMIN_REGIONS[region].aliases], mode: 'insensitive' as const };
}
