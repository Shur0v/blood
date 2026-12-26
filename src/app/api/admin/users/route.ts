import { isCampaignEmail, visibleDonorEmail } from '@/src/lib/campaignRegistration';
import { withActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPrisma } from '@/src/backend/config/db';
import { ADMIN_ROLES, getSessionFromRequest, hasRequiredRole } from '@/src/backend/utils/session';
import { parseAdminRegion, regionCountryFilter } from '@/src/lib/adminRegions';

const QuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(20),
  search: z.string().optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional(),
});

async function handleGET(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  if (!hasRequiredRole(session, ADMIN_ROLES)) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const url = new URL(req.url);
    const region = parseAdminRegion(url.searchParams.get('region'));
    if (!region) return NextResponse.json({ success: false, message: 'Invalid dashboard region.' }, { status: 400 });
    const parsed = QuerySchema.safeParse({
      page: url.searchParams.get('page') || '1',
      limit: url.searchParams.get('limit') || '20',
      search: url.searchParams.get('search') || undefined,
      country: url.searchParams.get('country') || undefined,
      city: url.searchParams.get('city') || undefined,
      bloodGroup: url.searchParams.get('bloodGroup') || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json({ success: false, message: 'Invalid query params' }, { status: 400 });
    }

    const { page, limit, search, country, city, bloodGroup } = parsed.data;
    const scopedCountry = region !== 'global' ? regionCountryFilter(region) :
      country ? { equals: country, mode: 'insensitive' as const } : undefined;
    const where = {
      ...(scopedCountry ? { location_country: scopedCountry } : {}),
      ...(city ? { location_city: { equals: city, mode: 'insensitive' as const } } : {}),
      ...(bloodGroup ? { blood_group: bloodGroup } : {}),
      ...(search ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { profile_code: { equals: search.trim(), mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
            { LoginEmails: { some: { email: { contains: search, mode: 'insensitive' as const } } } },
            { mobile: { contains: search, mode: 'insensitive' as const } },
            { location_city: { contains: search, mode: 'insensitive' as const } },
          ],
        } : {}),
    };

    const prisma = getPrisma();

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: [{ created_at: 'desc' },{id:'desc'}],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    const userIds = users.map((user) => user.id);
    const activePledges = userIds.length
      ? await prisma.organPledge.findMany({
          where: {
            user_id: { in: userIds },
            is_active: true,
          },
          select: { user_id: true },
        })
      : [];

    const pledgedUserIds = new Set(activePledges.map((pledge) => pledge.user_id));

    const [profiles,restrictions]=await Promise.all([
      prisma.publicDonorProfile.findMany({where:{user_id:{in:userIds}},select:{user_id:true,slug:true,is_published:true,admin_approved_at:true,admin_approved_by:true}}),
      prisma.restrictedIdentity.findMany({where:{user_id:{in:userIds},is_active:true},select:{user_id:true}}),
    ]);
    const profileMap=new Map(profiles.map(profile=>[profile.user_id,profile])),restrictedIds=new Set(restrictions.map(row=>row.user_id));
    const usersWithFlags = users.map((user) => ({
      ...user,
      email: visibleDonorEmail(user.email),
      campaignClaimPending: isCampaignEmail(user.email),
      campaignRegistered: isCampaignEmail(user.email) || Boolean(user.health_data && typeof user.health_data === 'object' && !Array.isArray(user.health_data) && user.health_data.campaign_registered === true),
      hasActiveOrganPledge: pledgedUserIds.has(user.id),
      publicProfile:{publicPath:profileMap.has(user.id)?`/donors/${profileMap.get(user.id)!.slug}`:null,isPublished:!!(user.is_active_donor&&!restrictedIds.has(user.id)&&profileMap.get(user.id)?.is_published&&profileMap.get(user.id)?.admin_approved_at&&profileMap.get(user.id)?.admin_approved_by)},
    }));

    return NextResponse.json({
      success: true,
      data: usersWithFlags,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Failed to fetch users.' }, { status: 500 });
  }
}

export const GET = withActiveAdmin(handleGET);
