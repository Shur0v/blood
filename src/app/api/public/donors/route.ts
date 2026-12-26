import { exactAreaCards } from '@/src/backend/services/placeCoverage';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { getPrisma } from '@/src/backend/config/db';
import { canonicalDonorArea } from '@/src/backend/data/bdLocationNames';
import { getActiveBloodDonorCounts } from '@/src/backend/services/donorCounts';
import {compareDonors,donorSearchRank,selectServiceCity} from '@/src/lib/donorOrdering';
import {mixDonorFeed} from '@/src/lib/donorFeedMix';
import {getDiscoveryOrigin} from '@/src/backend/services/donorCoverage';
import { NEARBY_COUNTRY_MAP, normalizeCountryToken } from '@/src/lib/geoCountry';

export const dynamic = 'force-dynamic';
const freshDonorHeaders = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(18).default(16),
  cursor: z.string().optional(),
  bloodGroup: z.string().min(1).max(10).optional(),
  search: z.string().min(1).max(120).optional(),
  viewerCity: z.string().min(1).max(120).optional(),
  viewerCountry: z.string().min(1).max(120).optional(),
  country: z.string().min(1).max(120).optional(),
  viewerLat: z.coerce.number().min(-90).max(90).optional(),
  viewerLng: z.coerce.number().min(-180).max(180).optional(),
  sort: z.enum(['NEWEST', 'NEARBY']).default('NEWEST'),
  expand: z.enum(['nearby']).optional(),
  preferSearch: z.enum(['true']).optional(),
  mix: z.enum(['groups']).optional(),
  mixSeed: z.string().regex(/^[a-z0-9-]{1,48}$/).optional(),
});

interface PublicDonorRow {
  internal_lat: number; internal_lng: number;
  internal_area: string | null;
  internal_formatted?: string | null;
  id: string;
  name: string;
  blood_group: string | null;
  location_city: string;
  location_country: string;
  mobile: string;
  verification_status: string | null;
  hemoglobin: string | null;
  contact_notice?: string | null;
  last_donation_date: Date | null;
  source_type: 'REGISTERED' | 'MANUAL' | 'COMMUNITY';
  created_at: Date;
  sort_at: Date;
  is_community: boolean;
  community_rank: number;
  feed_search_rank: number;
}

interface CountRow {
  total: bigint | number | string;
}

type RankedDonorKey = Pick<PublicDonorRow, 'id' | 'source_type' | 'blood_group' | 'location_city' | 'location_country' | 'is_community' | 'feed_search_rank'>;
const donorKey = (donor: Pick<PublicDonorRow, 'id' | 'source_type'>) => `${donor.source_type}:${donor.id}`;

