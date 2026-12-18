import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  HeartPulse,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';

type Props = {
  scene: string;
  bn: boolean;
  lite: boolean;
  staticMotion: boolean;
  selected: number;
  pick: (index: number) => void;
  city: string;
};

export function Walkthrough({ scene, bn, lite, staticMotion, selected, pick, city }: Props) {
  const t = (en: string, bd: string) => (bn ? bd : en);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (staticMotion || matchMedia('(prefers-reduced-motion: reduce)').matches || !root.current) return;
    const ctx = gsap.context(() => {
      const detail = root.current?.querySelector('.reveal');
      if (detail) gsap.from(detail, { y: 10, opacity: 0.25, duration: 0.34, ease: 'power2.out' });
      const path = root.current?.querySelector<SVGPathElement>('.pulsepath');
      if (path) {
        const length = path.getTotalLength();
        gsap.fromTo(
          path,
          { strokeDasharray: length, strokeDashoffset: length },
          { strokeDashoffset: 0, duration: 0.9, ease: 'power2.inOut' },
        );
      }
    }, root);
    return () => ctx.revert();
  }, [selected, scene, bn, lite, staticMotion]);
  if (scene === 'network') {
    const levels = bn
      ? ['পরিবার', 'এলাকার তালিকা', 'স্বেচ্ছাসেবী']
      : ['Family', 'Local directory', 'Volunteer'];
    return (
      <div className="connection" ref={root}>
        {!lite && <img alt="" src="/exhibition/volunteer.webp" />}
        <svg viewBox="0 0 420 76" aria-hidden="true">
          <path
            className="pulsepath"
            d="M28 39H110L124 20L140 67L158 9L175 39H283L297 20L313 67L331 9L348 39H392"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {[28, 210, 392].map((cx, i) => (
            <circle key={cx} cx={cx} cy="39" r={i === selected ? 12 : 7} fill="currentColor" />
          ))}
        </svg>
        <div className="row">
          {levels.map((name, i) => (
            <button key={i} aria-pressed={i === selected} onClick={() => pick(i)}>
              {name}
            </button>
          ))}
        </div>
        <strong className="reveal">
          {
            [
              t('A family looks for an O+ donor in Dhaka.', 'ঢাকায় একটি পরিবার ও পজিটিভ রক্তদাতা খুঁজছে।'),
              t('They filter local listings by group and area.', 'তারা গ্রুপ ও এলাকা অনুযায়ী তালিকা খুঁজে দেখে।'),
              t(
                'A volunteer can confirm whether they can help.',
                'একজন স্বেচ্ছাসেবী জানান তিনি সাহায্য করতে পারবেন কি না।',
              ),
            ][selected]
          }
        </strong>
      </div>
    );
  }
  if (scene === 'available')
    return (
      <div className="panel" ref={root}>
        <h3>O+ · {t('Anu', 'অনু')}</h3>
        <button
          role="switch"
          aria-checked={!!selected}
          className="availability"
          onClick={() => pick(1 - selected)}
        >
          {selected ? t('Available', 'প্রস্তুত') : t('Unavailable', 'অনুপলব্ধ')}
          <i />
        </button>
        <div className="reveal">
          <strong>{t('Directory preview', 'তালিকার নমুনা')}</strong>
          <p>
            {selected
              ? t('Anu appears in active results.', 'সক্রিয় তালিকায় অনুর নাম দেখা যাচ্ছে।')
              : t('Anu is hidden from active results.', 'অনুর নাম সক্রিয় তালিকায় নেই।')}
          </p>
        </div>
      </div>
    );
  const steps: Record<string, string[][]> = {
    phone: [
      [
        'Discover',
        'অনুসন্ধান',
        'O+ · ' + city + ' · View nearby listings',
        'O+ · ' + city + ' · কাছের তালিকা দেখুন',
      ],
      [
        'Alerts',
        'বার্তা',
        'Choose which requests you want to hear about.',
        'কোন অনুরোধের বার্তা চান তা বেছে নিন।',
      ],
      [
        'Medical',
        'চিকিৎসা',
        'Open your private reports and prescriptions.',
        'ব্যক্তিগত রিপোর্ট ও প্রেসক্রিপশন দেখুন।',
      ],
      [
        'Community',
        'সমাজ',
        'Find volunteer groups or report a concern.',
        'স্বেচ্ছাসেবী দল খুঁজুন বা সমস্যা জানান।',
      ],
      [
        'Account',
        'অ্যাকাউন্ট',
        'Update availability and location preferences.',
        'প্রাপ্যতা ও পছন্দের এলাকা বদলান।',
      ],
    ],
    timeline: [
      [
        '12 Jan · Report',
        '১২ জানুয়ারি · রিপোর্ট',
        'Lab report saved privately. Filter by date to find it again.',
        'পরীক্ষার রিপোর্ট ব্যক্তিগতভাবে সংরক্ষিত। তারিখ দিয়ে আবার খুঁজুন।',
      ],
      [
        '21 Jan · Prescription',
        '২১ জানুয়ারি · প্রেসক্রিপশন',
        'Visit summary and prescription stored together.',
        'সাক্ষাতের বিবরণ ও প্রেসক্রিপশন একসঙ্গে সংরক্ষিত।',
      ],
      [
        '14 Feb · Follow-up',
        '১৪ ফেব্রুয়ারি · পরবর্তী সাক্ষাৎ',
        'Compare your previous documents before the next visit.',
        'পরবর্তী সাক্ষাতের আগে আগের নথি মিলিয়ে দেখুন।',
      ],
    ],
    community: [
      [
        'Dhaka · Volunteer network',
        'ঢাকা · স্বেচ্ছাসেবী দল',
        'Check the group’s service area and confirm the contact person.',
        'দলটির কাজের এলাকা ও যোগাযোগের ব্যক্তি যাচাই করুন।',
      ],
      [
        'Cumilla · Student drive',
        'কুমিল্লা · শিক্ষার্থী উদ্যোগ',
        'Ask organizers to confirm the venue and collection team.',
        'আয়োজকদের কাছে স্থান ও রক্ত সংগ্রহকারী দলের তথ্য নিশ্চিত করুন।',
      ],
    ],
    guides: [
      [
        'Safe contact',
        'নিরাপদ যোগাযোগ',
        'Verify the meeting place with the collecting facility.',
        'রক্ত সংগ্রহকারী প্রতিষ্ঠানের সঙ্গে দেখা করার স্থান যাচাই করুন।',
      ],
      [
        'Organ pledges',
        'অঙ্গদানের অঙ্গীকার',
        'A pledge records willingness. Authorized services coordinate the next steps.',
        'অঙ্গীকারে আগ্রহ নথিভুক্ত হয়। অনুমোদিত সেবা পরবর্তী ধাপ সমন্বয় করে।',
      ],
      [
        'Report a listing',
        'অভিযোগ জানান',
        'Flag misleading information for moderator review.',
        'বিভ্রান্তিকর তথ্য পর্যালোচনার জন্য জানান।',
      ],
    ],
    stock: [
      [
        'Branch A',
        'শাখা ক',
        '12 units · Expiry Sep 2027 · Reviewed today',
        '১২ ইউনিট · মেয়াদ সেপ্টেম্বর ২০২৭ · আজ যাচাই হয়েছে',
      ],
      [
        'Branch B',
        'শাখা খ',
        '3 units · Expiry Feb 2027 · Confirm the last count',
        '৩ ইউনিট · মেয়াদ ফেব্রুয়ারি ২০২৭ · সর্বশেষ হিসাব যাচাই করুন',
      ],
    ],
    audit: [
      [
        'Visit opened',
        'সাক্ষাৎ শুরু',
        'The assigned doctor confirms identity and permission.',
        'দায়িত্বপ্রাপ্ত চিকিৎসক পরিচয় ও অনুমতি নিশ্চিত করেন।',
      ],
      [
        'Consent recorded',
        'সম্মতি নথিভুক্ত',
        'The patient grants access to reports for one visit.',
        'রোগী একবারের জন্য রিপোর্ট দেখার অনুমতি দেন।',
      ],
      [
        'Report opened',
        'রিপোর্ট দেখা হয়েছে',
        'The patient can review who opened the record.',
        'রোগী দেখতে পান কে নথি খুলেছেন।',
      ],
      [
        'Access expired',
        'প্রবেশের মেয়াদ শেষ',
        'Further access requires a new authorized visit.',
        'আবার দেখতে নতুন অনুমোদিত সাক্ষাৎ প্রয়োজন।',
      ],
    ],
    referral: [
      [
        'Area review',
        'এলাকা পর্যালোচনা',
        'Check the signal and link matching observations.',
        'সংকেতটি যাচাই করে একই ঘটনার তথ্য যুক্ত করুন।',
      ],
      [
        'Approved referral',
        'অনুমোদিত প্রেরণ',
        'Identify the receiving agency and authorized data fields.',
        'তথ্য গ্রহণকারী সংস্থা ও অনুমোদিত তথ্য নির্ধারণ করুন।',
      ],
      [
        'Agency follow-up',
        'সংস্থার পর্যালোচনা',
        'Record a reference and await an official response.',
        'সূত্র নথিভুক্ত করে সরকারি উত্তরের অপেক্ষা করুন।',
      ],
    ],
    roadmap: [
      [
        'Local partner',
        'স্থানীয় সহযোগী',
        'Identify a responsible local organization.',
        'দায়িত্বশীল স্থানীয় সংগঠন বেছে নিন।',
      ],
      [
        'Language review',
        'ভাষা যাচাই',
        'Ask local reviewers to check the search terms and guidance.',
        'স্থানীয়দের দিয়ে অনুসন্ধানের শব্দ ও নির্দেশনা যাচাই করান।',
      ],
      [
        'Pilot',
        'পাইলট',
        'Test a single location with a measured baseline.',
        'একটি এলাকায় প্রাথমিক তথ্য নিয়ে পরীক্ষা করুন।',
      ],
      [
        'Evaluation',
        'মূল্যায়ন',
        'Review reliability, coverage and feedback before expansion.',
        'সম্প্রসারণের আগে নির্ভরযোগ্যতা, পরিধি ও মতামত পর্যালোচনা করুন।',
      ],
    ],
    gaps: [
      [
        'Infrastructure',
        'অবকাঠামো',
        'Measure page load times on low bandwidth.',
        'ধীর সংযোগে পেজ খুলতে সময় মাপুন।',
      ],
      [
        'Awareness',
        'সচেতনতা',
        'Ask local organizations which groups remain hard to reach.',
        'কোন গোষ্ঠীর কাছে পৌঁছানো কঠিন তা স্থানীয়দের কাছে জানুন।',
      ],
      [
        'Participation',
        'অংশগ্রহণ',
        'Review current local coverage and volunteer capacity.',
        'এলাকার পরিধি ও স্বেচ্ছাসেবীদের সক্ষমতা দেখুন।',
      ],
    ],
    contribution: [
      [
        'Awareness',
        'সচেতনতা',
        'Support an educational campaign with a local volunteer group.',
        'স্থানীয় স্বেচ্ছাসেবীদের সঙ্গে শিক্ষামূলক প্রচারে সহযোগিতা করুন।',
      ],
      [
        'Communication',
        'যোগাযোগ',
        'Cover approved communication costs within a fixed budget.',
        'নির্দিষ্ট বাজেটে অনুমোদিত যোগাযোগ ব্যয় বহন করুন।',
      ],
      [
        'Technology',
        'প্রযুক্তি',
        'Help fund reliable hosting and accessibility testing.',
        'নির্ভরযোগ্য হোস্টিং ও ব্যবহারযোগ্যতা পরীক্ষায় সহায়তা করুন।',
      ],
      [
        'Community',
        'সমাজ উন্নয়ন',
        'Support local training and voluntary donor registration.',
        'স্থানীয় প্রশিক্ষণ ও স্বেচ্ছায় রক্তদাতা নিবন্ধনে সহায়তা করুন।',
      ],
    ],
  };
  const items = steps[scene],
    index = selected % items.length;
  const icons: Record<string, typeof Search> = {
    audit: ShieldCheck,
    timeline: CalendarDays,
    community: Users,
    guides: BookOpen,
    roadmap: MapPin,
    referral: MessageCircle,
    gaps: Search,
    contribution: Wallet,
    stock: HeartPulse,
  };
  const Image = icons[scene] || [Search, MessageCircle, LockKeyhole, Users, HeartPulse][index];
  return (
    <div ref={root} className={'panel walkthrough ' + (scene === 'phone' ? 'phone' : '')}>
      <div className="reveal">
        <Image size={32} />
        <h3>{items[index][Number(bn)]}</h3>
        <p>{items[index][2 + Number(bn)]}</p>
        {scene === 'stock' && <progress max={15} value={index === 0 ? 12 : 3} />}
      </div>
      <div className="row">
        {items.map((row, i) => (
          <button aria-pressed={index === i} key={i} onClick={() => pick(i)}>
            {index === i ? <Check size={16} /> : <ArrowRight size={16} />}
            {row[Number(bn)]}
          </button>
        ))}
      </div>
    </div>
  );
}
