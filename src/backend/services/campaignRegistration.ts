import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { getPrisma } from '../config/db';
import { MedicalError } from '../utils/medicalPrivacy';
import { signLocationProof, verifyLocationProof, type LocationSelectionPayload } from '../utils/locationProof';
import { findCampaignDonor } from './campaignDonorClaim';
import { RegistrationConflict, lockRegistrationIdentity } from './registrationIdentity';
import { reserveGeneratedProfileCode, ProfileCodeError } from './profileIdentifiers';
import { buildLockedUntil } from './ServiceCityService';
import { resolveCsvLocation, searchCampaignLocations } from './neighborhoods';
import { bdPlaceName, exactBdArea } from '../data/bdLocationNames';
import { locationCountry } from '@/src/lib/locationCountry';
import { CAMPAIGN_BLOOD_GROUPS, CAMPAIGN_EMAIL_DOMAIN, validateCampaignMobile, isCampaignContactEmail, campaignToday, campaignBirthDateLimits, parseCampaignDate } from '@/src/lib/campaignRegistration';

export const campaignRowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  mobile: z.string().trim().min(1).max(32),
  bloodGroup: z.string().trim().toUpperCase().pipe(z.enum(CAMPAIGN_BLOOD_GROUPS)),
  lastDonation: z.string().trim().max(10).default(''),
  email: z.string().trim().max(254).default('').refine(isCampaignContactEmail, 'Enter a valid contact email or leave it blank.'),
  dateOfBirth: z.string().trim().max(10).default(''),
  contactNotice: z.enum(['waiting', 'limited']).optional(),
  token: z.string().min(1).max(4000),
}).strict();

export function parseCampaignPhone(raw: string) {
  const phone = validateCampaignMobile(raw);
  return phone.ok ? { number: phone.normalized.full_phone_number } : null;
}

export async function verifiedCampaignLocation(text: string, staffId: string) {
  const places = text.split(',').map(bdPlaceName);
  if (places.some(segment => !segment) || places.length > 6) return { status: 'unmatched' } as const;
  if (locationCountry(places.at(-1))?.code === 'bd') places.pop();
  if (places.length === 0) return { status: 'unmatched' } as const;
  // Provider records may list the same upazila as both a town and a district.
  // A complete, unique administrative label uses the same stable ID as the picker.
  const exact = exactBdArea(text);
  if (exact) {
    const { point, csvParents, state, district, ...place } = exact;
    return { status: 'verified' as const, selection: campaignLocationDisplay({
      ...place, campaignStaffId: staffId, campaignPoint: point,
    }, csvParents) };
  }
  const [locality, ...parents] = places;
  const result = await resolveCsvLocation(locality, 'Bangladesh', parents);
  if (result.status !== 'verified') return result;
  const payload = {
    city: result.city, country: result.country, formatted_location: result.formattedLocation,
    latitude: result.cityLatitude, longitude: result.cityLongitude, provider_place_id: result.cityPlaceId,
    registrationArea: result.area, campaignStaffId: staffId,
    campaignPoint: result.area ? { lat: result.latitude, lng: result.longitude } : undefined,
  };
  return { status: 'verified' as const, selection: campaignLocationDisplay(payload, result.parents) };
}

export async function campaignLocationOptions(text: string, staffId: string) {
  return (await searchCampaignLocations(text)).map(({ parents, ...place }) => campaignLocationDisplay({ ...place, campaignStaffId: staffId }, parents));
}

function campaignLocationDisplay(place: LocationSelectionPayload, parents: string[]) {
  const label = [...new Set([place.registrationArea?.name, ...(parents.includes(place.city) ? parents : [place.city, ...parents]), place.country].filter(Boolean))].join(', ');
  return { label, area: Boolean(place.registrationArea), token: signLocationProof(place) };
}

