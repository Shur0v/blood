export const catalog = [
  [
    'corporate',
    'Corporate partnerships',
    'কর্পোরেট অংশীদারত্ব',
    '12–15',
    'Explore sponsorship',
    'স্পনসরশিপ দেখুন',
  ],
  [
    'government',
    'Government collaboration',
    'সরকারি সহযোগিতা',
    '18–22',
    'Explore public impact',
    'সামাজিক প্রভাব দেখুন',
  ],
  [
    'hospitals',
    'Hospitals & healthcare',
    'হাসপাতাল ও স্বাস্থ্যসেবা',
    '12–15',
    'Preview local discovery',
    'স্থানীয় সেবা দেখুন',
  ],
  [
    'fundraising',
    'International fundraising',
    'আন্তর্জাতিক তহবিল',
    '10–14',
    'Plan a grant',
    'অনুদানের পরিকল্পনা',
  ],
  ['overview', 'Discover BloodNet', 'ব্লাডনেট পরিচিতি', '5–7', 'Open free overview', 'বিনামূল্যে দেখুন'],
].map(([slug, en, bn, time, cta, action]) => ({
  slug,
  en,
  bn,
  time,
  cta,
  action,
  restricted: slug !== 'overview',
}));
export type Chapter = {
  title: string;
  body: string;
  bn: string;
  detail: string;
  notes: string;
  notesBn: string;
  visible: boolean;
  scene: string;
  animation?: 'rise' | 'fade' | 'static';
  source?: string;
  picture?: string;
};
export type Deck = {
  brands?: { name: string; color: string }[];
  packages?: string[][];
  chapters: Chapter[];
  stats: [number, number, number, number, string] | null;
  brand?: { name: string; color: string; campaign: string };
};
