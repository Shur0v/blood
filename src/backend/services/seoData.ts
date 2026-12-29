import { Prisma } from "@prisma/client";
import { cache } from 'react';
import { getPrisma } from "@/src/backend/config/db";
import { BLOOD_GROUPS, type BloodGroup, cityToSlug, organFromSlug, organToSlug } from "@/src/lib/seoRouting";
import { normalizeOrganName } from "@/src/lib/organCatalog";
import { BLOOD_DONOR_SOURCES } from '@/src/lib/bloodDonorSources';
import { getPlaceCoverage, coverageSummary } from './placeCoverage';
import { getDonorLocations } from './donorLocations';
import { getActiveBloodDonorCounts } from './donorCounts';

export interface PublicDonorSeoRow {
  id: string;
  name: string;
  blood_group: string;
  location_city: string;
  location_country: string;
  mobile: string | null;
  verification_status: string | null;
  last_donation_date: Date | null;
  source_type: "REGISTERED" | "MANUAL";
  updated_at: Date;
}

export interface CityBloodCount {
  city: string;
  country: string;
  blood_group: string;
  total: bigint | number;
  updated_at: Date | null;
}

export interface OrganSeoRow {
  id: string;
  name: string;
  organ_type: string;
  blood_group: string | null;
  location_city: string;
  location_country: string;
  mobile: string | null;
  source_type: "REGISTERED" | "MANUAL";
  updated_at: Date;
}

export interface OrganRequestSeoRow {
  id: string;
  name: string;
  contact: string | null;
  organ_type: string;
  location_city: string;
  location_country: string;
  medical_note: string | null;
  status: string;
  created_at: Date;
  updated_at?: Date | null;
}

const normalizedUserOrgan = Prisma.sql`CASE
  WHEN LOWER(TRIM(op.organ_type)) IN ('kidney', 'kidneys') THEN 'Kidney'
  WHEN LOWER(TRIM(op.organ_type)) IN ('liver') THEN 'Liver'
  WHEN LOWER(TRIM(op.organ_type)) IN ('lung', 'lungs') THEN 'Lung'
  WHEN LOWER(TRIM(op.organ_type)) IN ('pancreas') THEN 'Pancreas'
  WHEN LOWER(TRIM(op.organ_type)) IN ('intestine', 'small intestine') THEN 'Intestine'
  WHEN LOWER(TRIM(op.organ_type)) IN ('eye', 'eyes', 'cornea', 'corneas', 'corneas (eyes)') THEN 'Eye'
  WHEN LOWER(TRIM(op.organ_type)) IN ('sperm', 'sparm', 'semen') THEN 'Sperm'
  WHEN LOWER(TRIM(op.organ_type)) IN ('bone marrow', 'bone-marrow', 'marrow') THEN 'Bone Marrow'
  ELSE NULL
END`;

const normalizedManualOrgan = Prisma.sql`CASE
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('kidney', 'kidneys') THEN 'Kidney'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('liver') THEN 'Liver'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('lung', 'lungs') THEN 'Lung'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('pancreas') THEN 'Pancreas'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('intestine', 'small intestine') THEN 'Intestine'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('eye', 'eyes', 'cornea', 'corneas', 'corneas (eyes)') THEN 'Eye'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('sperm', 'sparm', 'semen') THEN 'Sperm'
  WHEN LOWER(TRIM(mo.organ_raw)) IN ('bone marrow', 'bone-marrow', 'marrow') THEN 'Bone Marrow'
  ELSE NULL
END`;

