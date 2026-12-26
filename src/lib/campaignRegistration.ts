export const CAMPAIGN_ROLE = 'CAMPAIGN_STAFF';
export const CAMPAIGN_COOKIE = 'bloodnet_campaign_session';
export const CAMPAIGN_PORTAL = '/private/field-enrollment-9b71e42fc063';
export const MAX_CAMPAIGN_ROWS = 1000;
export const CAMPAIGN_EMAIL_DOMAIN = 'pending-campaign.bloodnet.invalid';
export const CAMPAIGN_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export const isCampaignEmail = (email: string) => email.trim().toLowerCase().endsWith('@' + CAMPAIGN_EMAIL_DOMAIN);
export const visibleDonorEmail = (email: string) => isCampaignEmail(email) ? '' : email;
export const normalizeBanglaDigits = (value: string) => value.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
export const CAMPAIGN_LOCATION_HINT = 'Use the English spelling shown in the registration picker. Enter village or area, upazila, zilla, Bangladesh. Check the full result before confirming a match.';

export type CampaignInput = {
  name: string;
  mobile: string;
  bloodGroup: string;
  location: string;
  lastDonation: string;
  email: string;
};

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
    if (fields.length < 4 || fields.length > 6) throw new Error('Row ' + (i + 1) + ' needs 4–6 columns. Quote locations containing commas.');
    const [name, mobile, bloodGroup, location, lastDonation = '', email = ''] = fields;
    return { name, mobile, bloodGroup: bloodGroup.toUpperCase().replace('−', '-'), location, lastDonation, email };
  });
}
