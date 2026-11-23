import { smsSegments } from './emergencySms';

export const BROADCAST_TEMPLATES = ['urgent', 'personal', 'short'] as const;
export type BroadcastTemplate = (typeof BROADCAST_TEMPLATES)[number];
export const BROADCAST_TEMPLATE_VERSION = 1;
export const MAX_BROADCAST_SEGMENTS = 4;
export const BROADCAST_TEMPLATE_LABELS = {
  urgent: 'Direct & Urgent', personal: 'Polite & Personal', short: 'Short & Clear',
};

const bodies = {
  bangladesh: {
    urgent: 'জরুরি ভিত্তিতে {blood_group} রক্ত প্রয়োজন। হাসপাতাল: {hospital_location} রক্ত দিতে পারলে অনুগ্রহ করে কল করুন: {contact_number} — BloodNet',
    personal: 'একজন রোগীর জন্য এখনই {blood_group} রক্ত লাগবে। লোকেশন: {hospital_location} আপনার পক্ষে সম্ভব হলে একটু কল করুন: {contact_number} (BloodNet)',
    short: 'জরুরি {blood_group} রক্ত চাই। স্থান: {hospital_location} যোগাযোগ: {contact_number} দয়া করে কল দিয়ে সাহায্য করুন। - BloodNet',
  },
  english: {
    urgent: 'Urgent: {blood_group} blood donor needed at {hospital_location}. If you can donate, call {contact_number}. - BloodNet',
    personal: 'A patient needs a {blood_group} blood donor at {hospital_location}. If you can help, please call {contact_number}. - BloodNet',
    short: 'Urgent: {blood_group} donor needed at {hospital_location}. Please call {contact_number} if you can help. - BloodNet',
  },
};

export function broadcastMessage(region: string, template: BroadcastTemplate, group: string, hospital: string, phone: string) {
  const values = { blood_group: group, hospital_location: hospital, contact_number: phone };
  return bodies[region === 'bangladesh' ? 'bangladesh' : 'english'][template]
    .replace(/\{(blood_group|hospital_location|contact_number)\}/g, (_, key: keyof typeof values) => values[key]);
}

export function validHospitalText(text: string) {
  return text.length >= 5 && text.length <= 100 &&
    /^[\p{L}\p{M}\p{N} .,'’&()/+-]+$/u.test(text) && !/https?|www\.|\p{N}{5,}/iu.test(text);
}

export function broadcastSegments(message: string) { return smsSegments(message); }