export const getBloodDonorsByGroupAndCity = cache(async (bloodGroup: BloodGroup, citySlug: string) => {
  // Use the exact same slug mapping that produced the sitemap (e.g. Cox's Bazar).
  const cityNames = [...new Set((await getCityBloodSummary(citySlug)).map(row => row.city.toLowerCase()))];
  if (!cityNames.length) return [];
  const prisma = getPrisma();
  return prisma.$queryRaw<PublicDonorSeoRow[]>(Prisma.sql`
    SELECT *
    FROM (
      SELECT
        u.id,
        u.name,
        u.blood_group,
        COALESCE(sc.city, u.location_city) AS location_city,
        COALESCE(sc.country, u.location_country) AS location_country,
        u.mobile,
        u.verification_status,
        u.last_donation_date,
        'REGISTERED'::text AS source_type,
        GREATEST(u.created_at, u.updated_at) AS updated_at
      FROM "User" u
      LEFT JOIN LATERAL (
        SELECT usc.city, usc.country
        FROM "UserServiceCity" usc
        WHERE usc.user_id = u.id AND LOWER(TRIM(usc.city)) IN (${Prisma.join(cityNames)})
        ORDER BY usc.created_at ASC
        LIMIT 1
      ) sc ON TRUE
      WHERE u.is_active_donor = true
        AND u.blood_group = ${bloodGroup}
        AND LOWER(TRIM(COALESCE(sc.city, u.location_city))) IN (${Prisma.join(cityNames)})

      UNION ALL

      SELECT
        mbd.id,
        COALESCE(mbd.name, 'BloodNet Donor') AS name,
        mbd.blood_group,
        mbd.location_city,
        mbd.location_country,
        mbd.mobile,
        mbd.verification_status,
        mbd.last_donation_date,
        'MANUAL'::text AS source_type,
        mbd.created_at AS updated_at
      FROM "ManualBloodDonor" mbd
      WHERE mbd.is_active_donor = true
        AND mbd.blood_group = ${bloodGroup}
        AND LOWER(TRIM(mbd.location_city)) IN (${Prisma.join(cityNames)})
    ) donors
    ORDER BY donors.updated_at DESC
    LIMIT 48;
  `);
});

// Primary and service locations share a listing ID. One person can serve
// several cities but must count only once in a city or a wider total.
const individualLocations = Prisma.sql`
  SELECT 'user:' || id AS listing,location_city AS city,location_country AS country,blood_group,updated_at
  FROM "User" WHERE is_active_donor
  UNION ALL
  SELECT 'user:' || u.id,s.city,s.country,u.blood_group,GREATEST(u.updated_at,s.created_at)
  FROM "UserServiceCity" s JOIN "User" u ON u.id=s.user_id WHERE u.is_active_donor
  UNION ALL
  SELECT 'manual:' || id,location_city,location_country,blood_group,created_at
  FROM "ManualBloodDonor" WHERE is_active_donor
`;

export const getBloodGroupCityCounts = cache(async (): Promise<CityBloodCount[]> =>
  getPrisma().$queryRaw<CityBloodCount[]>(Prisma.sql`
    SELECT MIN(TRIM(city)) AS city,MIN(TRIM(country)) AS country,blood_group,
      COUNT(DISTINCT listing)::bigint AS total,MAX(updated_at) AS updated_at
    FROM (${individualLocations}) entries
    WHERE TRIM(city)<>'' AND TRIM(country)<>''
    GROUP BY LOWER(TRIM(city)),LOWER(TRIM(country)),blood_group
    ORDER BY total DESC,country,city
  `)
);

export const getIndividualListingTotal = cache(async (group?: BloodGroup,country?: string,cities?: string[])=>{
  if (cities && !cities.length) return 0;
  const [row]=await getPrisma().$queryRaw<{n:number}[]>(Prisma.sql`
    SELECT COUNT(DISTINCT listing)::int AS n FROM (${individualLocations}) entries
    WHERE TRIM(city)<>'' AND TRIM(country)<>''
    ${group?Prisma.sql`AND blood_group=${group}`:Prisma.empty}
    ${country?Prisma.sql`AND LOWER(TRIM(country))=LOWER(${country})`:Prisma.empty}
    ${cities?Prisma.sql`AND LOWER(TRIM(city)) IN (${Prisma.join(cities.map(s=>s.toLowerCase()))})`:Prisma.empty}
  `);
  return row.n;
});

