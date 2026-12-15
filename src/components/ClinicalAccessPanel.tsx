'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

type Visit = {
  id: string; createdAt: string; expiresAt: string; canManage: boolean; revoked: boolean; government: boolean;
  permissions: { reports: boolean; prescriptions: boolean };
  doctor: { name: string; registration: string };
  practice: { name: string; address: string; region: string };
  events: { section: string; openedAt: string; file: boolean }[];
};
type History = { accessCount: number; nextCursor: string | null; visits: Visit[] };
const endpoint = '/api/users/me/clinical-visits';
const actionClass = 'min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50';
const formatDate = (value: string) => new Date(value).toLocaleString();

export default function ClinicalAccessPanel({ userId }: { userId: string }) {
  const [history, setHistory] = useState<History | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const headers = { 'X-BloodNet-Profile': userId };

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    async function load() {
      try {
        const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store',
          headers: { 'X-BloodNet-Profile': userId }, signal: controller.signal });
        const payload = await response.json();
        if (!response.ok || !payload.success) throw new Error(payload.message || 'Could not load access history.');
        if (!controller.signal.aborted) setHistory(payload.data);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Try again.');
      } finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void load();
    return () => controller.abort();
  }, [userId]);

  async function read(before?: string) {
    const response = await fetch(before ? `${endpoint}?before=${encodeURIComponent(before)}` : endpoint,
      { credentials: 'same-origin', cache: 'no-store', headers });
    const payload = await response.json();
    if (!response.ok || !payload.success) throw new Error(payload.message || 'Could not load access history.');
    const next: History = payload.data;
    setHistory(previous => before && previous ? { ...next, visits: [...previous.visits, ...next.visits] } : next);
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await task(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'Try again.'); }
    finally { setBusy(false); }
  }

  async function change(visitId: string, sections?: Visit['permissions']) {
    const response = await fetch(endpoint, { method: 'PATCH', credentials: 'same-origin',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(sections ? { action: 'grant', visitId, ...sections } : { action: 'revoke', visitId }) });
    const payload = await response.json();
    if (!response.ok || !payload.success) throw new Error(payload.message || 'Could not change access.');
    await read();
  }

  return <details className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-800">
    <summary className="cursor-pointer font-semibold"><ShieldCheck size={17} className="mr-2 inline"/>Doctor access and visit permissions
      {!!history?.accessCount && <span className="ml-2 text-sm font-normal">· {history.accessCount} {history.accessCount === 1 ? 'visit' : 'visits'} with record access</span>}
    </summary>
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm">{busy ? 'Working…' : history ? `${history.accessCount} visits with record access` : 'Access history'}</p>
        <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => read())}>Refresh access history</button>
      </div>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      {history && !history.visits.length && <p className="text-sm">No clinical visits recorded.</p>}
      {history?.visits.map(visit => <details key={visit.id} className="rounded-lg border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold">{visit.doctor.name} · {formatDate(visit.createdAt)}</summary>
        <div className="mt-3 space-y-3 text-sm">
          <dl className="grid gap-2 sm:grid-cols-2">
            <div><dt className="font-semibold">Doctor registration</dt><dd>{visit.doctor.registration}</dd></div>
            <div><dt className="font-semibold">Approved practice</dt><dd>{visit.practice.name} · {visit.practice.address} · {visit.practice.region}</dd></div>
          </dl>
          <p>{visit.revoked ? 'Access revoked' : visit.canManage ? `Visit access ends ${formatDate(visit.expiresAt)}` : 'Visit access ended'}</p>
          {visit.government && <p>Verified government practice assignment</p>}
          {visit.events.length ? <ul className="list-disc pl-5">{visit.events.map((event, index) =>
            <li key={index}>{event.section === 'reports' ? 'Reports' : 'Prescriptions'}{event.file ? ' file' : ' timeline'} opened {formatDate(event.openedAt)}</li>)}</ul> : <p>No recorded opens.</p>}
          {visit.canManage && <div className="space-y-2">
            {!visit.government && <form key={`${visit.permissions.reports}:${visit.permissions.prescriptions}`} className="flex flex-wrap items-center gap-3"
              onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); void run(() =>
                change(visit.id, { reports: fields.has('reports'), prescriptions: fields.has('prescriptions') })); }}>
              <label><input type="checkbox" name="reports" defaultChecked={visit.permissions.reports}/> Reports</label>
              <label><input type="checkbox" name="prescriptions" defaultChecked={visit.permissions.prescriptions}/> Prescriptions</label>
              <button className={actionClass} disabled={busy}>Save access for this visit</button>
            </form>}
            <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => change(visit.id))}>End visit access</button>
          </div>}
        </div>
      </details>)}
      {history?.nextCursor && <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => read(history.nextCursor ?? undefined))}>Load earlier visits</button>}
    </div>
  </details>;
}
