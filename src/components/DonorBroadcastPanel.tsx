'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Droplet, MapPin, MessageSquare, Phone, Radio } from 'lucide-react';
import { ADMIN_REGIONS, type CountryScope } from '@/src/lib/adminRegions';
import { broadcastMessage, broadcastSegments, BROADCAST_TEMPLATES, BROADCAST_TEMPLATE_LABELS, type BroadcastTemplate } from '@/src/lib/donorBroadcast';
import { GROUPS } from '@/src/lib/emergencySms';
import styles from './emergencySms.module.css';

type Mode = 'off' | 'sandbox' | 'demo';
type Hospital = { label: string; proof: string };
type Quote = { id: string | null; count: number; message: string; expires: string; pricePaisa: number };
type HistoryRow = { id: string; coverage: number; status: string; simulated_count: number; created_at: string };
type Account = { history: HistoryRow[]; legacy: { id: string; status: string; charged_paisa: number; refund_paisa: number; Branch: { name: string } }[]; consent: boolean; enabled: boolean };
const status: Record<string, string> = { QUEUED: 'Queued for simulation', SIMULATED: 'Simulation complete', STOPPED: 'Stopped',
  PENDING: 'Pending review', VERIFIED: 'Reviewed', REJECTED: 'Rejected', DISPATCH_COMPLETE: 'Simulation complete', HOSPITAL_CONFIRMED: 'Closed by branch' };
const url = '/api/donor-broadcast';

export async function broadcastFetch<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url + path, {
    cache: 'no-store', signal,
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.data?.error || 'The request could not be completed.');
  return payload.data as T;
}

