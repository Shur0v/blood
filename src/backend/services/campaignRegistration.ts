import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';
import { getPrisma } from '../config/db';
import { MedicalError } from '../utils/medicalPrivacy';
import { signLocationProof, verifyLocationProof, type LocationSelectionPayload } from '../utils/locationProof';
import { findCampaignDonor } from './campaignDonorClaim';
import { RegistrationConflict, lockRegistrationIdentity } from './registrationIdentity';
import { reserveGeneratedProfileCode, ProfileCodeError } from './profileIdentifiers';
import { buildLockedUntil } from './ServiceCityService';
import { resolveCsvLocation, searchCampaignLocations } from './neighborhoods';
import { locationCountry } from '@/src/lib/locationCountry';
import { CAMPAIGN_BLOOD_GROUPS, CAMPAIGN_EMAIL_DOMAIN, normalizeBanglaDigits, isCampaignEmail } from '@/src/lib/campaignRegistration';

export const campaignRowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  mobile: z.string().trim().min(1).max(32),
  bloodGroup: z.string().trim().toUpperCase().pipe(z.enum(CAMPAIGN_BLOOD_GROUPS)),
  lastDonation: z.string().trim().max(10).default(''),
  email: z.string().trim().max(254).default('').refine(value => !value || (z.email().safeParse(value).success && !isCampaignEmail(value)), 'Enter a valid contact email or leave it blank.'),
  token: z.string().min(1).max(4000),
}).strict();

export function parseCampaignPhone(raw: string) {
  const input = normalizeBanglaDigits(raw).trim().replace(/^00/, '+');
  if (!/^\+?[0-9 ().-]+$/.test(input)) return null;
  const phone = parsePhoneNumberFromString(input, { defaultCountry: 'BD', extract: false });
  return phone?.isValid() && phone.country === 'BD' && /^1[3-9]\d{8}$/.test(phone.nationalNumber) ? phone : null;
}

export function parseCampaignDonation(raw: string, today: string) {
  if (!raw) return null;
  const value = normalizeBanglaDigits(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > today) return undefined;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value) ? date : undefined;
}

export async function verifiedCampaignLocation(text: string, staffId: string) {
  const places = text.split(',').map(segment => segment.trim());
  if (places.some(segment => !segment) || places.length > 6) return { status: 'unmatched' } as const;
  if (locationCountry(places.at(-1))?.code === 'bd') places.pop();
  if (places.length === 0) return { status: 'unmatched' } as const;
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
  const label = [...new Set([place.registrationArea?.name, place.city, ...parents, place.country].filter(Boolean))].join(', ');
  return { label, token: signLocationProof(place) };
}

const todayInBangladesh = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

export async function createCampaignRegistration(raw: unknown, staffId: string, batch: string) {
  const parsed = campaignRowSchema.safeParse(raw);
  if (!parsed.success) return { status: 'invalid', message: parsed.error.issues[0].path.join('.') + ': ' + parsed.error.issues[0].message } as const;
  const { name, mobile, bloodGroup, token, lastDonation } = parsed.data;
  const phone = parseCampaignPhone(mobile);
  if (!phone) return { status: 'invalid', message: 'Enter a valid Bangladesh mobile number.' } as const;
  const date = parseCampaignDonation(lastDonation, todayInBangladesh());
  if (date === undefined) return { status: 'invalid', message: 'Enter a valid past or current donation date as YYYY-MM-DD, or leave it blank.' } as const;
  const place = verifyLocationProof(token, staffId);
  if (!place || place.country !== 'Bangladesh') return { status: 'invalid', message: 'Reconfirm this location in the picker.' } as const;
  const marker = randomUUID() + '@' + CAMPAIGN_EMAIL_DOMAIN;
  try {
    await getPrisma().$transaction(async tx => {
      await lockRegistrationIdentity(tx, marker, phone.number);
      if (await findCampaignDonor(phone.number, tx)) throw new RegistrationConflict('phone');
      const code = await reserveGeneratedProfileCode(tx);
      const phoneData = {
        country_name: 'Bangladesh', country_code: 'BD', dial_code: '+880',
        local_phone_number: phone.nationalNumber, full_phone_number: phone.number,
      };
      const user = await tx.user.create({ data: {
        profile_code: code, name, email: marker, mobile: phone.number, blood_group: bloodGroup,
        location_city: place.city, location_country: place.country, location_formatted: place.formatted_location,
        location_lat: place.latitude, location_lng: place.longitude, place_id: place.provider_place_id,
        registration_area: place.registrationArea?.name, registration_area_place_id: place.registrationArea?.placeId,
        phone_country_name: phoneData.country_name, phone_country_code: phoneData.country_code,
        phone_dial_code: phoneData.dial_code, phone_local_number: phoneData.local_phone_number,
        is_active_donor: true, last_donation_date: date,
        health_data: { location_formatted: place.formatted_location, location_provider: 'geoapify',
          service_city_count: 1, phone: phoneData, campaign_registered: true },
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
    return { status: 'created', message: 'Registered and available.' } as const;
  } catch (err) {
    if (err instanceof RegistrationConflict || (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
      return { status: 'duplicate', message: 'This number is already in BloodNet. The existing record was kept.' } as const;
    }
    if (err instanceof MedicalError && err.status < 500) return { status: 'invalid', message: err.message } as const;
    if (err instanceof ProfileCodeError) return { status: 'retry', message: 'A profile ID could not be allocated. Retry this row.' } as const;
    return { status: 'retry', message: 'Could not save this row. Try again.' } as const;
  }
}