function getImportedAreaName(health: Prisma.JsonValue) {
  if (!health || typeof health !== 'object' || Array.isArray(health)) return null;
  const area = health.importArea;
  return area && typeof area === 'object' && !Array.isArray(area) && typeof area.name === 'string' ? area.name : null;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const parsed = QuerySchema.safeParse({
      limit: url.searchParams.get('limit') || '16',
      cursor: url.searchParams.get('cursor') || undefined,
      bloodGroup: url.searchParams.get('bloodGroup') || undefined,
      search: url.searchParams.get('search') || undefined,
      viewerCity: url.searchParams.get('viewerCity') || undefined,
      viewerCountry: url.searchParams.get('viewerCountry') || (url.searchParams.get('expand')==='nearby'?url.searchParams.get('country'):undefined) || undefined,
      country: url.searchParams.get('country') || undefined,
      viewerLat: url.searchParams.get('viewerLat') ?? undefined,
      viewerLng: url.searchParams.get('viewerLng') ?? undefined,
      sort: url.searchParams.get('sort') || 'NEWEST',
      expand: url.searchParams.get('expand') || undefined,
      preferSearch: url.searchParams.get('preferSearch') || undefined,
      mix: url.searchParams.get('mix') || undefined,
      mixSeed: url.searchParams.get('mixSeed') || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json({ success: false, message: 'Invalid query params.' }, { status: 400 });
    }

    const { limit, cursor, bloodGroup, search, viewerCity, viewerCountry, country:selectedCountry, sort:selectedSort, viewerLat:requestedLat, viewerLng:requestedLng, expand } = parsed.data;
    const country=expand?undefined:selectedCountry,sort=expand?'NEARBY':selectedSort;
    const preferSearch=Boolean(expand&&parsed.data.preferSearch);
    const origin=expand&&requestedLat===undefined?await getDiscoveryOrigin(selectedCountry,viewerCity):null;
    const viewerLat=requestedLat??origin?.lat,viewerLng=requestedLng??origin?.lng;
    const offset = cursor ? Number.parseInt(cursor, 10) : 0;
    const safeOffset = Number.isNaN(offset) || offset < 0 ? 0 : offset;
    // Area pages must not silently broaden to a city, a namesake or a nearby country.
    if (url.searchParams.has('area')) {
      const area = url.searchParams.get('area')?.trim();
      if (!area || area.length > 120 || !country || !viewerCity || search || expand)
        return NextResponse.json({success:false}, {status:400,headers:freshDonorHeaders});
      return NextResponse.json(await exactAreaCards(country,viewerCity,area,limit,safeOffset,bloodGroup),{headers:freshDonorHeaders});
    }
    const normalizedSearch = search && (!selectedCountry || selectedCountry.toLowerCase() === 'bangladesh')
      ? canonicalDonorArea(search.trim()) : search?.trim();
    const normalizedSearchLower = normalizedSearch?.toLowerCase() || '';
    const communityKeyword = 'community';
    const isCommunitySearchOnly = normalizedSearchLower === communityKeyword;
    const hasCommunityKeyword = normalizedSearchLower.includes(communityKeyword);
    const mix = Boolean(parsed.data.mix && expand && !bloodGroup && !hasCommunityKeyword);
    const seed = parsed.data.mixSeed ?? 'directory';
    const communityCountryHint = hasCommunityKeyword
      ? normalizedSearchLower.replace(communityKeyword, '').trim()
      : '';
    const searchLike = normalizedSearch ? `%${normalizedSearch}%` : null;
    const normalizedViewerCity = viewerCity?.trim();
    const normalizedViewerCountry = viewerCountry?.trim();
    const canonicalViewerCountry = normalizeCountryToken(normalizedViewerCountry);
    const nearbyCountries = canonicalViewerCountry ? (NEARBY_COUNTRY_MAP[canonicalViewerCountry] || []) : [];
    const normalizedCountry = country?.trim();
    const localFreshness=expand?Prisma.sql`LOWER(TRIM(donors.location_country))=LOWER(TRIM(${selectedCountry||''})) AND (${!viewerCity} OR LOWER(TRIM(donors.location_city))=LOWER(TRIM(${viewerCity||''})))`:Prisma.sql`FALSE`;
    const userFilterByCountry = normalizedCountry
      ? Prisma.sql`AND (
          LOWER(u.location_country) = LOWER(${normalizedCountry})
          OR EXISTS (
            SELECT 1 FROM "UserServiceCity" usc
            WHERE usc.user_id = u.id
              AND LOWER(usc.country) = LOWER(${normalizedCountry})
          )
        )`
      : Prisma.empty;
    const manualFilterByCountry = normalizedCountry
      ? Prisma.sql`AND LOWER(mbd.location_country) = LOWER(${normalizedCountry})`
      : Prisma.empty;
    const communityFilterByCountry = normalizedCountry
      ? Prisma.sql`AND LOWER(cd.location_country) = LOWER(${normalizedCountry})`
      : Prisma.empty;

    const prisma = getPrisma();

    const userFilterByBlood = bloodGroup ? Prisma.sql`AND u.blood_group = ${bloodGroup}` : Prisma.empty;
    const manualFilterByBlood = bloodGroup ? Prisma.sql`AND mbd.blood_group = ${bloodGroup}` : Prisma.empty;
    const userFilterBySearch = searchLike&&!preferSearch
      ? Prisma.sql`
          AND (
            u.name ILIKE ${searchLike}
            OR u.location_city ILIKE ${searchLike}
            OR u.location_country ILIKE ${searchLike}
            OR u.registration_area ILIKE ${searchLike}
            OR u.location_formatted ILIKE ${searchLike}
            OR u.mobile ILIKE ${searchLike}
            OR EXISTS (
              SELECT 1
              FROM "UserServiceCity" usc
              WHERE usc.user_id = u.id
                AND (usc.city ILIKE ${searchLike} OR usc.country ILIKE ${searchLike}
                  OR usc.neighborhood_name ILIKE ${searchLike} OR usc.formatted_location ILIKE ${searchLike})
            )
          )
        `
      : Prisma.empty;
    const manualFilterBySearch = searchLike&&!preferSearch
      ? Prisma.sql`
          AND (
            COALESCE(mbd.name, 'BloodNet Donor') ILIKE ${searchLike}
            OR mbd.location_city ILIKE ${searchLike}
            OR mbd.location_country ILIKE ${searchLike}
            OR (mbd.health_data #>> '{importArea,name}') ILIKE ${searchLike}
            OR mbd.mobile ILIKE ${searchLike}
          )
        `
      : Prisma.empty;
    const communitySearchLike = communityCountryHint ? `%${communityCountryHint}%` : searchLike;
    const communityFilterBySearch = isCommunitySearchOnly||preferSearch
      ? Prisma.empty
      : communitySearchLike
      ? Prisma.sql`
          AND (
            cd.organization_name ILIKE ${communitySearchLike}
            OR COALESCE(cd.contact_person, '') ILIKE ${communitySearchLike}
            OR cd.location_city ILIKE ${communitySearchLike}
            OR cd.location_country ILIKE ${communitySearchLike}
            OR cd.mobile ILIKE ${communitySearchLike}
          )
        `
      : Prisma.empty;
    const serviceCitySearchRank = searchLike
      ? Prisma.sql`CASE WHEN usc.city ILIKE ${searchLike} OR usc.country ILIKE ${searchLike} OR usc.neighborhood_name ILIKE ${searchLike} THEN 0 ELSE 1 END`
      : Prisma.sql`1::integer`;
    const serviceCityViewerCityRank = normalizedViewerCity
      ? Prisma.sql`CASE WHEN LOWER(usc.city) = LOWER(${normalizedViewerCity}) THEN 0 ELSE 1 END`
      : Prisma.sql`1::integer`;
    const serviceCityViewerCountryRank = normalizedViewerCountry
      ? Prisma.sql`CASE WHEN LOWER(usc.country) = LOWER(${normalizedViewerCountry}) THEN 0 ELSE 1 END`
      : Prisma.sql`1::integer`;
    const donorViewerCityRank = normalizedViewerCity
      ? Prisma.sql`CASE WHEN LOWER(donors.location_city) = LOWER(${normalizedViewerCity}) THEN 0 ELSE 1 END`
      : Prisma.sql`1::integer`;
    const donorViewerCountryRank = normalizedViewerCountry
      ? Prisma.sql`CASE
          WHEN LOWER(donors.location_country) = LOWER(${normalizedViewerCountry}) THEN 0
          WHEN LOWER(donors.location_country) = LOWER(${canonicalViewerCountry}) THEN 0
          ${nearbyCountries.length > 0
            ? Prisma.sql`WHEN LOWER(donors.location_country) IN (${Prisma.join(nearbyCountries)}) THEN 1`
            : Prisma.empty}
          ELSE 2
        END`
      : Prisma.sql`2`;

    const searchRank = preferSearch && searchLike ? Prisma.sql`
      CASE WHEN LOWER(TRIM(donors.location_city))=LOWER(TRIM(${search||''}))
        OR LOWER(TRIM(donors.location_country))=LOWER(TRIM(${search||''}))
        OR LOWER(TRIM(donors.internal_area))=LOWER(TRIM(${normalizedSearch?.split(',')[0]||''})) THEN -1
        WHEN donors.name ILIKE ${searchLike} OR donors.location_city ILIKE ${searchLike}
          OR donors.location_country ILIKE ${searchLike} OR donors.internal_area ILIKE ${searchLike}
          OR donors.internal_formatted ILIKE ${searchLike}
          OR donors.mobile ILIKE ${searchLike} THEN 0 ELSE 1 END
    ` : Prisma.sql`0::integer`;

    const selectedIds = (page: readonly RankedDonorKey[] | undefined, source: PublicDonorRow['source_type'], column: Prisma.Sql) => {
      if (!page) return Prisma.empty;
      const ids = page.filter((row) => row.source_type === source).map((row) => row.id);
      return ids.length ? Prisma.sql`AND ${column} IN (${Prisma.join(ids)})` : Prisma.sql`AND FALSE`;
    };
    const rankedDonors = (page?: readonly RankedDonorKey[]) => Prisma.sql`
      FROM (
        SELECT
          u.id,
          u.name,
          u.blood_group,
          COALESCE(sc.city, u.location_city) AS location_city,
          COALESCE(sc.country, u.location_country) AS location_country,
          COALESCE(sc.lat,u.location_lat) AS internal_lat, COALESCE(sc.lng,u.location_lng) AS internal_lng,
          CASE WHEN sc.id IS NULL THEN u.registration_area ELSE sc.neighborhood_name END AS internal_area,
          COALESCE(sc.formatted_location,u.location_formatted) AS internal_formatted,
          u.mobile,
          u.verification_status,
          CASE
            WHEN u.health_data IS NULL THEN NULL
            ELSE u.health_data ->> 'hemoglobin'
          END AS hemoglobin,
          CASE WHEN u.health_data ->> 'campaign_registered' = 'true'
            AND u.health_data ->> 'campaign_contact_notice' IN ('waiting', 'limited')
            THEN u.health_data ->> 'campaign_contact_notice' END AS contact_notice,
          u.last_donation_date,
          'REGISTERED'::text AS source_type,
          u.created_at,
          u.created_at AS sort_at,
          FALSE AS is_community,
          1 AS community_rank
        FROM "User" u
        LEFT JOIN LATERAL (
          SELECT usc.city, usc.country, usc.formatted_location, usc.lat, usc.lng, usc.id, usc.neighborhood_name
          FROM (SELECT city,country,lat,lng,created_at,id,neighborhood_name,formatted_location FROM "UserServiceCity" WHERE user_id=u.id
            UNION ALL SELECT u.location_city,u.location_country,u.location_lat,u.location_lng,u.created_at,u.id,u.registration_area,u.location_formatted WHERE ${Boolean(expand)} AND NOT EXISTS (SELECT 1 FROM "UserServiceCity" current_city
              WHERE current_city.user_id=u.id AND current_city.provider_place_id=u.place_id
                AND current_city.neighborhood_place_id=u.registration_area_place_id)) usc
          WHERE TRUE
            ${normalizedCountry ? Prisma.sql`AND LOWER(usc.country) = LOWER(${normalizedCountry})` : Prisma.empty}
          ORDER BY
            ${serviceCitySearchRank} ASC,
            ${serviceCityViewerCityRank} ASC,
            ${serviceCityViewerCountryRank} ASC,
            usc.created_at ASC, usc.id ASC
          LIMIT 1
        ) sc ON TRUE
        WHERE u.is_active_donor = true
        ${selectedIds(page, 'REGISTERED', Prisma.sql`u.id`)}
        ${userFilterByCountry}
        ${userFilterByBlood}
        ${userFilterBySearch}

        UNION ALL

        SELECT
          mbd.id,
          COALESCE(mbd.name, 'BloodNet Donor') AS name,
          mbd.blood_group,
          mbd.location_city,
          mbd.location_country,
          mbd.location_lat AS internal_lat, mbd.location_lng AS internal_lng,
          mbd.health_data #>> '{importArea,name}' AS internal_area,
          NULL::text AS internal_formatted,
          mbd.mobile,
          mbd.verification_status,
          CASE
            WHEN mbd.health_data IS NULL THEN NULL
            ELSE mbd.health_data ->> 'hemoglobin'
          END AS hemoglobin,
          NULL::text AS contact_notice,
          mbd.last_donation_date,
          'MANUAL'::text AS source_type,
          mbd.created_at,
          mbd.created_at AS sort_at,
          FALSE AS is_community,
          1 AS community_rank
        FROM "ManualBloodDonor" mbd
        WHERE mbd.is_active_donor = true
        ${selectedIds(page, 'MANUAL', Prisma.sql`mbd.id`)}
        ${manualFilterByCountry}
        ${manualFilterByBlood}
        ${manualFilterBySearch}

        UNION ALL

        SELECT
          cd.id,
          cd.organization_name AS name,
          NULL::text AS blood_group,
          cd.location_city,
          cd.location_country,
          cd.location_lat AS internal_lat, cd.location_lng AS internal_lng,
          NULL::text AS internal_area,
          NULL::text AS internal_formatted,
          cd.mobile,
          cd.verification_status,
          NULL::text AS hemoglobin,
          NULL::text AS contact_notice,
          NULL::timestamp AS last_donation_date,
          'COMMUNITY'::text AS source_type,
          cd.created_at,
          cd.created_at AS sort_at,
          TRUE AS is_community,
          CASE
            WHEN dc.total_donors = 0 THEN 0
            WHEN dc.total_donors > 50 THEN 2
            ELSE 1
          END AS community_rank
        FROM "CommunityDonor" cd
        LEFT JOIN (
          SELECT location_country, COUNT(*)::int AS total_donors
          FROM (
            SELECT u.location_country
            FROM "User" u
            WHERE u.is_active_donor = true
            UNION ALL
            SELECT mbd.location_country
            FROM "ManualBloodDonor" mbd
            WHERE mbd.is_active_donor = true
          ) all_donors
          GROUP BY location_country
        ) dc ON LOWER(dc.location_country) = LOWER(cd.location_country)
        WHERE cd.is_active = true
         ${selectedIds(page, 'COMMUNITY', Prisma.sql`cd.id`)}
         ${bloodGroup ? Prisma.sql`AND FALSE` : Prisma.empty}
        
        ${communityFilterByCountry}
        ${communityFilterBySearch}
      ) AS donors
      ORDER BY
        feed_search_rank ASC,
        ${expand?Prisma.sql`CASE WHEN LOWER(TRIM(donors.location_country))=LOWER(TRIM(${selectedCountry||''})) THEN CASE WHEN LOWER(TRIM(donors.location_city))=LOWER(TRIM(${viewerCity||''})) THEN 0 ELSE 1 END ELSE 2 END`:Prisma.sql`0::integer`} ASC,
        CASE WHEN ${localFreshness} THEN CASE WHEN ${hasCommunityKeyword} AND donors.is_community THEN -1 WHEN donors.source_type='REGISTERED' THEN 0 WHEN donors.source_type='MANUAL' THEN 1 ELSE 2 END ELSE 0 END ASC,
        CASE WHEN ${localFreshness} THEN donors.created_at ELSE NULL END DESC,
        ${sort === 'NEARBY' && viewerLat !== undefined && viewerLng !== undefined ? Prisma.sql`acos(LEAST(1.0, GREATEST(-1.0, sin(radians(${viewerLat}::float8))*sin(radians(donors.internal_lat)) + cos(radians(${viewerLat}::float8))*cos(radians(donors.internal_lat))*cos(radians(donors.internal_lng-${viewerLng}::float8)))))` : Prisma.sql`NULL::float8`} ASC NULLS LAST,
        ${hasCommunityKeyword ? Prisma.sql`CASE WHEN donors.is_community THEN 0 ELSE 1 END` : Prisma.sql`1::integer`} ASC,
        CASE WHEN ${sort === 'NEWEST'} THEN
          CASE WHEN ${hasCommunityKeyword} AND donors.is_community THEN -1
            WHEN donors.source_type = 'REGISTERED' THEN 0
            WHEN donors.source_type = 'MANUAL' THEN 1 ELSE 2 END
          ELSE 0 END ASC,
        CASE WHEN ${sort === 'NEWEST'} THEN donors.created_at ELSE NULL END DESC,
        CASE WHEN ${sort === 'NEWEST'} THEN donors.id ELSE NULL END DESC,
        ${donorViewerCityRank} ASC,
        ${donorViewerCountryRank} ASC,
        donors.location_country ASC,
        donors.sort_at DESC,
        donors.id DESC
    `;

    const { data, hasMore } = mix
      ? await prisma.$transaction(async (db) => {
        // Rank only the fields needed for mixing. Fetch complete cards for this
        // page from the same snapshot, keeping contact fields out of the scan.
        const ranked = await db.$queryRaw<RankedDonorKey[]>(Prisma.sql`
          SELECT donors.id, donors.source_type, donors.blood_group, donors.location_city,
            donors.location_country, donors.is_community, ${searchRank} AS feed_search_rank
          ${rankedDonors()}
        `);
        const page = mixDonorFeed(ranked, (row) => row.feed_search_rank, seed).slice(safeOffset, safeOffset + limit);
        const rows = page.length ? await db.$queryRaw<PublicDonorRow[]>(Prisma.sql`
          SELECT donors.*, ${searchRank} AS feed_search_rank
          ${rankedDonors(page)}
        `) : [];
        const byKey = new Map(rows.map((row) => [donorKey(row), row]));
        const ordered = page.map((row) => byKey.get(donorKey(row)));
        if (ordered.some((row) => !row)) throw new Error('Donor page could not be read from its ranked snapshot.');
        return { data: ordered, hasMore: ranked.length > safeOffset + limit };
      }, { isolationLevel: 'RepeatableRead', timeout: 10000 })
      : await prisma.$queryRaw<PublicDonorRow[]>(Prisma.sql`
        SELECT donors.*, ${searchRank} AS feed_search_rank
        ${rankedDonors()}
        LIMIT ${limit + 1} OFFSET ${safeOffset}
      `).then((rows) => ({ data: rows.slice(0, limit), hasMore: rows.length > limit }));
    const publicData = data.map(({internal_lat,internal_lng,internal_area,internal_formatted,feed_search_rank,...row})=>row);

    const totalRows = await prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT (
        (SELECT COUNT(*)
         FROM "User" u
         WHERE u.is_active_donor = true
         ${userFilterByCountry}
         ${userFilterByBlood}
         ${userFilterBySearch}
        )
        +
        (SELECT COUNT(*)
         FROM "ManualBloodDonor" mbd
         WHERE mbd.is_active_donor = true
         ${manualFilterByCountry}
         ${manualFilterByBlood}
         ${manualFilterBySearch}
        )
        +
        (SELECT COUNT(*)
         FROM "CommunityDonor" cd
         WHERE cd.is_active = true
         ${bloodGroup ? Prisma.sql`AND FALSE` : Prisma.empty}
         
         ${communityFilterByCountry}
         ${communityFilterBySearch}
        )
      ) AS total
    `);

    const totalValue = totalRows[0]?.total ?? 0;
    const total = typeof totalValue === 'bigint' ? Number(totalValue) : Number(totalValue);

    const globalCounts = await getActiveBloodDonorCounts();

    return NextResponse.json({
      success: true,
      data: publicData,
      pagination: {
        limit,
        nextCursor: hasMore ? String(safeOffset + limit) : null,
        total,
      },
      meta: {
        globalTotal: globalCounts.total,
        globalActiveDonors: globalCounts.registered + globalCounts.manual,
        ...(expand?{expanded:true,priorityCountry:selectedCountry||'',priorityCity:viewerCity||''}:{}),
      },
    }, { headers: freshDonorHeaders });
  } catch (error) {
    if (new URL(req.url).searchParams.has('area'))
      return NextResponse.json({success:false}, {status:503,headers:freshDonorHeaders});
    try {
      const url = new URL(req.url);
      const parsed = QuerySchema.safeParse({
        limit: url.searchParams.get('limit') || '16',
        cursor: url.searchParams.get('cursor') || undefined,
        bloodGroup: url.searchParams.get('bloodGroup') || undefined,
        search: url.searchParams.get('search') || undefined,
        viewerCity: url.searchParams.get('viewerCity') || undefined,
        viewerCountry: url.searchParams.get('viewerCountry') || (url.searchParams.get('expand')==='nearby'?url.searchParams.get('country'):undefined) || undefined,
        country: url.searchParams.get('country') || undefined,
      viewerLat: url.searchParams.get('viewerLat') ?? undefined,
      viewerLng: url.searchParams.get('viewerLng') ?? undefined,
        sort: url.searchParams.get('sort') || 'NEWEST',
        expand: url.searchParams.get('expand') || undefined,
        preferSearch: url.searchParams.get('preferSearch') || undefined,
        mix: url.searchParams.get('mix') || undefined,
        mixSeed: url.searchParams.get('mixSeed') || undefined,
      });

      if (!parsed.success) {
        return NextResponse.json({ success: false, message: 'Invalid query params.' }, { status: 400 });
      }

      const { limit, cursor, bloodGroup, search, viewerCity, viewerCountry, country:selectedCountry, sort:selectedSort, viewerLat:requestedLat, viewerLng:requestedLng,expand } = parsed.data;
      const country=expand?undefined:selectedCountry,sort=expand?'NEARBY':selectedSort;
      const preferSearch=Boolean(expand&&parsed.data.preferSearch);
      const origin=expand&&requestedLat===undefined?await getDiscoveryOrigin(selectedCountry,viewerCity):null;
      const viewerLat=requestedLat??origin?.lat,viewerLng=requestedLng??origin?.lng;
      const offset = cursor ? Number.parseInt(cursor, 10) : 0;
      const safeOffset = Number.isNaN(offset) || offset < 0 ? 0 : offset;
      const q = search && (!selectedCountry || selectedCountry.toLowerCase() === 'bangladesh') ? canonicalDonorArea(search.trim()) : search?.trim();
      const qLower = q?.toLowerCase() || '';
      const isCommunitySearchOnly = qLower === 'community';
      const hasCommunityKeyword = qLower.includes('community');
      const mix = Boolean(parsed.data.mix && expand && !bloodGroup && !hasCommunityKeyword);
      const seed = parsed.data.mixSeed ?? 'directory';
      const communityCountryHint = hasCommunityKeyword ? qLower.replace('community', '').trim() : '';
      const normalizedViewerCity = viewerCity?.trim().toLowerCase();
      const normalizedViewerCountry = viewerCountry?.trim().toLowerCase();
      const canonicalViewerCountry = normalizeCountryToken(normalizedViewerCountry);
      const nearbyCountries = canonicalViewerCountry ? (NEARBY_COUNTRY_MAP[canonicalViewerCountry] || []) : [];
      const normalizedCountry = country?.trim();

      const prisma = getPrisma();
      const userWhere = {
        is_active_donor: true,
        ...(normalizedCountry
          ? {
              AND: [{ OR: [
                { location_country: { equals: normalizedCountry, mode: 'insensitive' as const } },
                { ServiceCities: { some: { country: { equals: normalizedCountry, mode: 'insensitive' as const } } } },
              ] }],
            }
          : {}),
        ...(bloodGroup ? { blood_group: bloodGroup } : {}),
        ...(q&&!preferSearch
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' as const } },
                { location_city: { contains: q, mode: 'insensitive' as const } },
                { location_country: { contains: q, mode: 'insensitive' as const } },
                { mobile: { contains: q, mode: 'insensitive' as const } },
                { registration_area: { contains: q, mode: 'insensitive' as const } },
                { location_formatted: { contains: q, mode: 'insensitive' as const } },
                { ServiceCities: { some: { OR: [{ city: { contains: q, mode: 'insensitive' as const } }, { country: { contains: q, mode: 'insensitive' as const } }, { neighborhood_name: { contains: q, mode: 'insensitive' as const } }, { formatted_location: { contains: q, mode: 'insensitive' as const } }] } } },
              ],
            }
          : {}),
      };
      const manualWhere: Prisma.ManualBloodDonorWhereInput = {
        is_active_donor: true,
        ...(normalizedCountry ? { location_country: { equals: normalizedCountry, mode: 'insensitive' as const } } : {}),
        ...(bloodGroup ? { blood_group: bloodGroup } : {}),
        ...(q&&!preferSearch
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' as const } },
                { location_city: { contains: q, mode: 'insensitive' as const } },
                { location_country: { contains: q, mode: 'insensitive' as const } },
                { mobile: { contains: q, mode: 'insensitive' as const } },
                { health_data: { path: ['importArea', 'name'], string_contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const communityWhere = {
        ...(bloodGroup ? {id:{in:[] as string[]}} : {}),
        is_active: true,
        ...(normalizedCountry ? { location_country: { equals: normalizedCountry, mode: 'insensitive' as const } } : {}),
        ...(isCommunitySearchOnly||preferSearch
          ? {}
          : communityCountryHint
          ? {
              OR: [
                { organization_name: { contains: communityCountryHint, mode: 'insensitive' as const } },
                { contact_person: { contains: communityCountryHint, mode: 'insensitive' as const } },
                { location_city: { contains: communityCountryHint, mode: 'insensitive' as const } },
                { location_country: { contains: communityCountryHint, mode: 'insensitive' as const } },
                { mobile: { contains: communityCountryHint, mode: 'insensitive' as const } },
              ],
            }
          : q
          ? {
              OR: [
                { organization_name: { contains: q, mode: 'insensitive' as const } },
                { contact_person: { contains: q, mode: 'insensitive' as const } },
                { location_city: { contains: q, mode: 'insensitive' as const } },
                { location_country: { contains: q, mode: 'insensitive' as const } },
                { mobile: { contains: q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };

      const [users, manualRows, communityRows, userCount, manualCount, communityCount, globalCounts] = await Promise.all([
        prisma.user.findMany({ where: userWhere, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: sort==='NEARBY'?undefined:limit + safeOffset + 1,
          include: { ServiceCities: { where: normalizedCountry ? { country: { equals: normalizedCountry, mode: 'insensitive' } } : undefined, select: { id:true,city:true,country:true,lat:true,lng:true,created_at:true,neighborhood_name:true,provider_place_id:true,neighborhood_place_id:true } } } }),
        prisma.manualBloodDonor.findMany({ where: manualWhere, orderBy: [{ created_at: 'desc' },{id:'desc'}], take: sort==='NEARBY'?undefined:limit + safeOffset + 1 }),
        prisma.communityDonor.findMany({ where: communityWhere, orderBy: { created_at: 'desc' }, take: sort==='NEARBY'?undefined:limit + safeOffset + 8 }),
        prisma.user.count({ where: userWhere }),
        prisma.manualBloodDonor.count({ where: manualWhere }),
        prisma.communityDonor.count({ where: communityWhere }),
        getActiveBloodDonorCounts(),
      ]);

      const orderContext={sort,viewerCity,viewerCountry,viewerLat,viewerLng,search:q,priorityCountry:expand?selectedCountry:undefined,preferSearch};
      const locatedUsers=users.map(user=>({...user,discoveryCity:selectServiceCity([...user.ServiceCities,...(expand&&!user.ServiceCities.some(city=>city.provider_place_id===user.place_id&&city.neighborhood_place_id!==null&&city.neighborhood_place_id===user.registration_area_place_id)?[{city:user.location_city,country:user.location_country,lat:user.location_lat,lng:user.location_lng,created_at:user.created_at,id:user.id,neighborhood_name:user.registration_area}]:[])],orderContext)}));
      const merged = [
        ...locatedUsers.map((u) => ({
          id: u.id,
          name: u.name,
          blood_group: u.blood_group,
          location_city:u.discoveryCity?.city||u.location_city,
          internal_lat:u.discoveryCity?.lat??u.location_lat, internal_lng:u.discoveryCity?.lng??u.location_lng,
          internal_area: u.discoveryCity ? u.discoveryCity.neighborhood_name : u.registration_area,
          location_country:u.discoveryCity?.country||u.location_country,
          mobile: u.mobile,
          verification_status: u.verification_status,
          hemoglobin:
            u.health_data && typeof u.health_data === 'object' && 'hemoglobin' in (u.health_data as Record<string, unknown>)
              ? String((u.health_data as Record<string, unknown>).hemoglobin ?? '')
              : null,
          contact_notice: u.health_data && typeof u.health_data === 'object' && !Array.isArray(u.health_data)
            && u.health_data.campaign_registered === true
            && (u.health_data.campaign_contact_notice === 'waiting' || u.health_data.campaign_contact_notice === 'limited')
            ? u.health_data.campaign_contact_notice : null,
          last_donation_date: u.last_donation_date,
          source_type: 'REGISTERED' as const,
          created_at: u.created_at,
          sort_at: u.created_at,
          is_community: false,
          community_rank: 1,
        })),
        ...manualRows.map((m) => ({
          id: m.id,
          name: m.name || 'BloodNet Donor',
          blood_group: m.blood_group,
          internal_lat:m.location_lat,internal_lng:m.location_lng,
          internal_area: getImportedAreaName(m.health_data),
          location_city: m.location_city,
          location_country: m.location_country,
          mobile: m.mobile,
          verification_status: m.verification_status,
          hemoglobin:
            m.health_data && typeof m.health_data === 'object' && 'hemoglobin' in (m.health_data as Record<string, unknown>)
              ? String((m.health_data as Record<string, unknown>).hemoglobin ?? '')
              : null,
          last_donation_date: m.last_donation_date,
          source_type: 'MANUAL' as const,
          created_at: m.created_at,
          sort_at: m.created_at,
          is_community: false,
          community_rank: 1,
        })),
        ...communityRows.map((c) => ({
          id: c.id,
          name: c.organization_name,
          blood_group: null,
          internal_lat:c.location_lat,internal_lng:c.location_lng,
          internal_area: null,
          location_city: c.location_city,
          location_country: c.location_country,
          mobile: c.mobile,
          verification_status: c.verification_status,
          hemoglobin: null,
          last_donation_date: null,
          source_type: 'COMMUNITY' as const,
          created_at: c.created_at,
          sort_at: c.created_at,
          is_community: true,
          community_rank: 1,
        })),
      ].sort((a,b)=>compareDonors(a,b,orderContext));

      const ordered = mix ? mixDonorFeed(merged, (row) => donorSearchRank(row, preferSearch ? q : undefined), seed) : merged;
      const hasMore = ordered.length > safeOffset + limit;
      const data = ordered.slice(safeOffset, safeOffset + limit);
      const publicData = data.map(({internal_lat,internal_lng,internal_area,...row})=>row);
      const total = userCount + manualCount + communityCount;
      const globalTotal = globalCounts.total;

      return NextResponse.json({
        success: true,
        data: publicData,
        pagination: {
          limit,
          nextCursor: hasMore ? String(safeOffset + limit) : null,
          total,
        },
        meta: {
          globalTotal,
          globalActiveDonors: globalCounts.registered + globalCounts.manual,
          fallback: true,
          ...(expand?{expanded:true,priorityCountry:selectedCountry||'',priorityCity:viewerCity||''}:{}),
        },
      }, { headers: freshDonorHeaders });
    } catch (fallbackError) {
      return NextResponse.json({ success: false, message: 'Failed to fetch donors.' }, { status: 500 });
    }
  }
}
