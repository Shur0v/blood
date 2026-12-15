import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { getPrisma } from '@/src/backend/config/db';
import { withNotificationBatch } from '@/src/backend/services/adminNotifications';
import { resolveCsvLocation } from '@/src/backend/services/neighborhoods';
import { requireActiveAdmin } from '@/src/backend/utils/activeAdmin';
import { MedicalError } from '@/src/backend/utils/medicalPrivacy';
import { securityFailure, securityJson } from '@/src/backend/utils/security';
import { locationCountry, normalizeLocationText } from '@/src/lib/locationCountry';

const bloodGroups = new Set(['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']);

// Parse a single physical line. Quotes protect commas and doubled quotes represent a literal quote.
function parseFields(line: string) {
  const fields: string[] = [];
  const pattern = /[ \t]*(?:"((?:[^"]|"")*)"|([^",]*))[ \t]*(,|$)/gy;
  let consumed = 0;
  while (fields.length < 4) {
    const match = pattern.exec(line);
    if (!match) return null;
    fields.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    consumed = pattern.lastIndex;
    if (!match[3]) return fields.length === 4 && consumed === line.length ? fields : null;
  }
  return null;
}

function parseRow(row: string) {
  const fields = parseFields(row);
  if (!fields) return { error: 'Use four CSV fields and quote a location that contains commas.' } as const;
  const [name, location, group, phone] = fields;
  const bloodGroup = group.toUpperCase();
  if (!name || name.length > 120 || !phone || phone.length > 32 || !/^\+?[0-9 ().-]+$/.test(phone)) {
    return { error: 'Enter a name and a valid phone number. Keep the leading zero for local numbers.' } as const;
  }
  if (!bloodGroups.has(bloodGroup)) return { error: 'Enter a valid blood group, such as O+ or AB-.' } as const;
  const parts = location.split(',').map(part => part.trim());
  if (parts.length > 3 || parts.some(part => !part || part.length > 120 || !normalizeLocationText(part))) {
    return { error: 'Use City, "City, Country", or "Area, City, Country" for the location.' } as const;
  }
  const [area, city, country] = parts.length === 3 ? parts : parts.length === 2 ? [undefined, ...parts] : [undefined, parts[0], undefined];
  const mappedCountry = locationCountry(country);
  if (country && !mappedCountry) return { error: 'Use a recognized English country name.' } as const;
  const locationKey = JSON.stringify([area || '', city, mappedCountry?.code || ''].map(normalizeLocationText));
  return { name, bloodGroup, phone, area, city, country: mappedCountry?.name, locationKey };
}

export async function POST(req: Request) {
  try {
    const admin = await requireActiveAdmin(req);
    const body = await securityJson(req, 128 * 1024);
    if (typeof body?.csvText !== 'string' || !body.csvText.trim()) {
      return NextResponse.json({ success: false, message: 'Paste CSV rows before uploading.' }, { status: 400 });
    }

    const rows = body.csvText.replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (/^name\s*,\s*location\s*,\s*blood group\s*,\s*(?:number|phone)$/i.test(rows[0] || '')) rows.shift();
    if (!rows.length || rows.length > 200) {
      return NextResponse.json({ success: false, message: 'Upload 1–200 donor rows at a time.' }, { status: 400 });
    }

    const parsedRows = rows.map(row => ({ row, parsed: parseRow(row) }));
    const locations = new Map<string, { city: string; country?: string; area?: string }>();
    for (const { parsed } of parsedRows) {
      if (!('error' in parsed)) locations.set(parsed.locationKey, parsed);
    }
    if (locations.size > 20) {
      return NextResponse.json({ success: false, message: 'Use up to 20 distinct locations per upload. Split this CSV into smaller batches.' }, { status: 400 });
    }

    const lookups = [...locations];
    const resolved = new Map<string, Awaited<ReturnType<typeof resolveCsvLocation>>>();
    for (let offset = 0; offset < lookups.length; offset += 4) {
      await Promise.all(lookups.slice(offset, offset + 4).map(async ([key, place]) => {
        resolved.set(key, await resolveCsvLocation(place.city, place.country, place.area));
      }));
    }

    const failures: Array<{ row: string; reason: string }> = [];
    const notificationBatch = randomUUID();
    let createdCount = 0;
    for (const { row, parsed } of parsedRows) {
      if ('error' in parsed) {
        failures.push({ row, reason: parsed.error! });
        continue;
      }
      const place = resolved.get(parsed.locationKey);
      if (!place) {
        failures.push({ row, reason: parsed.area
          ? 'Could not verify a unique area in the specified city and country. Check the spelling and parent city, then retry.'
          : 'Could not verify a unique city. Use its full name and country, then retry.' });
        continue;
      }

      const countryCode = locationCountry(place.country)?.code.toUpperCase() as CountryCode | undefined;
      const phone = countryCode && parsePhoneNumberFromString(parsed.phone, { defaultCountry: countryCode, extract: false });
      if (!phone || !phone.isValid() || (phone.country && phone.country !== countryCode)) {
        failures.push({ row, reason: `Invalid phone number for ${place.country}.` });
        continue;
      }

      try {
        await withNotificationBatch(notificationBatch, tx => tx.manualBloodDonor.create({ data: {
          name: parsed.name,
          mobile: phone.number,
          phone_country_name: place.country,
          phone_country_code: countryCode,
          phone_dial_code: `+${phone.countryCallingCode}`,
          phone_local_number: phone.nationalNumber,
          blood_group: parsed.bloodGroup,
          location_city: place.city,
          location_country: place.country,
          location_formatted: [place.area?.name, place.city, place.country].filter(Boolean).join(', '),
          location_lat: place.latitude,
          location_lng: place.longitude,
          place_id: place.cityPlaceId,
          is_active_donor: true,
          verification_status: 'VERIFIED',
          source: 'Direct CSV Bulk Upload',
          added_by_admin: admin.user_id,
          health_data: { isBulkCsvEntry: true, ...(place.area ? { importArea: place.area } : {}) },
        } }));
        createdCount++;
      } catch (error) {
        failures.push({ row, reason: error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
          ? 'Duplicate Number (Mobile already exists)' : 'Database insertion error' });
      }
    }

    return NextResponse.json({ success: true, data: { createdCount, failedCount: failures.length, failures } }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return securityFailure(error instanceof MedicalError ? error : new MedicalError('Unable to complete the CSV import.', 500));
  }
}
