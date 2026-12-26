import { validateStructuredPhone } from '@/src/backend/utils/phone';
import { z } from 'zod';

export const CAMPAIGN_ROLE = 'CAMPAIGN_STAFF';
export const CAMPAIGN_COOKIE = 'bloodnet_campaign_session';
export const CAMPAIGN_PORTAL = '/private/field-enrollment-9b71e42fc063';
export const MAX_CAMPAIGN_ROWS = 1000;
export const CAMPAIGN_ROW_STEP = 100;
export const CAMPAIGN_PHONE = { country_name: 'Bangladesh', country_code: 'BD', dial_code: '+880' } as const;
export const CAMPAIGN_EMAIL_DOMAIN = 'pending-campaign.bloodnet.invalid';
export const CAMPAIGN_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export const isCampaignEmail = (email: string) => email.trim().toLowerCase().endsWith('@' + CAMPAIGN_EMAIL_DOMAIN);
export const visibleDonorEmail = (email: string) => isCampaignEmail(email) ? '' : email;
export const normalizeBanglaDigits = (value: string) => value.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
export const CAMPAIGN_LOCATION_HINT = 'Type the most specific place first, then the district (for example, Rangunia, Chattogram). For villages, include the upazila. Check the full suggestion. A city-only result will not save a neighborhood.';

export type CampaignInput = {
  name: string;
  mobile: string;
  bloodGroup: string;
  location: string;
  lastDonation: string;
  email: string;
  dateOfBirth: string;
};

export function campaignLocalNumber(value: string) {
  const number = normalizeBanglaDigits(value).trim().replace(/[\s().-]/g, '');
  return number.replace(/^(?:\+880|00880|880(?=1\d{9}$))/, '').replace(/^0(?=1|$)/, '');
}

export function validateCampaignMobile(value: string) {
  const localNumber = campaignLocalNumber(value);
  if (!/^1\d*$/.test(localNumber)) {
    return { ok: false as const, error: 'Enter a Bangladesh mobile number.' };
  }
  return validateStructuredPhone({ ...CAMPAIGN_PHONE,
    local_phone_number: localNumber, full_phone_number: CAMPAIGN_PHONE.dial_code + localNumber,
  });
}

const campaignEmailSchema = z.email();
export const isCampaignContactEmail = (value: string) =>
  !value.trim() || (!isCampaignEmail(value) && campaignEmailSchema.safeParse(value.trim()).success);

export const campaignToday = () => new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function parseCampaignDate(raw: string, latest: string, earliest = '1900-01-01') {
  const value = normalizeBanglaDigits(raw.trim());
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < earliest || value > latest) return undefined;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value) ? date : undefined;
}

export function campaignBirthDateLimits(today: string) {
  const [year, month, day] = today.split('-').map(Number);
  const adultYear = year - 18;
  const lastDay = new Date(Date.UTC(adultYear, month, 0)).getUTCDate();
  return {
    earliest: (year - 100) + '-01-01',
    latest: adultYear + '-' + String(month).padStart(2, '0') + '-' + String(Math.min(day, lastDay)).padStart(2, '0'),
  };
}

export function readCampaignTable(source: string): CampaignInput[] {
  const text = source.replace(/^\uFEFF/, '').trim();
  const separator = (text.split(/\r?\n/, 1)[0] ?? '').includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === separator || char === '\r' || char === '\n') {
      row.push(field.trim());
      field = '';
      closed = false;
      if (char !== separator) {
        if (char === '\r' && text[i + 1] === '\n') i++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (char === '"' && !field.trim() && !closed) {
      quoted = true;
      field = '';
    } else if (char === '"' || (closed && char.trim())) {
      throw new Error('Check the CSV quotes. Put double quotes around locations containing commas.');
    } else field += char;
  }
  if (quoted) throw new Error('A quoted field is missing its closing quote.');
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows[0]?.[0]?.toLowerCase() === 'name' && /phone|mobile|number/i.test(rows[0][1] ?? '')) rows.shift();
  if (!rows.length || rows.length > MAX_CAMPAIGN_ROWS) throw new Error('Enter 1–1,000 donor rows.');
  return rows.map((fields, i) => {
    if (fields.length < 4 || fields.length > 7) throw new Error('Row ' + (i + 1) + ' needs 4–7 columns. Quote locations containing commas.');
    const [name, mobile, bloodGroup, location, lastDonation = '', email = '', dateOfBirth = ''] = fields;
    return { name, mobile: campaignLocalNumber(mobile), bloodGroup: bloodGroup.toUpperCase().replace('−', '-'), location, lastDonation: normalizeBanglaDigits(lastDonation), email, dateOfBirth: normalizeBanglaDigits(dateOfBirth) };
  });
}
