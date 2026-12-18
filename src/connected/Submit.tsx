'use client';
import { useEffect, useState } from 'react';
import { areas } from './areas';
import { categories } from './rules';

type Mine = { id: string; state: string; category: string; createdAt: string; area: string };
export default function Submit() {
  const [rows, set] = useState<Mine[]>(),
    [notice, say] = useState(''),
    [busy, lock] = useState(false),
    [ref, key] = useState(''),
    [signed, auth] = useState(true);
  async function load() {
    try {
      const res = await fetch('/api/incidents/mine', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        auth(false);
        return;
      }
      if (!res.ok) throw Error();
      set(await res.json());
    } catch {
      say('Could not load reports. Reload to retry.');
    }
  }
  useEffect(() => {
    key(crypto.randomUUID());
    void load();
  }, []);
  return (
    <main className="operations">
      <a href="/">← BloodNet</a>
      <h1>Report a community issue</h1>
      <p>
        Bangladesh · Staff review submissions before referral. For immediate danger contact local emergency
        services directly. This form is reviewed asynchronously.
      </p>
      {!signed ? (
        <a className="action" href="/">
          Sign in on BloodNet to report
        </a>
      ) : (
        rows && (
          <section>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const form = e.currentTarget,
                  data = new FormData(form);
                const area = areas.find((a) => a.label === data.get('area'));
                if (!area) {
                  say('Choose an exact area from the list.');
                  return;
                }
                data.set('area', area.id);
                data.set('id', ref);
                const photos = data.getAll('photos') as File[];
                if (photos.length > 3 || photos.some((f) => f.size > 5242880)) {
                  say('Choose up to three photos, each at most 5 MB.');
                  return;
                }
                lock(true);
                try {
                  const date = String(data.get('date')),
                    time = data.get('time') || '00:00';
                  data.set('observed', new Date(date + 'T' + time + ':00+06:00').toISOString());
                  const res = await fetch('/api/incidents', { method: 'POST', body: data });
                  const body = await res.json();
                  if (!res.ok) {
                    say(body.error);
                    return;
                  }
                  form.reset();
                  key(crypto.randomUUID());
                  say('Submitted for review · ' + body.id);
                  await load();
                } catch {
                  say('Unable to confirm. Retry this submission.');
                } finally {
                  lock(false);
                }
              }}
            >
              <label>
                What happened?
                <select name="category" required defaultValue="">
                  <option value="" disabled>
                    Select category
                  </option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Affected area
                <input
                  name="area"
                  required
                  list="places"
                  placeholder="Search upazila, city corporation or district"
                />
              </label>
              <datalist id="places">
                {areas.map((a) => (
                  <option key={a.id} value={a.label} />
                ))}
              </datalist>
              <div className="row">
                <label>
                  Observed on (Bangladesh)
                  <input type="date" required name="date" />
                </label>
                <label>
                  Time (optional)
                  <input type="time" name="time" />
                </label>
              </div>
              <label>
                What did you observe? Leave out names, contact details and medical records.
                <textarea required name="description" minLength={20} maxLength={2000} rows={5} />
              </label>
              <label>
                Optional photos · 3 maximum, 5 MB each. Avoid faces and identifying details.
                <input type="file" name="photos" multiple accept="image/jpeg,image/webp,image/png" />
              </label>
              <label>
                <input type="checkbox" name="faith" required /> I am submitting this observation in good
                faith.
              </label>
              <button disabled={busy}>{busy ? 'Submitting…' : 'Submit for review'}</button>
            </form>
          </section>
        )
      )}
      {notice && <output>{notice}</output>}
      {rows && (
        <section>
          <h2>My reports</h2>
          {rows.length === 0 && 'No reports yet.'}
          {rows.map((r) => (
            <div key={r.id}>
              <b>
                {r.category} · {r.state}
              </b>
              <p>
                {areas.find((a) => a.id === r.area)?.label} · {new Date(r.createdAt).toLocaleDateString()}
              </p>
              {r.id}
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
