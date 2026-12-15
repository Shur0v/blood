import { Prisma } from '@prisma/client';
import { getPrisma } from '@/src/backend/config/db';
import { ADMIN_REGIONS, regionCountryFilter, type CountryScope } from '@/src/lib/adminRegions';

export async function getRegionalOverview(region: CountryScope, today: Date, week: Date) {
  const db = getPrisma();
  const country = regionCountryFilter(region);
  const location = { location_country: country };
  const requestWhere = { ...location, status: 'PENDING' };
  const verifyWhere = { User: location, review_status: 'PENDING' };
  const pageRoot = '/' + region;
  const clicks = { OR: [{ page: pageRoot }, { page: { startsWith: pageRoot + '/' } }] };
  const aliases = country.in.map(alias => alias.toLowerCase());
  const scopedReports = Prisma.sql`
    ("target_type" = 'USER' AND EXISTS (
      SELECT 1 FROM "User" u WHERE u.id = r.target_id AND lower(u.location_country) IN (${Prisma.join(aliases)})
    )) OR ("target_type" = 'ORGAN_REQ' AND EXISTS (
      SELECT 1 FROM "OrganRequest" o WHERE o.id = r.target_id AND lower(o.location_country) IN (${Prisma.join(aliases)})
    ))
  `;
  const [users, active, inactive, pledges, manualOrgan, manualBlood, activeManualBlood, organizations, activeOrganizations,
    verifiedQueue, organQueue, reportCounts, recentReports, recentUsers, recentOrgans, recentVerifications,
    serviceCoverage, cities, todayClicks, weekClicks, topCTA] = await Promise.all([
    db.user.count({ where: location }),
    db.user.count({ where: { ...location, is_active_donor: true } }),
    db.user.count({ where: { ...location, is_active_donor: false } }),
    db.organPledge.count({ where: { User: location, is_active: true } }),
    db.manualOrganDonor.count({ where: location }),
    db.manualBloodDonor.count({ where: location }),
    db.manualBloodDonor.count({ where: { ...location, is_active_donor: true } }),
    db.communityDonor.count({ where: location }),
    db.communityDonor.count({ where: { ...location, is_active: true } }),
    db.verificationDocument.count({ where: verifyWhere }),
    db.organRequest.count({ where: requestWhere }),
    db.$queryRaw<{ total: bigint; unresolved: bigint }[]>`
      SELECT count(*) AS total, count(*) FILTER (WHERE status IN ('PENDING', 'UNDER_REVIEW')) AS unresolved
      FROM "Report" r WHERE ${scopedReports}
    `,
    db.$queryRaw<{ target_type: string; status: string; created_at: Date }[]>`
      SELECT target_type, status, created_at FROM "Report" r WHERE ${scopedReports}
      ORDER BY created_at DESC, id DESC LIMIT 4
    `,
    db.user.findMany({ where: location, take: 4, orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: { name: true, created_at: true } }),
    db.organRequest.findMany({ where: location, take: 4, orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: { organ_type: true, status: true, created_at: true } }),
    db.verificationDocument.findMany({ where: { User: location }, take: 4, orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: { document_type: true, review_status: true, created_at: true } }),
    db.user.count({ where: { NOT: location, ServiceCities: { some: { country } } } }),
    db.user.groupBy({ by: ['location_city'], where: location, _count: { _all: true },
      orderBy: [{ _count: { location_city: 'desc' } }, { location_city: 'asc' }] }),
    db.analyticsClickLog.count({ where: { ...clicks, created_at: { gte: today } } }),
    db.analyticsClickLog.count({ where: { ...clicks, created_at: { gte: week } } }),
    db.analyticsClickLog.groupBy({ by: ['component'], where: { ...clicks, created_at: { gte: week } },
      _count: { _all: true }, orderBy: [{ _count: { component: 'desc' } }, { component: 'asc' }], take: 1 }),
  ]);

  const recentActivity = [
    ...recentUsers.map(row => ({ type: 'USER_REGISTERED', message: `New user registered (${row.name})`, status: 'INFO', at: row.created_at })),
    ...recentOrgans.map(row => ({ type: 'ORGAN_REQUEST', message: `Organ request: ${row.organ_type}`, status: row.status, at: row.created_at })),
    ...recentVerifications.map(row => ({ type: 'VERIFICATION', message: `Verification uploaded (${row.document_type})`, status: row.review_status, at: row.created_at })),
    ...recentReports.map(row => ({ type: 'REPORT', message: `Report submitted (${row.target_type})`, status: row.status, at: row.created_at })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 8);

  const recordedCities = cities.filter(row => row.location_city.trim());
  return {
    kpis: { totalRegisteredUsers: users, totalActiveDonors: active + activeManualBlood,
      communityListings: activeOrganizations, totalInactiveDonors: inactive,
      organRegistryEntries: pledges + manualOrgan, pendingVerifications: verifiedQueue, pendingOrganRequests: organQueue,
      reportsSubmitted: Number(reportCounts[0]?.total ?? 0n), pendingBlogs: null },
    traffic: { todayClicks, weekClicks, topCTA: topCTA[0]?.component ?? 'N/A' },
    regional: { countries: 1, cities: recordedCities.length,
      topRegions: recordedCities.slice(0, 3).map(row => ({ country: row.location_city, users: row._count._all })) },
    directory: { serviceCoverage, manualBlood, manualOrgan, organizations },
    queue: { pendingVerifications: verifiedQueue, unresolvedReports: Number(reportCounts[0]?.unresolved ?? 0n),
      organRequestsReview: organQueue, blogApprovals: null },
    recentActivity,
    regionLabel: ADMIN_REGIONS[region].label,
  };
}