export const getCityBloodSummary = async (citySlug: string) => {
  const rows = await getBloodGroupCityCounts();
  return rows.filter((row) => cityToSlug(row.city) === citySlug);
};

export const getBloodGroupSummary = async (bloodGroup: BloodGroup) => {
  const rows = await getBloodGroupCityCounts();
  return rows.filter((row) => row.blood_group === bloodGroup);
};

export const getNetworkStats = async (country?: string, citySlug?: string) => {
  const rows = await getBloodGroupCityCounts();
  const filtered = rows.filter((row) => {
    if (country && row.country.toLowerCase() !== country.toLowerCase()) return false;
    if (citySlug && cityToSlug(row.city) !== citySlug) return false;
    return true;
  });
  const countries = new Set(filtered.map((row) => row.country));
  const cities = new Set(filtered.map((row) => `${row.country}::${row.city}`));
  const bloodGroups = new Set(filtered.map((row) => row.blood_group));
  return {
    totalDonors: await getIndividualListingTotal(undefined,country,citySlug ? [...new Set(filtered.map(r=>r.city))] : undefined),
    countries: countries.size,
    cities: cities.size,
    bloodGroups: Array.from(bloodGroups),
    rows: filtered,
    lastUpdated: filtered.reduce<Date | null>((latest, row) => {
      if (!row.updated_at) return latest;
      return !latest || row.updated_at > latest ? row.updated_at : latest;
    }, null),
  };
};

export const getOrganDonors = async (organSlug?: string, citySlug?: string) => {
  const organ = organSlug ? organFromSlug(organSlug) : null;
  const organFilter = organ ? Prisma.sql`AND organ_rows.organ_type = ${organ}` : Prisma.empty;
  const cityFilter = citySlug ? Prisma.sql`AND LOWER(REPLACE(organ_rows.location_city, ' ', '-')) = ${citySlug}` : Prisma.empty;
  const prisma = getPrisma();
  return prisma.$queryRaw<OrganSeoRow[]>(Prisma.sql`
    SELECT *
    FROM (
      SELECT u.id, u.name, ${normalizedUserOrgan} AS organ_type, u.blood_group, COALESCE(sc.city, u.location_city) AS location_city, COALESCE(sc.country, u.location_country) AS location_country, u.mobile, 'REGISTERED'::text AS source_type, GREATEST(op.created_at, op.updated_at) AS updated_at
      FROM "OrganPledge" op
      JOIN "User" u ON u.id = op.user_id
      LEFT JOIN LATERAL (
        SELECT usc.city, usc.country FROM "UserServiceCity" usc WHERE usc.user_id = u.id ORDER BY usc.created_at ASC LIMIT 1
      ) sc ON TRUE
      WHERE op.is_active = true AND u.is_active_donor = true AND ${normalizedUserOrgan} IS NOT NULL
      UNION ALL
      SELECT mod.id, COALESCE(mod.name, 'BloodNet Organ Donor') AS name, ${normalizedManualOrgan} AS organ_type, mod.blood_group, mod.location_city, mod.location_country, mod.mobile, 'MANUAL'::text AS source_type, mod.created_at AS updated_at
      FROM "ManualOrganDonor" mod
      CROSS JOIN LATERAL (SELECT value AS organ_raw FROM regexp_split_to_table(mod.organ_type, ',') AS value) mo
      WHERE TRIM(mo.organ_raw) <> '' AND ${normalizedManualOrgan} IS NOT NULL
    ) organ_rows
    WHERE 1=1
      ${organFilter}
      ${cityFilter}
    ORDER BY organ_rows.updated_at DESC
    LIMIT 48;
  `);
};

export const getVerifiedOrganRequests = async (organSlug?: string, citySlug?: string) => {
  const organ = organSlug ? organFromSlug(organSlug) : null;
  const prisma = getPrisma();
  return prisma.organRequest.findMany({
    where: {
      status: "VERIFIED",
      ...(organ ? { organ_type: { equals: organ, mode: "insensitive" as const } } : {}),
    },
    orderBy: { created_at: "desc" },
    take: 48,
  }).then((rows) =>
    rows.filter((row) => (!citySlug ? true : cityToSlug(row.location_city) === citySlug)) as OrganRequestSeoRow[],
  );
};