export async function createCampaignRegistration(raw: unknown, staffId: string, batch: string) {
  const parsed = campaignRowSchema.safeParse(raw);
  if (!parsed.success) return { status: 'invalid', message: parsed.error.issues[0].path.join('.') + ': ' + parsed.error.issues[0].message } as const;
  const { name, mobile, bloodGroup, token, lastDonation, dateOfBirth } = parsed.data;
  const phone = validateCampaignMobile(mobile);
  if (!phone.ok) return { status: 'invalid', message: phone.error } as const;
  const phoneData = phone.normalized;
  const today = campaignToday();
  const date = parseCampaignDate(lastDonation, today);
  const birthLimits = campaignBirthDateLimits(today);
  const birthDate = parseCampaignDate(dateOfBirth, birthLimits.latest, birthLimits.earliest);
  if (birthDate === undefined) return { status: 'invalid', message: 'Enter a valid date of birth for an adult donor, or leave it blank.' } as const;
  if (date === undefined) return { status: 'invalid', message: 'Enter a valid past or current donation date as YYYY-MM-DD, or leave it blank.' } as const;
  const place = verifyLocationProof(token, staffId);
  if (!place || place.country !== 'Bangladesh') return { status: 'invalid', message: 'Reconfirm this location in the picker.' } as const;
  const marker = randomUUID() + '@' + CAMPAIGN_EMAIL_DOMAIN;
  try {
    await getPrisma().$transaction(async tx => {
      await lockRegistrationIdentity(tx, marker, phoneData.full_phone_number);
      if (await findCampaignDonor(phoneData.full_phone_number, tx)) throw new RegistrationConflict('phone');
      const code = await reserveGeneratedProfileCode(tx);
      const user = await tx.user.create({ data: {
        profile_code: code, name, email: marker, mobile: phoneData.full_phone_number, blood_group: bloodGroup,
        date_of_birth: birthDate,
        location_city: place.city, location_country: place.country, location_formatted: place.formatted_location,
        location_lat: place.latitude, location_lng: place.longitude, place_id: place.provider_place_id,
        registration_area: place.registrationArea?.name, registration_area_place_id: place.registrationArea?.placeId,
        phone_country_name: phoneData.country_name, phone_country_code: phoneData.country_code,
        phone_dial_code: phoneData.dial_code, phone_local_number: phoneData.local_phone_number,
        is_active_donor: true, last_donation_date: date,
        health_data: { location_formatted: place.formatted_location, location_provider: place.provider_place_id.startsWith('fallback-') ? 'bloodnet' : 'geoapify',
          service_city_count: 1, phone: phoneData, campaign_registered: true,
          ...(parsed.data.contactNotice ? { campaign_contact_notice: parsed.data.contactNotice } : {}) },
      }, select: { id: true } });
      await tx.profileIdentifier.update({ where: { code }, data: { user_id: user.id } });
      await tx.userServiceCity.create({ data: {
        user_id: user.id, city: place.city, country: place.country, formatted_location: place.formatted_location,
        lat: place.campaignPoint?.lat ?? place.latitude, lng: place.campaignPoint?.lng ?? place.longitude,
        provider_place_id: place.provider_place_id, neighborhood_name: place.registrationArea?.name,
        neighborhood_place_id: place.registrationArea?.placeId, locked_until: buildLockedUntil(),
      } });
      await tx.authRiskEvent.create({ data: {
        user_id: user.id, event_type: 'CAMPAIGN_DONOR_REGISTERED', score_delta: 0,
        reason: JSON.stringify({ staffId, batch, contactConfirmed: true, listingConsent: true }),
      } });
    }, { timeout: 15000 });
    return { status: 'created', message: parsed.data.contactNotice ? 'Registered with a contact notice.' : 'Registered and available.' } as const;
  } catch (err) {
    if (err instanceof RegistrationConflict || (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
      return { status: 'duplicate', message: 'This number is already in BloodNet. The existing record was kept.' } as const;
    }
    if (err instanceof MedicalError && err.status < 500) return { status: 'invalid', message: err.message } as const;
    if (err instanceof ProfileCodeError) return { status: 'retry', message: 'A profile ID could not be allocated. Retry this row.' } as const;
    return { status: 'retry', message: 'Could not save this row. Try again.' } as const;
  }
}

// Only the submitting staff member may refine their own unclaimed, city-only profiles.
// Match the exact audit prefix written by createCampaignRegistration, never an arbitrary staff input.
function cityOnlyScope(staffId: string): Prisma.UserWhereInput {
  return {
    email: { endsWith: '@' + CAMPAIGN_EMAIL_DOMAIN }, registration_area: null,
    registration_area_place_id: null, location_country: 'Bangladesh',
    AuthRiskEvents: { some: {
      event_type: 'CAMPAIGN_DONOR_REGISTERED',
      reason: { startsWith: JSON.stringify({ staffId }).slice(0,-1) + ',' },
    } },
  };
}

export async function cityOnlyCampaignDonors(staffId: string) {
  const users = await getPrisma().user.findMany({
    where: cityOnlyScope(staffId), take: 1000,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { id: true, name: true, mobile: true, location_city: true },
  });
  return users.map(user => ({ id: user.id, name: user.name, ending: user.mobile?.slice(-4), city: user.location_city }));
}

export async function refineCampaignLocation(staffId: string, id: string, token: string) {
  const place = verifyLocationProof(token, staffId);
  if (!place || place.country !== 'Bangladesh' || !place.registrationArea || !place.campaignPoint)
    throw new MedicalError('Choose a specific area within the saved city.', 400);
  const { registrationArea: area, campaignPoint: point } = place;
  const conflict = () => new MedicalError('Check the saved district and refresh the list. Only your own unclaimed city-only registrations can be updated.', 409);
  return getPrisma().$transaction(async tx => {
    const where = { id, ...cityOnlyScope(staffId) };
    const user = await tx.user.findFirst({ where, select: { location_city: true, place_id: true, health_data: true } });
    if (!user || bdPlaceName(user.location_city) !== bdPlaceName(place.city)) throw conflict();
    const health = user.health_data && typeof user.health_data === 'object' && !Array.isArray(user.health_data) ? user.health_data : {};
    const changed = await tx.user.updateMany({ where: { ...where, place_id: user.place_id }, data: {
      location_city: place.city, location_formatted: place.formatted_location,
      location_lat: place.latitude, location_lng: place.longitude, place_id: place.provider_place_id,
      registration_area: area.name, registration_area_place_id: area.placeId,
      health_data: { ...health, location_formatted: place.formatted_location,
        location_provider: area.placeId.startsWith('bloodnet:') ? 'bloodnet' : 'geoapify' },
    } });
    if (changed.count !== 1) throw conflict();
    const service = await tx.userServiceCity.updateMany({
      where: { user_id: id, city: user.location_city, country: 'Bangladesh', neighborhood_name: null, provider_place_id: user.place_id ?? '' },
      data: { city: place.city, formatted_location: place.formatted_location, provider_place_id: place.provider_place_id,
        lat: point.lat, lng: point.lng, neighborhood_name: area.name, neighborhood_place_id: area.placeId },
    });
    if (service.count !== 1) throw conflict();
    await tx.authRiskEvent.create({ data: { user_id: id, event_type: 'CAMPAIGN_LOCALITY_CONFIRMED', score_delta: 0,
      reason: JSON.stringify({ staffId, previousPlace: user.place_id, area: area.placeId }) } });
    return { saved: true };
  });
}
