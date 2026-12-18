'use client';
import { useState, useEffect, useRef } from 'react';
import {
  Droplet,
  Building2,
  Landmark,
  Hospital,
  Globe2,
  HeartHandshake,
  ArrowUpRight,
  LockKeyhole,
  Maximize,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  NotebookText,
  List,
  LogOut,
} from 'lucide-react';
import { gsap } from 'gsap';
import { useLayoutEffect } from 'react';

import { catalog, Deck } from './catalog';
import Scene from './Scene';

export default function Portal({
  slug,
  bangla = false,
  light = false,
}: {
  slug?: string;
  bangla?: boolean;
  light?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const entry = catalog.find((d) => d.slug === slug);
  const [bn, lang] = useState(bangla),
    [deck, set] = useState<Deck>(),
    [message, error] = useState(''),
    [index, go] = useState(0),
    [notes, toggle] = useState(false),
    [menu, list] = useState(false),
    [epoch, reset] = useState(0),
    [lite, save] = useState(light);
  const track = useRef<HTMLDivElement>(null);
  // Keep the server and initial hydration static until the device preference is known.
  const [motionOff, setMotionOff] = useState(true);
  useLayoutEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setMotionOff(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  const reduced = motionOff || lite;
  const t = (en: string, b: string) => (bn ? b : en);
  const chapters = deck?.chapters.filter((c) => c.visible) ?? [],
    current = chapters[index];
  async function load() {
    try {
      const res = await fetch('/api/presentations/' + slug + location.search, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        set(undefined);
        error(res.status === 401 ? 'login' : data.error);
        return false;
      }
      set(data);
      error('');
    } catch {
      error('offline');
    }
  }
  useEffect(() => {
    if (slug) void load();
  }, [slug]);
  useEffect(() => {
    document.documentElement.lang = bn ? 'bn' : 'en';
    const url = new URL(location.href);
    url.searchParams.set('lang', bn ? 'bn' : 'en');
    if (lite) url.searchParams.set('lite', '1');
    else url.searchParams.delete('lite');
    history.replaceState(history.state, '', url);
  }, [bn, lite]);
  const preferences = '?lang=' + (bn ? 'bn' : 'en') + (lite ? '&lite=1' : '');
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }
  useEffect(() => {
    if (!current) return;
    const el = track.current!;

    let startX = 0,
      last = 0,
      start = 0;
    function move(delta: number) {
      go((i) => Math.max(0, Math.min(chapters.length - 1, i + delta)));
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        list(false);
        toggle(false);
        return;
      }
      if (
        menu ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target as Element).closest('input,textarea,select,[contenteditable],.maplibregl-map') ||
        (e.key === ' ' && (e.target as Element).closest('button'))
      )
        return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) move(1);
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) move(-1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(chapters.length - 1);
      else if (e.key.toLowerCase() === 'f') fullscreen();
      else return;
      e.preventDefault();
    }
    function edge(delta: number) {
      return delta > 0 ? el.scrollHeight - el.scrollTop <= el.clientHeight + 2 : el.scrollTop <= 1;
    }
    function wheel(e: WheelEvent) {
      if (
        e.ctrlKey ||
        Math.abs(e.deltaY) < 12 ||
        !edge(e.deltaY) ||
        (e.target as Element).closest('select,.maplibregl-map,input')
      )
        return;
      if (Date.now() - last > 550 && !menu) move(Math.sign(e.deltaY));
      last = Date.now();
    }
    function down(e: TouchEvent) {
      startX = e.touches[0].clientX;
      start = e.touches[0].clientY;
    }
    function up(e: TouchEvent) {
      const dy = start - e.changedTouches[0].clientY;
      const dx = startX - e.changedTouches[0].clientX;
      if (
        Math.abs(dx) > 65 &&
        Math.abs(dx) > Math.abs(dy) * 1.5 &&
        !(e.target as Element).closest('input,select,.maplibregl-map')
      ) {
        move(Math.sign(dx));
        return;
      }
      if (
        Math.abs(dy) > 65 &&
        el.scrollHeight <= el.clientHeight + 2 &&
        !(e.target as Element).closest('input,.maplibregl-map')
      )
        move(Math.sign(dy));
    }
    window.addEventListener('keydown', keys);
    el.addEventListener('wheel', wheel);
    el.addEventListener('touchstart', down);
    el.addEventListener('touchend', up);
    return () => {
      window.removeEventListener('keydown', keys);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchend', up);
    };
  }, [!!current, menu, chapters.length]);
  useEffect(() => {
    track.current?.scrollTo(0, 0);
  }, [index]);
  useLayoutEffect(() => {
    if (reduced || current?.animation === 'static' || !root.current) return;
    const context = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.48 } });
      if (!slug) {
        tl.from('.intro h1,.intro p', { y: 16, opacity: 0.25, stagger: 0.055 }).from(
          '.tiles a',
          { opacity: 0.35, y: 26, stagger: 0.055 },
          0.08,
        );
      } else if (current?.animation === 'fade') {
        tl.from('article,.demo', { opacity: 0.2, stagger: 0.05 });
      } else if (current) {
        tl.from('article small,article h1,article p', { y: 18, opacity: 0.3, stagger: 0.055 }).from(
          '.demo',
          { x: 18, opacity: 0.45, duration: 0.36 },
          0,
        );
        if (root.current?.querySelector('.demo .panel'))
          tl.fromTo(
            '.demo .panel',
            { y: 10, opacity: 0.45 },
            { y: 0, opacity: 1, clearProps: 'opacity,transform', stagger: 0.045 },
            0.07,
          );
      } else tl.from('.gate', { opacity: 0.55, y: 12 });
    }, root);
    return () => context.revert();
  }, [index, bn, reduced, current, slug, epoch]);
  return (
    <div
      ref={root}
      className={'bnx ' + (slug || 'hub')}
      lang={bn ? 'bn' : 'en'}
      data-lite={!!reduced}
      data-motion={current?.animation}
    >
      <header>
        <a href={'/presentation' + preferences}>
          <Droplet fill="currentColor" />
          {t('BloodNet', 'ব্লাডনেট')}
        </a>
        <button onClick={() => save(!lite)} aria-pressed={lite}>
          {t('Lite', 'হালকা')}
        </button>
        <button onClick={() => lang(!bn)}>{bn ? 'English' : 'বাংলা'}</button>
        <button aria-label={t('Fullscreen', 'পূর্ণ পর্দা')} onClick={fullscreen}>
          <Maximize />
        </button>
        {deck && entry?.restricted && (
          <button
            aria-label={t('Sign out', 'প্রস্থান')}
            onClick={async () => {
              await fetch('/api/presentations/session', { method: 'DELETE' });
              location.replace('/presentation');
            }}
          >
            <LogOut />
          </button>
        )}
      </header>
      {!entry ? (
        <main>
          <div className="intro">
            <h1>
              {t('A connected ecosystem.', 'একটি সংযুক্ত প্ল্যাটফর্ম।')}
              <br />
              <em>{t('A shared mission.', 'একটি অভিন্ন লক্ষ্য।')}</em>
            </h1>
            <p>
              {t(
                'Explore how businesses, hospitals, governments and communities can work together to make essential support easier to find.',
                'ব্যবসায়িক প্রতিষ্ঠান, হাসপাতাল, সরকার ও সাধারণ মানুষ কীভাবে একসঙ্গে জরুরি সহায়তা সহজলভ্য করতে পারে, তা জানুন।',
              )}
            </p>
          </div>
          <div className="tiles">
            {catalog.map((d, i) => {
              const Icon = [Building2, Landmark, Hospital, Globe2, HeartHandshake][i];
              return (
                <a key={d.slug} className={d.slug} href={'/presentation/' + d.slug + preferences}>
                  {!lite && (
                    <div aria-hidden="true" className="photoCut">
                      <img
                        alt=""
                        src={
                          [
                            '/exhibition/team.webp',
                            '/bd-districts.svg',
                            '/exhibition/physician.webp',
                            '/exhibition/earth.webp',
                            '/exhibition/volunteer.webp',
                          ][i]
                        }
                      />
                    </div>
                  )}
                  <Icon className="art" strokeWidth={1.6} />
                  <small>
                    {d.restricted && <LockKeyhole size={14} />}{' '}
                    {bn ? d.time.replace(/\d/g, (n) => '০১২৩৪৫৬৭৮৯'[+n]) : d.time} {t('min', 'মিনিট')}
                  </small>
                  <h2>{bn ? d.bn : d.en}</h2>
                  <span>
                    {bn ? d.action : d.cta} <ArrowUpRight />
                  </span>
                </a>
              );
            })}
          </div>
        </main>
      ) : !deck || !current ? (
        <main className="gate">
          <LockKeyhole size={30} />
          <h2>{bn ? entry.bn : entry.en}</h2>
          {message === 'login' ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = e.currentTarget;
                try {
                  const res = await fetch('/api/presentations/session', {
                    method: 'POST',
                    body: JSON.stringify(Object.fromEntries(new FormData(f))),
                    headers: { 'Content-Type': 'application/json' },
                  });
                  if (res.ok) {
                    const check = await load();
                    if (check === false && f.isConnected)
                      f.querySelector('output')!.textContent = t(
                        'This ID does not have access to this presentation.',
                        'এই আইডি দিয়ে এই উপস্থাপনা দেখা যাবে না।',
                      );
                  } else
                    f.querySelector('output')!.textContent = t(
                      'Check your credentials or access dates.',
                      'আইডি, পাসওয়ার্ড বা মেয়াদ যাচাই করুন।',
                    );
                } catch {
                  error('offline');
                }
              }}
            >
              <label>
                {t('Partner ID', 'অংশীদার আইডি')}
                <input name="id" required autoComplete="username" />
              </label>
              <label>
                {t('Password', 'পাসওয়ার্ড')}
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button>
                {t('Open presentation', 'উপস্থাপনা খুলুন')} <ArrowRight />
              </button>
              <output />
            </form>
          ) : (
            <p role="status">
              {message
                ? t('Presentation unavailable. Reload to retry.', 'উপস্থাপনা পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।')
                : t('Opening…', 'খুলছে…')}
            </p>
          )}
        </main>
      ) : (
        <>
          <div ref={track} className="stage">
            <main>
              <article aria-live="polite">
                <small>
                  <i aria-hidden="true" />
                  {bn ? entry.bn : entry.en}
                </small>
                <h1>{bn ? current.bn : current.title}</h1>
                <p>{bn ? current.detail : current.body}</p>
                {current.picture && !lite && (
                  <img className="chapterPhoto" alt="" src={'/exhibition/' + current.picture + '.webp'} />
                )}
                {notes && (
                  <aside>
                    {bn ? current.notesBn : current.notes}
                    {current.source && (
                      <p>
                        {t('Source', 'সূত্র')} · {current.source}
                      </p>
                    )}
                  </aside>
                )}
              </article>
              <Scene
                chapterId={index}
                key={'experience-' + epoch}
                deck={deck}
                slug={entry.slug}
                scene={current.scene}
                bn={bn}
                staticMotion={reduced || current.animation === 'static'}
                lite={lite}
              />
            </main>
          </div>
          <footer>
            <progress
              aria-label={t('Chapter progress', 'অধ্যায়ের অগ্রগতি')}
              value={index + 1}
              max={chapters.length}
            />
            <button aria-label={t('Chapters', 'অধ্যায়')} onClick={() => list(!menu)}>
              <List />
            </button>
            <button
              aria-label={t('Presenter notes', 'উপস্থাপকের নোট')}
              onClick={() => toggle(!notes)}
              aria-pressed={notes}
            >
              <NotebookText />
            </button>
            <button
              aria-label={t('Restart', 'আবার শুরু')}
              onClick={() => {
                go(0);
                reset(epoch + 1);
              }}
            >
              <RotateCcw />
            </button>
            <button disabled={!index} aria-label={t('Previous', 'আগের')} onClick={() => go(index - 1)}>
              <ArrowLeft />
            </button>
            <b>
              {(index + 1).toLocaleString(bn ? 'bn' : 'en')} /{' '}
              {chapters.length.toLocaleString(bn ? 'bn' : 'en')}
            </b>
            <button
              disabled={index === chapters.length - 1}
              aria-label={t('Next', 'পরবর্তী')}
              onClick={() => go(index + 1)}
            >
              <ArrowRight />
            </button>
          </footer>
          {menu && (
            <nav>
              {chapters.map((c, i) => (
                <button
                  key={i}
                  onClick={() => {
                    go(i);
                    list(false);
                  }}
                >
                  {(i + 1).toLocaleString(bn ? 'bn' : 'en')}. {bn ? c.bn : c.title}
                </button>
              ))}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
