'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CAMPAIGN_BLOOD_GROUPS, CAMPAIGN_LOCATION_HINT, MAX_CAMPAIGN_ROWS, readCampaignTable, type CampaignInput } from '@/src/lib/campaignRegistration';

type Selection = { label: string; token: string };
type TableRow = CampaignInput & { id: string; selection?: Selection; status?: string; message?: string };
type Review = { status: string; selection?: Selection };

const inputClass = 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700';
const primaryClass = 'rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-950 disabled:opacity-50';
const secondaryClass = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-teal-50 disabled:opacity-50';
const empty = (): TableRow => ({ id: crypto.randomUUID(), name: '', mobile: '', bloodGroup: '', location: '', lastDonation: '', email: '' });
const isComplete = (row: TableRow) => Boolean(row.name.trim() && row.mobile.trim() && row.bloodGroup && row.selection && !['created','duplicate'].includes(row.status || ''));

async function requestJson<T>(url: string, method = 'GET', payload?: object): Promise<T> {
  const response = await fetch(url, {
    method, cache: 'no-store',
    ...(payload && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error || 'The request could not be completed.');
  return result;
}
const reviewMessage = (status: string) => status === 'ambiguous'
  ? 'Several places matched. Confirm the full locality.'
  : status === 'limited'
    ? 'Location results were incomplete. Retry or use the picker.'
    : 'No exact match. Check area, upazila and zilla.';

export function CampaignWorkspace() {
  const [role, setRole] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [rows, setRows] = useState<TableRow[]>([]);
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [paste, setPaste] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [picker, setPicker] = useState<{ id: string; text: string; options: Selection[] } | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number; label: string } | null>(null);
  const batchId = useRef<string | null>(null);
  const readyCount = rows.filter(isComplete).length;

  useEffect(() => {
    let active = true;
    requestJson<{ role: string }>('/api/campaign/session').then(result => {
      if (!active) return;
      setRole(result.role);
      setRows([empty()]);
    }).catch(() => {}).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setWorking(true); setNotice('');
    try {
      const result = await requestJson<{ user: { role: string } }>('/api/campaign/session', 'POST', {
        adminId: String(data.get('staffId') ?? '').trim(), password: data.get('password'),
      });
      setRows([empty()]);
      setRole(result.user.role);
    } catch (error) { setNotice(errorText(error)); }
    finally { setWorking(false); }
  }

  function update(id: string, field: keyof CampaignInput, value: string) {
    setRows(previous => previous.map(row => row.id !== id ? row : {
      ...row, [field]: value, status: undefined, message: undefined,
      ...(field === 'location' && { selection: undefined }),
    }));
    setConfirmed(false);
  }

  function addRows(text: string) {
    try {
      const incoming = readCampaignTable(text);
      const existing = rows.filter(row => row.selection || Object.keys(emptyFields).some(field => row[field as keyof CampaignInput].trim()));
      if (existing.length + incoming.length > MAX_CAMPAIGN_ROWS) throw new Error('The table can hold up to 1,000 rows. Start a new batch for additional donors.');
      setRows([...existing, ...incoming.map(row => ({ ...row, id: crypto.randomUUID() }))]);
      setPaste(''); setNotice('Added ' + incoming.length + ' rows for review.'); setConfirmed(false);
    } catch (error) { setNotice(errorText(error)); }
  }

  async function verifyLocations() {
    const locations = [...new Set(rows.filter(row => row.location.trim() && !row.selection && row.status !== 'created').map(row => row.location.trim()))];
    if (!locations.length) { setNotice('Enter a location to check.'); return; }
    setWorking(true); setNotice(''); setConfirmed(false);
    setProgress({ current: 0, total: locations.length, label: 'Checking locations' });
    try {
      for (let start = 0; start < locations.length; start += 12) {
        const group = locations.slice(start, start + 12);
        const { results } = await requestJson<{ results: Review[] }>('/api/campaign/locations', 'POST', { locations: group });
        const reviewed = new Map(group.map((location, i) => [location, results[i]]));
        setRows(previous => previous.map(row => {
          const review = reviewed.get(row.location.trim());
          return row.selection || row.status === 'created' || !review ? row : {
            ...row, selection: review.selection, status: undefined,
            message: review.selection ? undefined : reviewMessage(review.status),
          };
        }));
        setProgress({ current: start + group.length, total: locations.length, label: 'Checking locations' });
      }
      setNotice('Location review complete. Check the full matches and resolve any warnings.');
    } catch (error) { setNotice(errorText(error)); }
    finally { setWorking(false); setProgress(null); }
  }

  async function searchLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!picker) return;
    const current = picker;
    setWorking(true); setNotice('');
    try {
      const { selections } = await requestJson<{ selections: Selection[] }>('/api/campaign/locations?text=' + encodeURIComponent(current.text.trim()));
      setPicker({ ...current, options: selections });
      if (!selections.length) setNotice('No verified locations found. Add an upazila or zilla.');
    } catch (error) { setNotice(errorText(error)); }
    finally { setWorking(false); }
  }

  function chooseLocation(selection: Selection) {
    if (!picker) return;
    setRows(previous => previous.map(row => row.id === picker.id
      ? { ...row, selection, status: undefined, message: undefined } : row));
    setConfirmed(false); setPicker(null); setNotice('');
  }

  async function publish() {
    if (!confirmed || !readyCount) return;
    const pending = rows.filter(isComplete);
    batchId.current ??= crypto.randomUUID();
    setWorking(true); setNotice('');
    setProgress({ current: 0, total: pending.length, label: 'Registering donors' });
    let published = 0;
    try {
      for (let start = 0; start < pending.length; start += 40) {
        const group = pending.slice(start, start + 40);
        const { results } = await requestJson<{ results: { status: string; message: string }[] }>('/api/campaign/donors', 'POST', {
          batch: batchId.current, staffConfirmed: true, rows: group.map(row => ({
            name: row.name, mobile: row.mobile, bloodGroup: row.bloodGroup, lastDonation: row.lastDonation,
            email: row.email, token: row.selection?.token,
          })),
        });
        const statuses = new Map(group.map((row, i) => [row.id, results[i]]));
        published += results.filter(result => result.status === 'created').length;
        setRows(previous => previous.map(row => {
          const result = statuses.get(row.id);
          return result ? { ...row, ...result, ...(result.message.startsWith('Reconfirm') && { selection: undefined }) } : row;
        }));
        setProgress({ current: start + group.length, total: pending.length, label: 'Registering donors' });
      }
      setNotice(published + ' registered. Check the status column for rows that need attention.');
    } catch (error) { setNotice(published + ' registered so far. ' + errorText(error)); }
    finally { setWorking(false); setProgress(null); }
  }

  function newBatch() {
    if (rows.some(row => row.name || row.mobile) && !window.confirm('Clear this table and start a new batch? Saved donors will remain registered.')) return;
    setRows([empty()]); setConfirmed(false); setPaste(''); setNotice(''); setPicker(null);
    batchId.current = null;
  }

  async function signOut() {
    setWorking(true);
    try {
      await requestJson('/api/campaign/session', 'DELETE');
      setRows([]); setRole(null); setPaste(''); setConfirmed(false); setNotice(''); setPicker(null);
      batchId.current = null;
    } catch (error) { setNotice(errorText(error)); }
    finally { setWorking(false); }
  }

  if (!loaded) return <main className="p-8 text-slate-900" aria-live="polite">Opening campaign workspace…</main>;
  if (!role) return (
    <main className="min-h-screen bg-slate-950 px-4 py-20 text-slate-900">
      <form onSubmit={signIn} className="mx-auto max-w-md space-y-5 rounded-2xl bg-white p-7 shadow-xl">
        <p className="text-sm font-semibold text-teal-800">BloodNet campaign team</p>
        <h1 className="text-3xl font-bold tracking-tight">Staff sign-in</h1>
        <label className="block space-y-1 text-sm font-medium">Staff ID<input name="staffId" autoComplete="username" required maxLength={120} className={inputClass} /></label>
        <label className="block space-y-1 text-sm font-medium">Password<input name="password" type="password" autoComplete="current-password" required className={inputClass} /></label>
        {notice && <p role="alert" className="text-sm text-red-800">{notice}</p>}
        <button disabled={working} className={primaryClass} type="submit">{working ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-8">
      <div className="mx-auto max-w-[1600px] space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-sm font-semibold text-teal-800">BloodNet · Bangladesh</p><h1 className="text-3xl font-bold tracking-tight">Campaign donor registration</h1></div>
          {role === 'CAMPAIGN_STAFF' && <button type="button" onClick={signOut} disabled={working} className={secondaryClass}>Sign out</button>}
        </header>
        <section aria-label="Import options" className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button className={secondaryClass} type="button" disabled={working || rows.length >= MAX_CAMPAIGN_ROWS} onClick={() => setRows(previous => [...previous, empty()])}>Add row</button>
            <label className={secondaryClass + ' cursor-pointer'}>Open CSV<input type="file" className="sr-only" accept=".csv,.tsv,text/csv,text/tab-separated-values" disabled={working} onChange={async event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file && file.size <= 1024 * 1024) addRows(await file.text());
              else if (file) setNotice('Use a CSV or TSV file up to 1 MB.');
            }} /></label>
            <button className={secondaryClass} type="button" disabled={working} onClick={verifyLocations}>Verify locations</button>
            <button className={secondaryClass} type="button" disabled={working} onClick={newBatch}>New batch</button>
            <span className="ml-auto text-sm font-medium text-slate-700">{rows.length} / {MAX_CAMPAIGN_ROWS} rows · {readyCount} ready</span>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-teal-800">Paste spreadsheet or CSV rows</summary>
            <p className="mt-2">Column order: name, mobile, blood group, location, last donation, email. Quote locations that contain commas in CSV. Use YYYY-MM-DD for the optional date.</p>
            <textarea className={inputClass + ' mt-2'} aria-label="Paste donor rows" rows={4} value={paste} disabled={working} onChange={event => setPaste(event.target.value)} />
            <button className={secondaryClass + ' mt-2'} type="button" disabled={working || !paste.trim()} onClick={() => addRows(paste)}>Add pasted rows</button>
          </details>
        </section>
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{CAMPAIGN_LOCATION_HINT}</p>
        <div className="max-h-[65vh] overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[1050px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-left">
              <tr>{['Row','Name','Mobile','Blood group','Locality','Last donation','Email (optional)','Status',''].map((column, i) => <th scope="col" key={i} className="px-2 py-3 font-semibold">{column}</th>)}</tr>
            </thead>
            <tbody>{rows.map((row, i) => {
              const locked = working || row.status === 'created';
              const field = (key: keyof CampaignInput, label: string, type = 'text') => <input aria-label={label + ' row ' + (i + 1)} type={type} value={row[key]} className={inputClass} disabled={locked} onChange={event => update(row.id, key, event.target.value)} />;
              return <tr key={row.id} className="border-t border-slate-100 align-top">
                <td className="px-2 py-2 text-slate-600">{i + 1}</td>
                <td className="min-w-32 p-1.5">{field('name','Donor name')}</td>
                <td className="w-36 p-1.5">{field('mobile','Mobile','tel')}</td>
                <td className="w-24 p-1.5"><select aria-label={'Blood group row ' + (i + 1)} className={inputClass} value={row.bloodGroup} disabled={locked} onChange={event => update(row.id,'bloodGroup',event.target.value)}><option value="">Select</option>{CAMPAIGN_BLOOD_GROUPS.map(group => <option key={group}>{group}</option>)}</select></td>
                <td className="min-w-60 p-1.5">{field('location','Location')}<div className="mt-1 flex items-baseline gap-2"><button type="button" disabled={locked} className="shrink-0 text-xs font-semibold text-teal-800 underline" onClick={() => setPicker({ id: row.id, text: row.location, options: [] })}>Pick location</button>{row.selection && <span className="text-xs text-slate-700">{row.selection.label}</span>}</div></td>
                <td className="w-36 p-1.5">{field('lastDonation','Last donation')}</td>
                <td className="w-36 p-1.5">{field('email','Optional email','email')}</td>
                <td className={'min-w-36 p-2 text-xs ' + (row.status === 'created' ? 'text-teal-800' : 'text-slate-700')}>{row.message || (isComplete(row) ? 'Ready for review' : 'Pending')}</td>
                <td className="p-2"><button type="button" aria-label={'Remove row ' + (i + 1)} disabled={working} className="text-slate-600 underline" onClick={() => { setRows(previous => previous.filter(item => item.id !== row.id)); setConfirmed(false); }}>Remove</button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-700">The donor supplies and verifies their account email when claiming their profile. Staff can leave this column blank. Only an email verified by the donor is saved to the account.</p>
          <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" className="mt-1" checked={confirmed} disabled={working} onChange={event => setConfirmed(event.target.checked)} />I called the listed numbers, confirmed the selected locations, and have permission to publish these donors with availability on.</label>
          <button type="button" className={primaryClass} disabled={working || !confirmed || !readyCount} onClick={publish}>Register {readyCount} ready donors</button>
          {progress && <div className="space-y-1 text-sm" role="status"><p>{progress.label} · {progress.current} / {progress.total}</p><progress value={progress.current} max={progress.total} className="w-full" /></div>}
          {notice && !picker && <p role="status" className="text-sm">{notice}</p>}
        </div>
      </div>
      {picker && <div className="fixed inset-0 z-30 grid place-items-center bg-slate-950/60 p-4"><section role="dialog" aria-modal="true" aria-labelledby="campaign-picker-title" className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-5">
        <div className="flex items-center justify-between gap-3"><h2 id="campaign-picker-title" className="text-lg font-bold">Select the confirmed locality</h2><button type="button" disabled={working} className={secondaryClass} onClick={() => { setPicker(null); setNotice(''); }}>Close</button></div>
        <form className="mt-3 flex gap-2" onSubmit={searchLocation}><input aria-label="Search locality" required minLength={2} maxLength={160} value={picker.text} disabled={working} onChange={event => setPicker({ ...picker, text: event.target.value, options: [] })} className={inputClass} /><button type="submit" disabled={working} className={primaryClass}>Search</button></form>
        {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
        <ul className="mt-3 space-y-1">{picker.options.map(option => <li key={option.token}><button type="button" className="w-full rounded border border-slate-200 p-2 text-left text-sm hover:bg-teal-50" onClick={() => chooseLocation(option)}>{option.label}</button></li>)}</ul>
      </section></div>}
    </main>
  );
}

const emptyFields: CampaignInput = { name: '', mobile: '', bloodGroup: '', location: '', lastDonation: '', email: '' };
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed.';
