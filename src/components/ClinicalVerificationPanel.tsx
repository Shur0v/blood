'use client';

import { useState, type FormEvent } from 'react';

type ReviewType = 'doctor' | 'practice' | 'assignment';
type ReviewItem = {
  id: string; name?: string; region?: string; address?: string; partner_subject?: string; registration?: string;
  verified_until: string; revoked_at: string | null;
  Doctor?: { name: string }; Practice?: { name: string; region: string };
};
type Reviews = { doctors: ReviewItem[]; practices: ReviewItem[]; assignments: ReviewItem[] };
const endpoint = '/api/admin/clinical-verification';
const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2';
const fields = {
  doctor: [['subject','Prescribe account subject'],['registration','BM&DC registration number'],['name','Doctor name']],
  practice: [['name','Practice name'],['address','Practice address'],['region','Bangladesh district or region']],
  assignment: [],
};
const itemLabel = (item: ReviewItem) => item.Doctor && item.Practice
  ? item.Doctor.name + ' · ' + item.Practice.name + ' · ' + item.Practice.region
  : [item.name, item.registration, item.address, item.region].filter(Boolean).join(' · ');

export default function ClinicalVerificationPanel() {
  const [reviews, setReviews] = useState<Reviews | null>(null);
  const [type, setType] = useState<ReviewType>('doctor');
  const [revocation, setRevocation] = useState<{ type: ReviewType; item: ReviewItem } | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [practiceId, setPracticeId] = useState('');
  const practice = reviews?.practices.find(item => item.id === practiceId);

  async function read(search = query) {
    const response = await fetch(endpoint + '?q=' + encodeURIComponent(search), { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok || !payload.success) throw new Error(payload.message || 'Unable to load clinical reviews.');
    setReviews(payload.data);
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await task(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'Clinical review failed.'); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (revocation) Object.assign(data, { action: 'revoke', type: revocation.type, id: revocation.item.id });
    else {
      data.action = type;
      if (type === 'practice' && practiceId) data.id = practiceId;
      for (const field of ['verifiedUntil', 'governmentUntil']) {
        if (data[field]) data[field] = new Date(data[field]).toISOString();
        else delete data[field];
      }
      if (!data.governmentEvidence) delete data.governmentEvidence;
    }
    void run(async () => {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || 'Unable to save clinical review.');
      form.reset();
      setRevocation(null);
      setPracticeId('');
      await read('');
      setQuery('');
      setNotice('Clinical verification saved.');
    });
  }

  return <details className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700"
    onToggle={event => { if (event.currentTarget.open && !reviews && !busy) void run(() => read()); }}>
    <summary className="cursor-pointer font-semibold">Bangladesh clinical verification</summary>
    <p className="text-sm">Review the doctor, each practice and their assignment separately. Use references to evidence kept in the approved verification workflow.</p>
    <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void run(() => read()); }}>
      <input aria-label="Find a verified doctor or practice" className={inputClass + ' sm:w-72'} value={query} maxLength={120} onChange={event => setQuery(event.target.value)}/>
      <button className="admin-action" disabled={busy}>Find verification records</button>
    </form>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {reviews && <ul className="max-h-64 space-y-2 overflow-auto text-sm">
      {(['doctor','practice','assignment'] as const).flatMap(kind => reviews[kind === 'practice' ? 'practices' : kind === 'doctor' ? 'doctors' : 'assignments'].map(item =>
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-2 dark:border-slate-700">
          <span>{itemLabel(item)} · {item.revoked_at ? 'Revoked' : 'Expires ' + new Date(item.verified_until).toLocaleDateString()}</span>
          {!item.revoked_at && <button type="button" className="admin-action" disabled={busy} onClick={() => setRevocation({ type: kind, item })}>Revoke {kind}</button>}
        </li>))}
    </ul>}
    <form className="grid gap-3 sm:grid-cols-2" key={revocation?.item.id ?? type} onSubmit={save}>
      {revocation ? <div className="sm:col-span-2"><p>Revoke {itemLabel(revocation.item)}?</p><button type="button" className="admin-action mt-2" onClick={() => setRevocation(null)}>Cancel</button></div> : <>
        <label>Verification type<select className={inputClass} value={type} onChange={event => setType(event.target.value as ReviewType)}>
          <option value="doctor">Doctor</option><option value="practice">Practice</option><option value="assignment">Doctor at a practice</option>
        </select></label>
        {type === 'practice' && <label>Practice to renew<select className={inputClass} value={practiceId} onChange={event => setPracticeId(event.target.value)}>
          <option value="">New practice</option>{reviews?.practices.map(item => <option key={item.id} value={item.id}>{itemLabel(item)}</option>)}
        </select></label>}
        {fields[type].map(([name, label]) => <label key={name + practiceId}>{label}<input className={inputClass} name={name} maxLength={name === 'address' ? 300 : 160} required
          defaultValue={type === 'practice' ? practice?.[name as 'name' | 'region' | 'address'] : undefined} readOnly={type === 'practice' && Boolean(practice) && name !== 'name'}/></label>)}
        {type === 'assignment' && <>
          <label>Doctor<select className={inputClass} name="doctorId" required><option value="">Choose a doctor</option>{reviews?.doctors.filter(item => !item.revoked_at && Date.parse(item.verified_until) > Date.now()).map(item => <option key={item.id} value={item.id}>{itemLabel(item)}</option>)}</select></label>
          <label>Practice<select className={inputClass} name="practiceId" required><option value="">Choose a practice</option>{reviews?.practices.filter(item => !item.revoked_at && Date.parse(item.verified_until) > Date.now()).map(item => <option key={item.id} value={item.id}>{itemLabel(item)}</option>)}</select></label>
          <label>Government affiliation evidence (optional)<input className={inputClass} name="governmentEvidence" maxLength={240}/></label>
          <label>Government affiliation expiry<input className={inputClass} type="datetime-local" name="governmentUntil"/></label>
        </>}
        <label>Verification evidence reference<input className={inputClass} name="evidence" maxLength={240} required/></label>
        <label>Verification expiry<input className={inputClass} type="datetime-local" name="verifiedUntil" required/></label>
      </>}
      <label>Confirm admin password<input type="password" autoComplete="current-password" className={inputClass} name="password" required/></label>
      <button className="admin-action self-end" disabled={busy}>{revocation ? 'Confirm revocation' : 'Save verification'}</button>
    </form>
  </details>;
}
