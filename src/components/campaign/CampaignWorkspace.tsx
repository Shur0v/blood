'use client';

import { memo, useCallback, useMemo, useEffect, useRef, useState, type FormEvent } from 'react';
import { CAMPAIGN_BLOOD_GROUPS, CAMPAIGN_LOCATION_HINT, CAMPAIGN_PHONE, CAMPAIGN_ROW_STEP, MAX_CAMPAIGN_ROWS, campaignBirthDateLimits, campaignLocalNumber, campaignToday, isCampaignContactEmail, parseCampaignDate, readCampaignTable, validateCampaignMobile, type CampaignInput } from '@/src/lib/campaignRegistration';

type Selection = { label: string; token: string; area?: boolean };
type TableRow = CampaignInput & { id: string; selection?: Selection; status?: string; message?: string };
type Review = { status: string; selection?: Selection };

const inputClass = 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-2 focus:outline-teal-700';
const primaryClass = 'rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-950 disabled:opacity-50';
const secondaryClass = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-teal-50 disabled:opacity-50';
const emptyFields: CampaignInput = { name: '', mobile: '', bloodGroup: '', location: '', lastDonation: '', email: '', dateOfBirth: '' };
const empty = (): TableRow => ({ id: crypto.randomUUID(), ...emptyFields });
const hasDetails = (row: TableRow) => Boolean(row.selection) || (Object.keys(emptyFields) as (keyof CampaignInput)[]).some(key => row[key].trim());

function rowStatus(row: TableRow, today: string, birthLimits: ReturnType<typeof campaignBirthDateLimits>) {
  if (row.status === 'created') return { label: 'Registered', message: row.message, ready: false };
  if (row.status === 'duplicate') return { label: 'Duplicate', message: row.message, ready: false };
  if (row.status === 'invalid') return { label: 'Needs correction', message: row.message, ready: false };
  if (!hasDetails(row)) return { label: 'Empty', ready: false };
  if (row.name.trim().length > 120) return { label: 'Check name', message: 'Use at most 120 characters.', ready: false };
  if (row.bloodGroup && !CAMPAIGN_BLOOD_GROUPS.some(group => group === row.bloodGroup)) return { label: 'Check blood group', message: 'Select a valid blood group.', ready: false };
  if (!row.name.trim() || !row.mobile.trim() || !row.bloodGroup) {
    return { label: 'Needs details', message: 'Add the name, mobile number and blood group.', ready: false };
  }
  const phone = validateCampaignMobile(row.mobile);
  if (!phone.ok) return { label: 'Check mobile', message: phone.error, ready: false };
  if (!isCampaignContactEmail(row.email) || row.email.trim().length > 254) return { label: 'Check email', message: 'Enter a valid email or leave it blank.', ready: false };
  if (parseCampaignDate(row.lastDonation, today) === undefined) return { label: 'Check last donation', message: 'Choose a past or current date.', ready: false };
  if (parseCampaignDate(row.dateOfBirth, birthLimits.latest, birthLimits.earliest) === undefined) {
    return { label: 'Check date of birth', message: 'Choose a date within the registration age range.', ready: false };
  }
  if (!row.selection && row.location.trim() && !validLocationText(row.location)) return { label: 'Check locality', message: 'Enter 2–160 characters.', ready: false };
  if (!row.selection) return { label: 'Confirm location', message: row.message || 'Select a verified locality.', ready: false };
  return row.status === 'retry' ? { label: 'Retry available', message: row.message, ready: true } : { label: 'Ready', ready: true };
}

async function requestJson<T>(url: string, method = 'GET', payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method, cache: 'no-store', signal,
    ...(payload && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error || 'The request could not be completed.');
  return result;
}
const validLocationText = (text: string) => text.trim().length >= 2 && text.trim().length <= 160;
const reviewMessage = (status: string) => status === 'ambiguous'
  ? 'Several places matched. Confirm the full locality.'
  : status === 'limited'
    ? 'Location results were incomplete. Type in the locality field to pick a match.'
    : 'No exact match. Check area, upazila and zilla.';

