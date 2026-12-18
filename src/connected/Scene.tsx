import { Walkthrough } from './Walkthrough';
import { useState, useRef, useLayoutEffect } from 'react';
import { gsap } from 'gsap';
import {
  ArrowRight,
  HeartPulse,
  Building,
  Leaf,
  Radio,
  Sun,
  Hexagon,
  Hospital,
  Microscope,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import type { Deck } from './catalog';
import { areas, districts, districtName } from './areas';
const AreaMap = dynamic(() => import('./AreaMap'), { ssr: false });
export default function Scene({
  scene,
  slug,
  deck,
  bn,
  lite,
  staticMotion,
  chapterId,
}: {
  scene: string;
  slug: string;
  deck: Deck;
  bn: boolean;
  lite: boolean;
  chapterId: number;
  staticMotion: boolean;
}) {
  const t = (en: string, b: string) => (bn ? b : en);
  const [choice, pick] = useState<Record<string, number>>({});
  const val = (key: string, fallback = 0) => choice[key] ?? fallback;
  const change = (key: string, n: number) => pick((prev) => ({ ...prev, [key]: n }));
  const select = (id: string, title: string, values: string[], fallback = 0) => (
    <label>
      {title}
      <select value={val(id, fallback)} onChange={(e) => change(id, +e.target.value)}>
        {values.map((v, i) => (
          <option key={i} value={i}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  const tabs = (key: string, values: string[], fallback = 0) => (
    <div className="row">
      {values.map((v, i) => (
        <button key={i} aria-pressed={val(key, fallback) === i} onClick={() => change(key, i)}>
          {v}
        </button>
      ))}
    </div>
  );
  const [weights, adjust] = useState([30, 25, 15, 15, 10, 5]);
  const [district, locate] = useState(districts.find((d) => d[1] === 'Dhaka')?.[0] || districts[0][0]);
  const cities = bn ? ['ঢাকা', 'কুমিল্লা', 'চট্টগ্রাম'] : ['Dhaka', 'Cumilla', 'Chattogram'];
  const city = select('city', t('Location', 'এলাকা'), cities);
  const hospital = slug === 'hospitals';
  const number = (n: number) => n.toLocaleString(bn ? 'bn-BD' : 'en-US');
  const people = bn ? ['রিয়া', 'অনু', 'শাহিন'] : ['Ria', 'Anu', 'Shahin'];
  const sample = t('Interactive example · Fictional data', 'নমুনা প্রদর্শনী · কাল্পনিক তথ্য');

  const surface = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (staticMotion || !surface.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      const bars = surface.current?.querySelectorAll('.comparison .bar, .ribbon');
      if (bars?.length)
        gsap.fromTo(
          bars,
          { scaleX: 0, transformOrigin: 'left' },
          { scaleX: 1, ease: 'power3.out', duration: 0.6, stagger: 0.045 },
        );
      const delivery = surface.current?.querySelector('.delivery');
      if (delivery) gsap.fromTo(delivery, { y: -12, opacity: 0.2 }, { y: 0, opacity: 1, duration: 0.36 });
    }, surface);
    return () => ctx.revert();
  }, [chapterId, choice.visit, choice.period, bn, staticMotion, choice['view' + chapterId]]);
  function content() {
    if (scene === 'end')
      return (
        <>
          <HeartPulse size={64} />
          <h2>{t('What could we achieve together?', 'আমরা একসঙ্গে কী অর্জন করতে পারি?')}</h2>
        </>
      );
    if (scene === 'stats')
      return deck.stats ? (
        <>
          {[
            t('Active individual listings', 'সক্রিয় ব্যক্তিগত তালিকা'),
            t('Community organizations', 'সামাজিক সংগঠন'),
            t('Countries represented', 'দেশ'),
            t('Cities represented', 'শহর'),
          ].map((v, i) => (
            <div className="panel" key={i}>
              <h3>{deck.stats![i].toLocaleString(bn ? 'bn' : 'en')}</h3>
              {v}
            </div>
          ))}
          <small>
            {t(
              'Registered and imported listings marked active. Confirm availability directly. Coverage includes organ entries.',
              'সক্রিয় নিবন্ধিত ও আমদানিকৃত তালিকা। প্রাপ্যতা সরাসরি যাচাই করুন। পরিধিতে অঙ্গদানের তথ্যও রয়েছে।',
            )}{' '}
            {new Date(deck.stats[4]).toLocaleString(bn ? 'bn' : 'en')}
          </small>
        </>
      ) : (
        t('Directory totals unavailable', 'পরিসংখ্যান পাওয়া যায়নি')
      );
    if (['budget', 'allocation', 'spending'].includes(scene)) {
      const amounts = [10000, 25000, 50000, 100000],
        budget = amounts[val('fund', 2)];
      return (
        <>
          {select(
            'fund',
            t('Proposed budget (USD)', 'প্রস্তাবিত বাজেট (ডলার)'),
            amounts.map((n) => '$' + number(n)),
            2,
          )}
          <div className="panel allocation">
            <div className="ribbon" aria-hidden="true">
              {weights.map((v, i) => (
                <span key={i} style={{ width: v + '%' }} />
              ))}
            </div>
            {scene === 'spending' &&
              tabs(
                'reportPhase',
                bn ? ['পরিকল্পনা', 'ব্যয়ের প্রমাণ', 'মূল্যায়ন'] : ['Plan', 'Receipts', 'Review'],
              )}
            {scene === 'spending' && (
              <strong>
                {
                  [
                    t('Agree on milestones before release.', 'অর্থ ছাড়ের আগে লক্ষ্য ঠিক করুন।'),
                    t('Link each cost to a receipt.', 'প্রতিটি ব্যয়ের রসিদ যুক্ত করুন।'),
                    t('Reconcile spending with approved amounts.', 'অনুমোদিত অর্থের সঙ্গে ব্যয় মিলিয়ে নিন।'),
                  ][val('reportPhase')]
                }
              </strong>
            )}
            {(bn
              ? ['প্রযুক্তি', 'সমাজ উন্নয়ন', 'নিরাপত্তা', 'সচেতনতা', 'মূল্যায়ন', 'জরুরি তহবিল']
              : ['Engineering', 'Community', 'Security', 'Awareness', 'Evaluation', 'Contingency']
            ).map((v, i) => (
              <label key={i}>
                <b>{v}</b> · {number(weights[i])}% <strong>${number((budget * weights[i]) / 100)}</strong>
                {scene === 'budget' && (
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={weights[i]}
                    onChange={(e) => {
                      const value = +e.target.value;
                      const next = weights.slice();
                      next[i] = value;
                      let left = 100 - value,
                        base = 100 - weights[i];
                      for (const j of weights.keys()) {
                        if (i === j) continue;
                        next[j] = base ? Math.round((left * weights[j]) / base) : left;
                        left -= next[j];
                        base -= weights[j];
                      }
                      adjust(next);
                    }}
                  />
                )}
              </label>
            ))}
          </div>
        </>
      );
    }
    if (scene === 'search') {
      const groups = ['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'];
      return (
        <>
          <div className="chooser">
            {city}
            {select('blood', t('Blood group', 'রক্তের গ্রুপ'), groups)}
          </div>
          <div className="panel">
            {people.map((name, i) => (
              <button key={i} onClick={() => change('contact', i)}>
                <HeartPulse /> {groups[val('blood')]} · {people[(i + val('city')) % 3]} ·{' '}
                {cities[val('city')]} <ArrowRight />
              </button>
            ))}
            {choice.contact !== undefined &&
              t(
                'Contact preview only. Confirm availability and check with the collecting service.',
                'যোগাযোগের নমুনা। প্রাপ্যতা ও সংগ্রহকারী প্রতিষ্ঠানের নির্দেশনা নিশ্চিত করুন।',
              )}
          </div>
        </>
      );
    }
    if (['map', 'incident', 'pilot'].includes(scene)) {
      const subset = areas.filter((a) => a.id.startsWith(district + '.'));
      const labels = bn
        ? ['ডেঙ্গু', 'বন্যা', 'দূষণ', 'বিকিরণ নিয়ে উদ্বেগ']
        : ['Dengue', 'Flooding', 'Contamination', 'Radiation concern'];
      const categoryKey = 'cat' + chapterId;
      const defaultCategory = chapterId === 11 ? 1 : 0;
      const counts = Object.fromEntries(
        areas.map((a, i) => [
          a.id,
          1 +
            ((i * 7 + val(categoryKey, defaultCategory) * 13) % 17) +
            (a.id.startsWith(district + '.') ? val('week', 1) * (val('step') >= 2 ? 21 : 26) : 0),
        ]),
      );
      const steps = bn
        ? ['জমা', 'পর্যালোচনা', 'একই ঘটনা যুক্ত', 'তদন্তে প্রেরণ', 'সমাধান']
        : ['Submitted', 'Reviewed', 'Duplicates linked', 'Referred', 'Resolved'];
      return (
        <>
          {tabs(categoryKey, labels, defaultCategory)}
          <select
            aria-label={t('District', 'জেলা')}
            value={district}
            onChange={(e) => locate(e.target.value)}
          >
            {districts.map(([id, name]) => (
              <option key={id} value={id}>
                {districtName(name, bn)}
              </option>
            ))}
          </select>
          {scene === 'pilot' && (
            <div className="panel">
              {select(
                'team',
                t('First reviewer', 'প্রথম পর্যালোচক'),
                bn ? ['এলাকার দল', 'জেলা সমন্বয়কারী'] : ['Local team', 'District coordinator'],
              )}
              {select(
                'target',
                t('Review target', 'পর্যালোচনার লক্ষ্য'),
                bn ? ['এক দিন', 'দুই দিন', 'তিন দিন'] : ['One day', 'Two days', 'Three days'],
              )}
              <strong>
                {districtName(districts.find((d) => d[0] === district)?.[1] || '', bn)} ·{' '}
                {number(val('target') + 1)} {t('day review target', 'দিনে পর্যালোচনার লক্ষ্য')}
              </strong>
            </div>
          )}
          {scene === 'incident' && (
            <div className="panel">
              {select('observation', t('Observation', 'পর্যবেক্ষণ'), [
                t('New local concern', 'নতুন স্থানীয় সমস্যা'),
                t('Repeated observation', 'বারবার দেখা গেছে'),
              ])}
              <button onClick={() => change('sent', 1 - val('sent'))}>
                {val('sent')
                  ? t('Review pending · Reset', 'পর্যালোচনাধীন · আবার শুরু')
                  : t('Simulate submission', 'নমুনা জমা দিন')}
              </button>
            </div>
          )}
          {scene === 'map' && (
            <>
              {tabs('week', bn ? ['আগের সপ্তাহ', 'এই সপ্তাহ'] : ['Previous week', 'This week'], 1)}
              <div className="panel">
                <AreaMap lite={lite} bn={bn} counts={counts} select={(id) => locate(id.slice(0, 11))} />
                <div className="row areaCounts">
                  {subset.slice(0, 3).map((a) => (
                    <span key={a.id}>
                      {a.label.split(',')[0]} · {number(counts[a.id])}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
          {scene === 'map' && (
            <button onClick={() => change('step', (val('step') + 1) % 5)}>
              {steps[val('step')]} <ArrowRight />
            </button>
          )}
          <small>{t('Simulated observations require investigation.', 'নমুনা পর্যবেক্ষণ যাচাই প্রয়োজন।')}</small>
        </>
      );
    }
    if (scene === 'doctor') {
      const visit = val('visit', chapterId === 7 ? 4 : chapterId === 6 ? 2 : 0);
      const steps = bn
        ? [
            'পরিচয় নিশ্চিত',
            'সাক্ষাৎ অনুমোদন',
            'রিপোর্টের অনুমতি',
            'প্রেসক্রিপশন লেখা',
            'অনুমোদন ও প্রেরণ',
            'পুনরায় দেখুন',
          ]
        : [
            'Confirm identity',
            'Authorize visit',
            'Grant report access',
            'Write prescription',
            'Authorize and send',
            'Replay',
          ];
      return (
        <>
          <div className="panel">
            <h3>Prescribe.site</h3>
            {t('Verified doctor · Approved practice', 'যাচাইকৃত চিকিৎসক · অনুমোদিত কর্মস্থল')}
            <strong>{t('Patient ID', 'রোগী আইডি')} · DEMO</strong>
            <progress max={5} value={visit} aria-label={t('Visit progress', 'সাক্ষাতের অগ্রগতি')} />
            <span>
              {
                [
                  t('Confirm the patient in person.', 'সরাসরি রোগীর পরিচয় নিশ্চিত করুন।'),
                  t('Choose the verified practice for this visit.', 'সাক্ষাতের জন্য যাচাইকৃত কর্মস্থল বেছে নিন।'),
                  t('Request a one-visit grant to view reports.', 'এক সাক্ষাতের জন্য রিপোর্ট দেখার অনুমতি নিন।'),
                  t(
                    'Authorized for this visit only · Four hours maximum',
                    'শুধু এই সাক্ষাতের জন্য · সর্বোচ্চ চার ঘণ্টা',
                  ),
                  t(
                    'Review the draft and patient identity before signing.',
                    'স্বাক্ষরের আগে খসড়া ও রোগীর পরিচয় যাচাই করুন।',
                  ),
                  t('Signed and delivered to the demo profile.', 'স্বাক্ষরিত প্রেসক্রিপশন নমুনা প্রোফাইলে পৌঁছেছে।'),
                ][visit]
              }
            </span>
            <button onClick={() => change('visit', (visit + 1) % 6)}>
              {steps[visit]} <ArrowRight />
            </button>
          </div>
          <div className="panel">
            <h3>BloodNet</h3>
            <div aria-live="polite" className="delivery">
              {visit >= 5
                ? t(
                    'New prescription · Secure email link delivered',
                    'নতুন প্রেসক্রিপশন · নিরাপদ লিংক পাঠানো হয়েছে',
                  )
                : visit >= 3
                  ? t('History access recorded', 'নথিতে প্রবেশের তথ্য সংরক্ষিত')
                  : t('Private timeline', 'ব্যক্তিগত টাইমলাইন')}
            </div>
          </div>
        </>
      );
    }
    if (scene === 'sms' || scene === 'drive') {
      const sms = scene === 'sms';
      return (
        <>
          {city}
          <label>
            {sms
              ? t('Proposed fund (BDT)', 'প্রস্তাবিত তহবিল (টাকা)')
              : t('Voluntary sign-ups', 'স্বেচ্ছা নিবন্ধন')}
            <input
              type="range"
              min={1}
              max={100}
              value={val(scene, 40)}
              onChange={(e) => change(scene, +e.target.value)}
            />
          </label>
          <h2>
            {sms ? '৳' + number(val(scene, 40) * 35) + ' ÷ ৳' + number(35) + ' = ' : ''}
            {number(val(scene, 40))}{' '}
            {sms ? t('requests at the sample rate', 'নমুনা দরে অনুরোধ') : t('participants', 'অংশগ্রহণকারী')}
          </h2>
        </>
      );
    }
    if (
      ['brand', 'campaign', 'city', 'mobile', 'profile', 'services', 'report', 'packages'].includes(scene) &&
      slug !== 'fundraising'
    ) {
      const brands = deck.brands ?? [];
      const names = brands.map((b) => b.name);
      const brand = brands[val('brand')];
      const plan = val('package', hospital ? 1 : 0);
      if (!brand) return null;
      const Icon = [Building, Radio, Leaf, Sun, Hospital, Microscope, HeartPulse, Hexagon][
        (val('brand') + (hospital ? 4 : 0)) % 8
      ];
      const view = ['brand', 'city', 'profile', 'campaign', 'mobile', 'report', 'services'];
      const viewKey = 'view' + chapterId;
      const viewName = view[val(viewKey, view.indexOf(scene))];
      const packages = deck.packages ?? [];
      if (scene === 'packages')
        return (
          <>
            <strong>
              {hospital
                ? t('Proposed monthly fees', 'প্রস্তাবিত মাসিক ফি')
                : t('Campaign fee or annual contribution', 'ক্যাম্পেইন ফি বা বার্ষিক অবদান')}
            </strong>
            {packages.map(([en, bd, amount], i) => (
              <button key={i} aria-pressed={plan === i} onClick={() => change('package', i)}>
                {bn ? bd : en} · {bn ? amount.replace(/[0-9]/g, (d) => number(+d)) : amount}
              </button>
            ))}
            <div className="panel" aria-live="polite">
              {
                (hospital
                  ? [
                      t(
                        'Reviewed location and service details. Verification is independent of payment.',
                        'এলাকা ও সেবার তথ্য পর্যালোচনা করা হয়। যাচাইয়ের সঙ্গে অর্থ প্রদানের সম্পর্ক নেই।',
                      ),
                      t(
                        'One branch profile and a local sponsored feature.',
                        'একটি শাখার পরিচিতি ও স্থানীয় স্পনসরকৃত প্রচার।',
                      ),
                      t(
                        'A detailed institutional profile, campaign tools and reports.',
                        'বিস্তারিত প্রাতিষ্ঠানিক পরিচিতি, প্রচার ও প্রতিবেদন।',
                      ),
                      t(
                        'Multiple branches and placements with a tailored reporting plan.',
                        'একাধিক শাখা ও প্রচারের স্থান এবং প্রয়োজনভিত্তিক প্রতিবেদন।',
                      ),
                    ]
                  : [
                      t(
                        'One campaign with acknowledgement and a closing report.',
                        'একটি প্রচার, সহযোগিতার স্বীকৃতি ও সমাপ্তি প্রতিবেদন।',
                      ),
                      t(
                        'Selected placements with periodic reports over one year.',
                        'এক বছরের জন্য নির্বাচিত স্থানে প্রচার ও নিয়মিত প্রতিবেদন।',
                      ),
                      t(
                        'One year of category campaigns. Exclusivity requires a written agreement.',
                        'এক বছরের বিষয়ভিত্তিক প্রচার। একচেটিয়া অধিকারের জন্য লিখিত চুক্তি প্রয়োজন।',
                      ),
                      t(
                        'National campaigns and tailored annual reporting.',
                        'জাতীয় পর্যায়ে প্রচার ও প্রয়োজনভিত্তিক বার্ষিক প্রতিবেদন।',
                      ),
                      t(
                        'Negotiate long-term participation, funding and recognition.',
                        'দীর্ঘমেয়াদি অংশগ্রহণ, অর্থায়ন ও স্বীকৃতি নিয়ে আলোচনা করুন।',
                      ),
                    ])[plan]
              }
            </div>
          </>
        );
      const campaigns = bn
        ? ['সচেতনতা', 'যোগাযোগ', 'প্রযুক্তি', 'সমাজ উন্নয়ন']
        : ['Awareness', 'Communication', 'Technology', 'Community'];
      if (deck.brand) campaigns.push(deck.brand.campaign);
      const chosenCampaign = val('campaign', val('contribution', deck.brand ? campaigns.length - 1 : 0));
      return (
        <>
          <div className="chooser">
            {select('brand', hospital ? t('Institution', 'প্রতিষ্ঠান') : t('Brand', 'ব্র্যান্ড'), names)}
            {city}
            {select(
              'package',
              t('Partnership', 'অংশীদারত্ব'),
              packages.map((p) => p[Number(bn)]),
              plan,
            )}
            {select('campaign', t('Campaign', 'প্রচার'), campaigns, chosenCampaign)}
          </div>
          {tabs(
            viewKey,
            bn
              ? ['হোম', 'শহর', 'পরিচিতি', 'প্রচার', 'মোবাইল', 'ফলাফল', 'সেবা']
              : ['Home', 'City', 'Profile', 'Campaign', 'Mobile', 'Results', 'Services'],
            view.indexOf(scene),
          )}
          <div key={viewName} className={'panel mock ' + (viewName === 'mobile' ? 'phone' : '')}>
            {['brand', 'mobile'].includes(viewName) && (
              <>
                <strong>BloodNet</strong>
                <div>
                  {t('Find donors', 'রক্তদাতা খুঁজুন')} · O+ · {cities[val('city')]}
                </div>
              </>
            )}
            {viewName === 'city' && (
              <b>
                {t('Healthcare and community support in ', 'এলাকার সেবা ও সহায়তা · ')}
                {cities[val('city')]}
              </b>
            )}
            {!lite && viewName !== 'report' && (
              <img
                className="brandPhoto"
                alt=""
                src={
                  '/exhibition/' +
                  (hospital
                    ? ['clinic', 'ward', 'reception'][val('brand') % 3]
                    : viewName === 'campaign'
                      ? 'volunteer'
                      : 'team') +
                  '.webp'
                }
              />
            )}
            <small>
              {hospital && !plan ? t('Directory preview', 'ডিরেক্টরির নমুনা') : t('Sponsored', 'স্পনসরকৃত')} ·{' '}
              {packages[plan][Number(bn)]} · {cities[val('city')]}
            </small>
            <h3 className="identity">
              <span style={{ color: brand.color }}>
                <Icon size={32} />
              </span>
              {brand.name}
            </h3>
            {viewName === 'report' ? (
              metrics()
            ) : viewName === 'services' && hospital ? (
              <>
                {tabs(
                  'department',
                  bn ? ['বহির্বিভাগ', 'পরীক্ষা', 'সুবিধা'] : ['Doctors', 'Diagnostics', 'Facilities'],
                )}
                <b>
                  {
                    [
                      t(
                        'Dr Ria · Outpatient clinic · 9 am–5 pm',
                        'ডা. রিয়া · বহির্বিভাগ · সকাল ৯টা–বিকেল ৫টা',
                      ),
                      t('Sample collection · CBC · 8 am–2 pm', 'নমুনা সংগ্রহ · সিবিসি · সকাল ৮টা–দুপুর ২টা'),
                      t(
                        'Ground floor reception · Wheelchair access',
                        'নিচতলায় অভ্যর্থনা · হুইলচেয়ার প্রবেশের সুবিধা',
                      ),
                    ][val('department')]
                  }
                </b>
                <button onClick={() => change('contactPreview', 1 - val('contactPreview'))}>
                  {val('contactPreview')
                    ? t('Reception preview · No call placed', 'অভ্যর্থনার নমুনা · কল করা হয়নি')
                    : t('Contact reception', 'অভ্যর্থনায় যোগাযোগ')}
                </button>
              </>
            ) : (
              <>
                {viewName === 'profile' ? (
                  hospital ? (
                    t(
                      'Outpatient care and diagnostics · 9 am–5 pm · Main reception',
                      'বহির্বিভাগ ও পরীক্ষা · সকাল ৯টা–বিকেল ৫টা · প্রধান অভ্যর্থনা',
                    )
                  ) : (
                    t('Community partner · Volunteer outreach', 'সামাজিক অংশীদার · স্বেচ্ছাসেবা')
                  )
                ) : viewName === 'campaign' ? (
                  <>
                    <b>
                      {campaigns[chosenCampaign]} · {cities[val('city')]}
                    </b>
                    {select(
                      'audience',
                      t('Audience', 'অংশগ্রহণকারী'),
                      bn
                        ? ['শিক্ষার্থী', 'কর্মী', 'স্থানীয় পরিবার']
                        : ['Students', 'Employees', 'Local families'],
                    )}
                    <span>
                      {t('Approval owner', 'অনুমোদনের দায়িত্বে')} ·{' '}
                      {hospital
                        ? t('Branch coordinator', 'শাখা সমন্বয়কারী')
                        : t('Campaign lead', 'ক্যাম্পেইন সমন্বয়কারী')}
                    </span>
                  </>
                ) : (
                  campaigns[chosenCampaign]
                )}
                <button onClick={() => change(viewKey, viewName === 'profile' ? (hospital ? 6 : 5) : 2)}>
                  {viewName === 'profile'
                    ? hospital
                      ? t('Explore services', 'সেবা দেখুন')
                      : t('View results', 'ফলাফল দেখুন')
                    : t('View profile', 'পরিচিতি দেখুন')}
                </button>
              </>
            )}
          </div>
        </>
      );
    }
    if (scene === 'report') return <div className="panel">{metrics()}</div>;
    const key = scene;
    return (
      <Walkthrough
        scene={scene}
        bn={bn}
        lite={lite}
        staticMotion={staticMotion}
        selected={val(key)}
        city={cities[val('city')]}
        pick={(n) => change(key, n)}
      />
    );
  }
  function metrics() {
    const grant = slug === 'fundraising';
    const measures = hospital
      ? [
          [t('Profile visits', 'প্রোফাইল দেখা'), 640, 800],
          [t('Contact actions', 'যোগাযোগের উদ্যোগ'), 78, 120],
          [t('Campaign interactions', 'প্রচারে অংশগ্রহণ'), 96, 160],
        ]
      : grant
        ? [
            [t('Completed sign-ups', 'সম্পন্ন নিবন্ধন'), 230, 300],
            [t('Completed checks', 'সম্পন্ন পরীক্ষা'), 198, 200],
            [t('Training sessions', 'প্রশিক্ষণ অধিবেশন'), 6, 8],
          ]
        : [
            [t('Viewable impressions', 'দৃশ্যমান প্রদর্শন'), 1400, 2000],
            [t('Participants', 'অংশগ্রহণকারী'), 92, 120],
            [t('Funded requests', 'অর্থায়িত অনুরোধ'), 30, 50],
            [t('Spent (BDT)', 'ব্যয় (টাকা)'), 1050, 1750],
          ];
    const period = val('period');
    return (
      <>
        {tabs('period', bn ? ['প্রথম মাস', 'দ্বিতীয় মাস'] : ['Month 1', 'Month 2'])}
        <small>{t('Illustrative totals / planning targets', 'নমুনা হিসাব / পরিকল্পিত লক্ষ্য')}</small>
        {measures.map(([name, value, max], i) => {
          const total =
            +value + period * (grant ? [54, 1, 1] : hospital ? [82, 25, 16] : [320, 17, 9, 315])[i];
          return (
            <div className="comparison" key={i}>
              <b>{name}</b>
              <span>
                {number(total)} / {number(+max)}
              </span>
              <div>
                <i className="bar" style={{ width: (100 * total) / +max + '%' }} />
              </div>
            </div>
          );
        })}
      </>
    );
  }
  return (
    <section ref={surface} className="demo" data-scene={scene}>
      {scene !== 'stats' && scene !== 'end' && <small>{sample}</small>}
      {content()}
    </section>
  );
}