export default function DonorBroadcastPanel({ region, globalEntry }: {
  region: CountryScope; globalEntry: boolean;
}) {
  const [mode, setMode] = useState<Mode>('off');
  const [expanded, setExpanded] = useState(false);
  const [account, setAccount] = useState<Account>();
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('O+');
  const [hospital, setHospital] = useState('');
  const [phone, setPhone] = useState('');
  const [template, setTemplate] = useState<BroadcastTemplate>('short');
  const [matches, setMatches] = useState<Hospital[]>([]);
  const [confirmedPlace, setConfirmedPlace] = useState<Hospital>();
  const [challenge, setChallenge] = useState<{ id: string; simulationCode: string }>();
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [quote, setQuote] = useState<Quote>();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [hasConsent, setHasConsent] = useState(false);
  const [tracking, setTracking] = useState(false);
  const effective = { region, globalEntry };
  const preview = broadcastMessage(region, template, group, hospital.trim() || '[Hospital name and location]', phone.trim() || '[Callback number]');

  useEffect(() => {
    const controller = new AbortController();
    broadcastFetch<{ mode: Mode }>(`?region=${region}&entry=${globalEntry ? 'global' : 'country'}`, undefined, controller.signal)
      .then(data => setMode(data.mode)).catch(() => {});
    return () => controller.abort();
  }, [region, globalEntry]);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => broadcastFetch<Account>('?view=account', undefined, controller.signal)
      .then(data => setAccount(data)).catch(() => {});
    void refresh();
    return () => controller.abort();
  }, [expanded]);

  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setResult('');
    try { await work(); }
    catch (error) { setResult(error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  }
  async function refreshAccount() { setAccount(await broadcastFetch<Account>('?view=account')); }
  function clearQuote() { setQuote(undefined); setAgree(false); setTracking(false); }
  if (mode === 'off' && !(account && (account.history.length || account.legacy.length || account.consent))) return null;

  return <section className={styles.broadcast} lang="en" aria-label="Emergency Donor SMS">
    <div className={styles.broadcastHero}>
      <div className={styles.broadcastIcon}><Radio aria-hidden="true" size={26} /></div>
      <div><p className={styles.broadcastKicker}>Emergency Donor SMS · {ADMIN_REGIONS[region].label}</p>
        <h3>Alert up to 50 nearby blood donors</h3>
        <p>Send one request so willing donors can call you directly.</p>
      </div>
    </div>
    <ul className={styles.broadcastFacts}>
      <li><MessageSquare size={18} aria-hidden="true" />{region === 'bangladesh' ? '৳35 per request' : 'Regional demo'}</li>
      <li><MapPin size={18} aria-hidden="true" />Within 5 km</li>
      <li><Phone size={18} aria-hidden="true" />Donors call you directly</li>
    </ul>
    <p className={styles.notice}>{mode === 'sandbox' ? 'Test mode. No money is collected and no SMS is sent.' :
      mode === 'demo' ? 'Preview only. This region has no live checkout or SMS dispatch.' : 'New requests are unavailable. You can still review past requests.'}</p>
    <div className={styles.actions}>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide details' : mode === 'off' ? 'View SMS history and preferences' : 'Open SMS composer'} <ArrowRight size={16} aria-hidden="true" /></button>
      <a href="/donors">Find donors for free</a>
    </div>
    {expanded && <div className={styles.content}>
    <button type="button" disabled={busy} onClick={() => void act(refreshAccount)}>Refresh request status</button>
      {mode !== 'off' && <>
        <ol className={styles.broadcastSteps} aria-label="Request progress">
          {['Compose', 'Review', 'Pay', 'Track'].map((step, index) =>
            <li key={step} aria-current={index === (tracking ? 3 : quote ? agree ? 2 : 1 : 0) ? 'step' : undefined}>{step}</li>)}
        </ol>
        <fieldset disabled={busy} className={styles.broadcastForm}>
          <label><span><Droplet size={16} aria-hidden="true" />Blood group</span>
            <select value={group} onChange={event => { setGroup(event.target.value as typeof group); clearQuote(); }}>
              {GROUPS.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label><span><MapPin size={16} aria-hidden="true" />Hospital name and location</span>
            <input maxLength={100} value={hospital} placeholder="Hospital name, area, city"
              onChange={event => { setHospital(event.target.value); setConfirmedPlace(undefined); setMatches([]); clearQuote(); }} />
          </label>
          {mode === 'sandbox' && <button type="button" disabled={!account || hospital.trim().length < 5} onClick={() => void act(async () => {
            setConfirmedPlace(undefined);
            clearQuote();
            const data = await broadcastFetch<{ places: Hospital[] }>('', { ...effective, action: 'lookup', hospital });
            setMatches(data.places);
            if (!data.places.length) setResult('No precise addresses found. Add the hospital’s area or city and try again.');
          })}>Find hospital address</button>}
          {matches.length > 0 && <fieldset className={styles.broadcastChoices}><legend>Confirm the hospital address</legend>
            {matches.map(place => <label key={place.proof}><input type="radio" name="broadcast-hospital"
              checked={confirmedPlace?.proof === place.proof} onChange={() => { setConfirmedPlace(place); clearQuote(); }} />{place.label}</label>)}
          </fieldset>}
          <label><span><Phone size={16} aria-hidden="true" />Callback number</span>
            <input type="tel" autoComplete="tel" maxLength={24} value={phone} placeholder={region === 'bangladesh' ? '+880…' : 'Phone number'}
              onChange={event => { setPhone(event.target.value); setVerified(false); setChallenge(undefined); setCode(''); clearQuote(); }} />
          </label>
          {mode === 'sandbox' && <div>
            <button type="button" disabled={!account || phone.trim().length < 8} onClick={() => void act(async () => {
              setVerified(false); setCode(''); clearQuote();
              setChallenge(await broadcastFetch('', { ...effective, action: 'requestCode', phone }));
            })}>{verified ? 'Number checked in test mode' : challenge ? 'Request another test code' : 'Verify callback number'}</button>
            {challenge && !verified && <div>
              <p>Simulation code <strong>{challenge.simulationCode}</strong>. No SMS was sent.</p>
              <label>Test code<input inputMode="numeric" maxLength={6} value={code} onChange={event => setCode(event.target.value)} /></label>
              <button type="button" disabled={code.length !== 6} onClick={() => void act(async () => {
                await broadcastFetch('', { ...effective, action: 'verifyCode', challenge: challenge.id, code });
                setVerified(true);
              })}>Confirm code</button>
            </div>}
          </div>}
          <fieldset className={styles.broadcastTemplates}>
            <legend>Choose an SMS template</legend>
            {BROADCAST_TEMPLATES.map(value => <label key={value}><input type="radio" name="broadcast-template" checked={template === value}
              onChange={() => { setTemplate(value); clearQuote(); }} />{BROADCAST_TEMPLATE_LABELS[value]}</label>)}
          </fieldset>
        </fieldset>
        <figure className={styles.broadcastPreview}>
          <figcaption>SMS preview · {broadcastSegments(quote?.message || preview)} segment(s)</figcaption>
          <p lang={region === 'bangladesh' ? 'bn' : 'en'}>{quote?.message || preview}</p>
        </figure>
        {mode === 'sandbox' && <>
          {!account && <p><a href="/?profile=1">Sign in to test verification and coverage.</a></p>}
          <button type="button" disabled={!account || busy || !verified || !confirmedPlace || !challenge}
            onClick={() => void act(async () => {
              clearQuote();
              setQuote(await broadcastFetch('', { ...effective, action: 'quote', group, hospital, locationProof: confirmedPlace!.proof, template, phone, challenge: challenge!.id }));
            })}>Check nearby donor coverage</button>
          {quote && !tracking && <div className={styles.review}>
            <p role="status"><strong>{quote.count} eligible test recipient{quote.count === 1 ? '' : 's'}</strong> within 5 km.</p>
            {quote.count === 0 ? <p>No matching opted-in records. Continue with free donor search.</p> : <>
              <p>Test price ৳{quote.pricePaisa / 100} total. {quote.count < 50 ? 'This request has fewer than 50 recipients. ' : ''}Coverage can change.</p>
              <label className={styles.check}><input type="checkbox" checked={agree} onChange={event => setAgree(event.target.checked)} /> I confirm the displayed coverage and agree to share the verified callback number with matched donors when live dispatch is available.</label>
              <button type="button" disabled={!agree || busy} onClick={() => void act(async () => {
                await broadcastFetch('', { ...effective, action: 'start', id: quote.id, count: quote.count, agree });
                setTracking(true);
                await refreshAccount();
              })}>Simulate ৳35 payment and queue</button>
            </>}
          </div>}
        </>}
      </>}
      {account && <div className={styles.review}>
        <h4>Request history</h4>
        {account.history.length === 0 && <p>No broadcast requests yet.</p>}
        {account.history.map(row => <article key={row.id}>
          <p><strong>{status[row.status] || 'Test request'}</strong> · {new Date(row.created_at).toLocaleString()}</p>
          <p>Test receipt {row.id} · Actual charge ৳0 · {row.simulated_count} simulated of {row.coverage} quoted recipients.</p>
          {row.status === 'QUEUED' && <button type="button" disabled={busy} onClick={() => void act(async () => {
            await broadcastFetch('', { action: 'stop', id: row.id }); await refreshAccount();
          })}>Stop pending simulation</button>}
        </article>)}
        {account.legacy.length > 0 && <details><summary>Legacy hospital-pilot history</summary>
          {account.legacy.map(row => <p key={row.id}>{row.Branch.name} · {status[row.status] || 'Closed pilot record'} · {row.id}
            {row.charged_paisa > 0 && ` · Simulated charge ৳${row.charged_paisa / 100}, refund ৳${row.refund_paisa / 100}`}</p>)}
        </details>}
        <details><summary>Donor SMS preference</summary>
          <p>Test enrollment uses your confirmed service point. It is kept private.</p>
          {account.consent ? <button type="button" onClick={() => void act(async () => {
            await broadcastFetch('', { action: 'withdraw' }); await refreshAccount();
          })}>Withdraw SMS consent</button> : mode === 'sandbox' && <>
            <p>Verify your account mobile number in the composer first. Then confirm your current location as your test service point.</p>
            <label className={styles.check}><input type="checkbox" checked={hasConsent} onChange={event => setHasConsent(event.target.checked)} /> I agree to test donor matching from my confirmed service point.</label>
            <button type="button" disabled={!verified || !challenge || !hasConsent || busy} onClick={() => void act(async () => {
              if (!navigator.geolocation) throw new Error('Location is unavailable on this device.');
              const position = await new Promise<GeolocationPosition>((resolve, reject) =>
                navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Could not get your location.')), { enableHighAccuracy: true, timeout: 12000 }));
              if (position.coords.accuracy > 150) throw new Error('A more precise location is needed.');
              await broadcastFetch('', { action: 'consent', latitude: position.coords.latitude,
                longitude: position.coords.longitude, challenge: challenge!.id, agree: true });
              await refreshAccount();
            })}>Confirm test service point</button>
          </>}
        </details>
      </div>}
    </div>}
    {result && <p role="status">{result}</p>}
  </section>;
}