export function CampaignWorkspace() {
  const [role, setRole] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [rows, setRows] = useState<TableRow[]>([]);
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [paste, setPaste] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; label: string } | null>(null);
  const batchId = useRef<string | null>(null);
  const today = campaignToday();
  const birthLimits = useMemo(() => campaignBirthDateLimits(today), [today]);
  // Editing one field replaces only its row. Avoid revalidating 999 unchanged phone numbers.
  const statusFor = useMemo(() => {
    const cache = new WeakMap<TableRow, ReturnType<typeof rowStatus>>();
    return (row: TableRow) => {
      const status = cache.get(row) ?? rowStatus(row, today, birthLimits);
      cache.set(row, status);
      return status;
    };
  }, [today, birthLimits]);
  const statuses = rows.map(statusFor);
  const readyCount = statuses.filter(status => status.ready).length;
  const rowsToAdd = Math.min(CAMPAIGN_ROW_STEP, MAX_CAMPAIGN_ROWS - rows.length);

  useEffect(() => {
    setPreview(!['bloodnet.live', 'www.bloodnet.live'].includes(window.location.hostname));
    let active = true;
    requestJson<{ role: string }>('/api/campaign/session').then(result => {
      if (!active) return;
      setRole(result.role);
      setRows([]);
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
      setRows([]);
      setRole(result.user.role);
    } catch (error) { setNotice(errorText(error)); }
    finally { setWorking(false); }
  }

  const update = useCallback((id: string, field: keyof CampaignInput, value: string) => {
    setRows(previous => previous.map(row => row.id !== id ? row : {
      ...row, [field]: field === 'mobile' ? campaignLocalNumber(value) : value, status: undefined, message: undefined,
      ...(field === 'location' && { selection: undefined }),
    }));
    setConfirmed(false);
  }, []);

  function addRows(text: string) {
    try {
      const incoming = readCampaignTable(text);
      const existing = rows.filter(hasDetails);
      if (existing.length + incoming.length > MAX_CAMPAIGN_ROWS) throw new Error('The table can hold up to 1,000 rows. Start a new batch for additional donors.');
      setRows([...existing, ...incoming.map(row => ({ ...row, id: crypto.randomUUID() }))]);
      setPaste(''); setNotice('Added ' + incoming.length + ' rows for review.'); setConfirmed(false);
    } catch (error) { setNotice(errorText(error)); }
  }

  async function verifyLocations() {
    const locations = [...new Set(rows.filter(row => validLocationText(row.location) && !row.selection && row.status !== 'created').map(row => row.location.trim()))];
    if (!locations.length) { setNotice('Enter an unconfirmed locality of 2-160 characters to check.'); return; }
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

  const chooseLocation = useCallback((id: string, selection: Selection) => {
    setRows(previous => previous.map(row => row.id === id
      ? { ...row, location: selection.label, selection, status: undefined, message: undefined } : row));
    setConfirmed(false); setNotice('');
  }, []);

  const remove = useCallback((id: string) => {
    setRows(previous => previous.filter(row => row.id !== id));
    setConfirmed(false);
  }, []);

  async function publish() {
    if (!confirmed || !readyCount) return;
    const pending = rows.filter((_, index) => statuses[index].ready);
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
            email: row.email, dateOfBirth: row.dateOfBirth, token: row.selection?.token,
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
      const summary = published + (preview ? ' saved in this preview only. No changes to bloodnet.live.' : ' registered on BloodNet.');
      const snapshot = await requestJson<{ publicNetwork?: { individualBloodListings?: number } }>('/site-state.json').catch(() => null);
      const count = snapshot?.publicNetwork?.individualBloodListings;
      setNotice(summary + (typeof count === 'number' ? ' Active donors on this site: ' + count.toLocaleString('en') + '.' : '') + ' Check the status column for any errors.');
    } catch (error) { setNotice(published + ' registered so far. ' + errorText(error)); }
    finally { setWorking(false); setProgress(null); }
  }

  function newBatch() {
    if ((paste.trim() || rows.some(hasDetails)) && !window.confirm('Clear this table and start a new batch? Saved donors will remain registered.')) return;
    setRows([]); setConfirmed(false); setPaste(''); setNotice('');
    batchId.current = null;
  }

  async function signOut() {
    setWorking(true);
    try {
      await requestJson('/api/campaign/session', 'DELETE');
      setRows([]); setRole(null); setPaste(''); setConfirmed(false); setNotice('');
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
        {preview && <p className="rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">Local preview only. Registrations here do not update bloodnet.live. Use the live staff portal for new campaign donors.</p>}
        <CityOnlyReview />
        <section aria-label="Import options" className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button className={secondaryClass} type="button" disabled={working || rowsToAdd === 0} onClick={() => setRows(previous => [
              ...previous, ...Array.from({ length: Math.min(CAMPAIGN_ROW_STEP, MAX_CAMPAIGN_ROWS - previous.length) }, empty),
            ])}>Add {rowsToAdd || CAMPAIGN_ROW_STEP} rows</button>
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
            <p className="mt-2">Column order: name, mobile, blood group, location, last donation, email, date of birth. The last three columns are optional. Quote locations containing commas in CSV. Use YYYY-MM-DD for dates.</p>
            <textarea className={inputClass + ' mt-2'} aria-label="Paste donor rows" rows={4} value={paste} disabled={working} onChange={event => setPaste(event.target.value)} />
            <button className={secondaryClass + ' mt-2'} type="button" disabled={working || !paste.trim()} onClick={() => addRows(paste)}>Add pasted rows</button>
          </details>
        </section>
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{CAMPAIGN_LOCATION_HINT}</p>
        <p className="text-sm text-slate-700">Ready rows can be published after staff confirmation. Registered rows have been saved. Duplicate rows already belong to an existing BloodNet record.</p>
        <div className="max-h-[65vh] overflow-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[1160px] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-left">
              <tr>{['Row','Name','Mobile','Blood group','Locality','Last donation (optional)','Email (optional)','Date of birth (optional)','Status',''].map((column, i) => <th scope="col" key={i} className="px-2 py-3 font-semibold">{column}</th>)}</tr>
            </thead>
            <tbody>{!rows.length && <tr><td colSpan={10} className="p-6 text-center text-slate-600">Add 100 rows, paste data or open a CSV to start a batch.</td></tr>}
            {rows.map((row, i) => <DonorRow key={row.id} row={row} i={i} working={working} today={today}
              birthLimits={birthLimits} status={statuses[i]} update={update} chooseLocation={chooseLocation} remove={remove} />)}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-700">The donor supplies and verifies their account email when claiming their profile. Staff can leave this column blank. Only an email verified by the donor is saved to the account.</p>
          <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" className="mt-1" checked={confirmed} disabled={working} onChange={event => setConfirmed(event.target.checked)} />I called the listed numbers, confirmed the selected locations, and have permission to publish these donors with availability on.</label>
          <button type="button" className={primaryClass} disabled={working || !confirmed || !readyCount} onClick={publish}>Register {readyCount} ready {readyCount === 1 ? 'donor' : 'donors'}</button>
          {progress && <div className="space-y-1 text-sm" role="status"><p>{progress.label} · {progress.current} / {progress.total}</p><progress value={progress.current} max={progress.total} className="w-full" /></div>}
          {notice && <p role="status" className="text-sm">{notice}</p>}
        </div>
      </div>
    </main>
  );
}

const errorText = (error: unknown) => error instanceof Error ? error.message : 'The request could not be completed.';

type RowProps = {
  row: TableRow;
  i: number;
  working: boolean;
  today: string;
  birthLimits: ReturnType<typeof campaignBirthDateLimits>;
  status: ReturnType<typeof rowStatus>;
  update: (id: string, field: keyof CampaignInput, value: string) => void;
  chooseLocation: (id: string, selection: Selection) => void;
  remove: (id: string) => void;
};

const DonorRow = memo(function DonorRow({ row, i, working, today, birthLimits, status, update, chooseLocation, remove }: RowProps) {
  const locked = working || row.status === 'created';
  const field = (key: keyof CampaignInput, label: string, type = 'text', bounds?: { min: string; max: string }) => <input aria-label={label + ' row ' + (i + 1)} type={type} value={row[key]} className={inputClass} disabled={locked} {...bounds} onChange={event => update(row.id, key, event.target.value)} />;
  return <tr className="border-t border-slate-100 align-top">
    <td className="px-2 py-2 text-slate-600">{i + 1}</td>
    <td className="min-w-32 p-1.5">{field('name','Donor name')}</td>
    <td className="min-w-44 p-1.5">
      <div className="flex rounded border border-slate-300 bg-white focus-within:border-teal-700 focus-within:outline-2 focus-within:outline-teal-700">
        <span className="border-r border-slate-300 bg-slate-50 px-2 py-1.5 text-xs font-semibold" title={CAMPAIGN_PHONE.country_name}>{CAMPAIGN_PHONE.dial_code}</span>
        <input aria-label={'Mobile row ' + (i + 1) + ' (Bangladesh +880)'} type="tel" inputMode="numeric" autoComplete="off" value={row.mobile} placeholder="1XXXXXXXXX" maxLength={32} disabled={locked} className="w-full min-w-0 px-2 py-1.5 text-sm outline-none" onChange={event => update(row.id, 'mobile', event.target.value)} />
      </div>
    </td>
    <td className="w-24 p-1.5"><select aria-label={'Blood group row ' + (i + 1)} className={inputClass} value={row.bloodGroup} disabled={locked} onChange={event => update(row.id,'bloodGroup',event.target.value)}><option value="">Select</option>{CAMPAIGN_BLOOD_GROUPS.map(group => <option key={group}>{group}</option>)}</select></td>
    <td className="min-w-60 p-1.5"><LocalityField row={row} i={i} locked={locked} update={update} chooseLocation={chooseLocation} /></td>
    <td className="w-36 p-1.5">{field('lastDonation','Last donation','date',{ min: '1900-01-01', max: today })}</td>
    <td className="w-36 p-1.5">{field('email','Optional email','email')}</td>
    <td className="w-36 p-1.5">{field('dateOfBirth','Optional date of birth','date',{ min: birthLimits.earliest, max: birthLimits.latest })}</td>
    <td className={'min-w-36 p-2 text-xs ' + (status.ready || row.status === 'created' ? 'text-teal-800' : 'text-slate-700')}>
      <span className="font-semibold">{status.label}</span>
      {status.message && <span className="mt-0.5 block">{status.message}</span>}
    </td>
    <td className="p-2"><button type="button" aria-label={'Remove row ' + (i + 1)} disabled={working} className="text-slate-600 underline" onClick={() => remove(row.id)}>Remove</button></td>
  </tr>;
});

function LocalityField({ row, i, locked, update, chooseLocation }: Pick<RowProps, 'row' | 'i' | 'update' | 'chooseLocation'> & { locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Selection[]>([]);
  const [active, setActive] = useState(-1);
  const [feedback, setFeedback] = useState('');
  const list = 'locality-' + row.id;
  const query = open && !locked && !row.selection && validLocationText(row.location) ? row.location : '';

  useEffect(() => {
    setOptions([]); setActive(-1); setFeedback('');
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setFeedback('Searching…');
      try {
        const result = await requestJson<{ selections: Selection[] }>('/api/campaign/locations?text=' + encodeURIComponent(query.trim()), 'GET', undefined, controller.signal);
        if (controller.signal.aborted) return;
        setOptions(result.selections);
        setFeedback(result.selections.length ? '' : 'No match. Add the upazila or zilla.');
      } catch (error) {
        if (!controller.signal.aborted) setFeedback(errorText(error));
      }
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  useEffect(() => {
    if (active >= 0) document.getElementById(list + '-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [active, list]);

  function select(option: Selection) {
    chooseLocation(row.id, option);
    setOpen(false);
  }
  const visible = Boolean(query && options.length);
  return <div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <input aria-label={'Location row ' + (i + 1)} value={row.location} className={inputClass} disabled={locked}
      placeholder="Area, upazila, zilla" autoComplete="off" role="combobox" aria-autocomplete="list"
      aria-expanded={visible} aria-controls={visible ? list : undefined}
      aria-activedescendant={visible && active >= 0 ? list + '-' + active : undefined}
      onFocus={() => setOpen(true)}
      onChange={event => { setOptions([]); setActive(-1); setOpen(true); update(row.id, 'location', event.target.value); }}
      onKeyDown={event => {
        if (event.key === 'Escape') setOpen(false);
        if (!visible) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setActive(index => event.key === 'ArrowDown' ? (index + 1) % options.length : (index <= 0 ? options.length : index) - 1);
        }
        if (event.key === 'Enter' && options[active]) { event.preventDefault(); select(options[active]); }
      }} />
    {row.selection && <p className="mt-1 text-xs text-teal-800">{row.selection.label}{row.selection.area === false && <strong className="block text-amber-900">City only · no specific area</strong>}</p>}
    {query && feedback && <p role="status" className="mt-1 text-xs">{feedback}</p>}
    {visible && <div id={list} role="listbox" aria-label="Matching localities" className="mt-1 max-h-44 overflow-auto rounded border border-slate-200">
      {options.map((option, index) => <button key={option.token} id={list + '-' + index}
        type="button" tabIndex={-1} role="option" aria-selected={active === index}
        className="block w-full p-2 text-left text-xs hover:bg-teal-50 aria-selected:bg-teal-100"
        onMouseDown={event => event.preventDefault()} onClick={() => select(option)}>{option.label}{option.area === false && <span className="ml-2 text-amber-900">City only</span>}</button>)}
    </div>}
  </div>;
}

type SavedRow = { id: string; name: string; city: string; ending: string };

function CityOnlyReview() {
  const [rows, setRows] = useState<SavedRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState<TableRow | null>(null);
  async function load() {
    setBusy(true); setMessage('');
    try {
      const result = await requestJson<{ rows: SavedRow[] }>('/api/campaign/donors');
      setRows(result.rows);
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft?.selection?.area || busy) return;
    setBusy(true); setMessage('');
    try {
      await requestJson('/api/campaign/donors', 'PATCH', { id: draft.id, token: draft.selection.token });
      setRows(previous => previous?.filter(row => row.id !== draft.id) ?? null);
      setMessage('Area saved for ' + draft.name + '. The donor count is unchanged.');
      setDraft(null);
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
    <button type="button" className="font-semibold text-teal-800" aria-expanded={rows !== null} disabled={busy}
      onClick={() => { if (rows) { setRows(null); setDraft(null); setMessage(''); } else void load(); }}>
      {rows ? 'Close location review' : 'Review saved city-only registrations'} {busy && '…'}
    </button>
    {message && <p className="mt-2" role="status">{message}</p>}
    {rows && <>
      <p className="my-2">{rows.length} unclaimed registrations from your staff account. Match the name and last four digits with your notes. Confirm only a known area in the same district.</p>
      <div className="max-h-96 overflow-auto">
        {rows.map((row, i) => <div key={row.id} className="grid items-start gap-2 border-t border-slate-200 py-2 sm:grid-cols-[1fr_1.4fr_auto]">
          <div><strong>{row.name}</strong> · ••••{row.ending}<br/>{row.city}</div>
          {draft?.id === row.id ? <>
            <LocalityField row={draft} i={i} locked={busy}
              update={(_, __, location) => setDraft({ ...draft, location, selection: undefined })}
              chooseLocation={(_, selection) => setDraft({ ...draft, location: selection.label, selection })} />
            <div className="flex gap-2">
              <button type="button" className={primaryClass} disabled={busy || !draft.selection?.area} onClick={save}>Confirm area</button>
              <button type="button" className={secondaryClass} disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
            </div>
          </> : <button type="button" className="justify-self-start font-semibold text-teal-800 underline" disabled={busy || !!draft}
            onClick={() => { setMessage(''); setDraft({ ...emptyFields, id: row.id, name: row.name }); }}>Add area</button>}
        </div>)}
      </div>
    </>}
  </section>;
}