export const getVerifiedOrganRequestBySlug = async (slug: string) => {
  const prefix=slug.match(/-([0-9a-f]{8})$/i)?.[1];if(!prefix)return null;
  const rows=await getPrisma().organRequest.findMany({where:{status:'VERIFIED',id:{startsWith:prefix}},take:10});
  return rows.find(row=>buildOrganRequestSlug(row)===slug) as OrganRequestSeoRow||null;
};

export const buildOrganRequestSlug = (row: Pick<OrganRequestSeoRow, "id" | "organ_type" | "location_city" | "created_at">) => {
  const organSlug = organToSlug(row.organ_type) || cityToSlug(row.organ_type);
  const citySlug = cityToSlug(row.location_city);
  const year = row.created_at.getUTCFullYear();
  return `${organSlug}-request-${citySlug}-${year}-${row.id.slice(0, 8)}`;
};

export const getOrganTypesWithData = async () => {
  const [locations, requests] = await Promise.all([getDonorLocations(), getVerifiedOrganRequests()]);
  const slugs = new Set<string>();
  locations.forEach(row => row.organs.forEach(organ => { const slug=organToSlug(organ); if(slug) slugs.add(slug); }));
  requests.forEach((row) => {
    const slug = organToSlug(row.organ_type);
    if (slug) slugs.add(slug);
  });
  return Array.from(slugs);
};

export const getRelatedBloodGroups = (current: BloodGroup) => BLOOD_GROUPS.filter((group) => group !== current);

// All public surfaces use the same listing sources and geographic definitions.
// Share one snapshot across the layout and regional page in this render only.
export const getPublicBotStats = cache(async () => {
  const prisma = getPrisma();
  const [counts, locations, manualOrganDonors, activePledges, verifiedOrganRequests, registeredDonors, coverage] = await Promise.all([
    getActiveBloodDonorCounts(), getDonorLocations(), prisma.manualOrganDonor.count(),
    prisma.organPledge.count({where:{is_active:true,User:{is_active_donor:true}}}),
    prisma.organRequest.count({where:{status:'VERIFIED'}}), prisma.user.count(), getPlaceCoverage(),
  ]);
  return {
    schemaVersion:7, coverage:coverageSummary(coverage), registeredDonors, activeRegisteredDonors:counts.registered,
    individualBloodListings:counts.registered+counts.manual, communityListings:counts.community,
    activeBloodDonors:counts.registered+counts.manual, totalListingCount:counts.total,
    organDonorEntries:manualOrganDonors+activePledges, verifiedOrganRequests,
    activeCountries:new Set(locations.map(row=>row.country.toLowerCase())).size, activeCities:locations.length,
    sourceDefinitions:BLOOD_DONOR_SOURCES,
    countDefinitions:{
      registeredDonors:'BloodNet user profiles, including staff-enrolled campaign donors. This count does not measure phone verification.',
      activeRegisteredDonors:'Registered donors whose availability is switched on.',
      individualBloodListings:'Individual blood donor listings marked active, including registered donors and imported individual records. Account holders can turn off availability to remove their account from this count.',
      communityListings:'Active community or organisation listings.',
      totalListingCount:'Active individual blood donor and community listings, counted once per source record.',
    },
    publicCountingPolicy:'BloodNet counts each active blood-directory listing once across its service cities. Individual and community listings have separate counts. Turning off availability removes an account from the active individual count when the data is refreshed. Active status is a directory setting. Confirm current availability with the donor and donation eligibility with the collecting service. Geographic coverage includes participating blood and organ entries.',
    lastUpdated:locations.length?new Date(Math.max(...locations.map(row=>row.updatedAt.getTime()))).toISOString():null,
    generatedAt:new Date().toISOString(),
  };
});
