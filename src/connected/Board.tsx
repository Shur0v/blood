'use client';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { categories, transitions, Cell } from './rules';
import { areas, districts, divisions } from './areas';

const AreaMap = dynamic(() => import('./AreaMap'), { ssr: false });
type Report = {
  id: string;
  area: string;
  state: string;
  category: string;
  description: string;
  createdAt: string;
  observed: string;
  assigned: string;
  photos: string[];
  events: { state: string; at: string; actor: string; note: string }[];
};
const label = (id: string) => areas.find((a) => a.id === id)?.label;
export default function Board({ official = false, staff = false }: { official?: boolean; staff?: boolean }) {
  const [login, gate] = useState(false),
    [msg, say] = useState(''),
    [tab, open] = useState('Overview'),
    [days, period] = useState('7'),
    [area, where] = useState(''),
    [cat, filter] = useState(''),
    [state, status] = useState(''),
    [sort, order] = useState('new'),
    [cursor, page] = useState(''),
    [refresh, reload] = useState(0);
  const [stats, set] = useState<{
      rows: Cell[];
      scope: string;
      end: number;
      days: number;
      refreshed: string;
      limited: boolean;
    }>(),
    [queue, show] = useState<{
      rows: Report[];
      more: boolean;
      limited: boolean;
      assignees: { id: string; admin_id: string }[];
    }>();
  const review = !official && ['Reports', 'Referrals'].includes(tab);
  const base = official
    ? '/api/government/incidents'
    : staff
      ? '/api/incidents/review'
      : '/api/admin/incidents';
  useEffect(() => {
    const ctrl = new AbortController();
    set(undefined);
    show(undefined);
    if (login) return;
    const query = new URLSearchParams({
      days,
      category: cat,
      area,
      state: tab === 'Referrals' ? 'Referred' : state,
      sort,
      before: cursor,
    });
    fetch(base + (review ? '' : '/map') + '?' + query, { signal: ctrl.signal, cache: 'no-store' })
      .then(async (res) => {
        if (official && res.status === 401) {
          gate(true);
          return;
        }
        const data = await res.json();
        if (!res.ok) throw Error(data.error);
        if (!ctrl.signal.aborted) {
          say('');
          if (review) show(data);
          else set(data);
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) say(e.message);
      });
    return () => ctrl.abort();
  }, [login, days, refresh, base, review, tab, cat, area, state, sort, cursor, official]);
  const cells =
    stats?.rows.filter(
      (c) => c.area.startsWith(area) && (!cat || cat === c.category) && (!state || state === c.state),
    ) || [];
  const [previous, compare] = useState(false);
  const counts: Record<string, number> = {};
  for (const cell of cells)
    counts[cell.area] = (counts[cell.area] || 0) + (previous ? (cell.previous ?? 0) : cell.count);
  const scope = stats?.scope || 'BGD';
  return (
    <main className="operations">
      <h1>Community intelligence</h1>
      <p>Bangladesh · Observations require investigation. Color represents report volume.</p>
      {msg && <output>{msg}</output>}
      {login ? (
        <section>
          <h2>Government viewer sign-in</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await fetch('/api/government/session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
              });
              if (res.ok) gate(false);
              else say('Check account, password and current authenticator code.');
            }}
          >
            <label>
              Institutional ID
              <input name="id" required />
            </label>
            <label>
              Password
              <input type="password" name="password" required />
            </label>
            <label>
              Authenticator code
              <input name="code" required pattern="[0-9]{6}" />
            </label>
            <button>Sign in</button>
          </form>
        </section>
      ) : (
        <>
          <div className="row">
            {['Overview', 'Map', 'Reports', 'Trends', 'Referrals'].map((v) => (
              <button
                key={v}
                aria-pressed={tab === v}
                onClick={() => {
                  open(v);
                  compare(false);
                  page('');
                  status(v === 'Referrals' ? 'Referred' : '');
                }}
              >
                {v}
              </button>
            ))}
            <button onClick={() => reload(refresh + 1)}>Refresh</button>
            {official && (
              <button
                onClick={async () => {
                  await fetch('/api/government/session', { method: 'DELETE' });
                  gate(true);
                }}
              >
                Sign out
              </button>
            )}
          </div>
          <section>
            <div className="row">
              <label>
                Division
                <select
                  value={area.slice(0, 7)}
                  onChange={(e) => {
                    where(e.target.value);
                    page('');
                  }}
                >
                  <option value="">All permitted</option>
                  {divisions
                    .filter(([id]) => id.startsWith(scope) || scope.startsWith(id))
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                District
                <select
                  value={area.length >= 11 ? area.slice(0, 11) : ''}
                  onChange={(e) => {
                    where(e.target.value || area.slice(0, 7));
                    page('');
                  }}
                >
                  <option value="">All permitted</option>
                  {districts
                    .filter(
                      ([id]) =>
                        (id.startsWith(scope) || scope.startsWith(id)) && id.startsWith(area.slice(0, 7)),
                    )
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Area
                <select
                  value={area.length > 11 ? area : ''}
                  onChange={(e) => {
                    where(e.target.value || area.slice(0, 11));
                    page('');
                  }}
                >
                  <option value="">All areas</option>
                  {areas
                    .filter((a) => a.id.startsWith(scope) && a.id.startsWith(area.slice(0, 11)))
                    .map((a) => (
                      <option value={a.id} key={a.id}>
                        {a.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Category
                <select
                  value={cat}
                  onChange={(e) => {
                    filter(e.target.value);
                    page('');
                  }}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              {!review && (
                <label>
                  Period
                  <select value={days} onChange={(e) => period(e.target.value)}>
                    {['7', '30', '90'].map((n) => (
                      <option value={n} key={n}>
                        {official ? Math.floor(+n / 7) + ' completed weeks' : n + ' days'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(review || official) && tab !== 'Referrals' && (
                <label>
                  Status
                  <select
                    value={state}
                    onChange={(e) => {
                      status(e.target.value);
                      page('');
                    }}
                  >
                    <option value="">All</option>
                    {Object.keys(transitions).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
              {review && (
                <button
                  onClick={() => {
                    order(sort === 'new' ? 'old' : 'new');
                    page('');
                  }}
                >
                  {sort === 'new' ? 'Newest first' : 'Oldest first'}
                </button>
              )}
            </div>
          </section>
          {stats && (
            <section>
              <h2>
                {cells.reduce((n, c) => n + (previous ? (c.previous ?? 0) : c.count), 0)} displayed reports ·{' '}
                {previous ? 'Previous period' : 'Current period'}
              </h2>
              <small>
                Refreshed {new Date(stats.refreshed).toLocaleString()} ·{' '}
                {stats.limited && 'Assigned cases only · '}Period ends {new Date(stats.end).toLocaleString()}{' '}
                ·{' '}
                {official
                  ? 'Only weekly area, category and status cells with 5+ reporting accounts are included. Hidden values are excluded from all totals.'
                  : 'Excludes rejected and duplicated reports.'}
              </small>
              {tab === 'Overview' && (
                <div className="districtCards">
                  <div>
                    Areas shown
                    <b>
                      {
                        new Set(cells.filter((c) => (previous ? c.previous : c.count)).map((c) => c.area))
                          .size
                      }
                    </b>
                  </div>
                  <div>
                    Categories
                    <b>
                      {
                        new Set(cells.filter((c) => (previous ? c.previous : c.count)).map((c) => c.category))
                          .size
                      }
                    </b>
                  </div>
                  {!official && (
                    <div>
                      Current review flags<b>{cells.filter((c) => c.flag).length}</b>
                    </div>
                  )}
                </div>
              )}
              {tab === 'Trends' && (
                <div className="districtCards">
                  {categories.map((category) => {
                    const included = cells.filter((c) => c.category === category);
                    if (!included.length) return null;
                    const latest = included.reduce((n, c) => n + c.count, 0),
                      prior = included.reduce((n, c) => n + (c.previous || 0), 0);
                    return (
                      <div key={category}>
                        {category}
                        <b>
                          {prior || '—'} → {latest || '—'}
                        </b>
                        <span>
                          {prior && latest
                            ? (latest > prior ? '+' : '') + (latest - prior) + ' reports'
                            : official
                              ? 'Insufficient data'
                              : latest
                                ? 'New activity'
                                : 'No new activity'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {!cells.length && <p>No displayable observations in this period and scope.</p>}
              {['Overview', 'Map'].includes(tab) && (
                <div className="row">
                  <button aria-pressed={!previous} onClick={() => compare(false)}>
                    Current period
                  </button>
                  <button aria-pressed={previous} onClick={() => compare(true)}>
                    Previous period
                  </button>
                </div>
              )}
              {['Overview', 'Map'].includes(tab) && (
                <AreaMap
                  counts={counts}
                  select={(id) => {
                    if (id.startsWith(scope)) where(id);
                  }}
                />
              )}
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      {['Area', 'Category', 'Status', 'Current', 'Previous', 'Change'].map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cells
                      .slice()
                      .sort((a, b) => Number(b.flag) - Number(a.flag) || b.count - a.count)
                      .map((c) => (
                        <tr key={c.area + c.category + c.state}>
                          <td>{label(c.area)}</td>
                          <td>{c.category}</td>
                          <td>
                            {c.state}
                            {!official && ' · ' + c.accounts + ' reporters'}
                          </td>
                          <td>{c.count || '—'}</td>
                          <td>{c.previous ?? '—'}</td>
                          <td>
                            {c.previous && c.count
                              ? Math.round((100 * (c.count - c.previous)) / c.previous) + '%'
                              : official
                                ? '—'
                                : c.count
                                  ? 'New'
                                  : 'Inactive'}{' '}
                            {c.flag && '· Review'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {queue && !queue.rows.length && <section>No matching reports.</section>}
          {queue?.rows.map((r) => (
            <section key={r.id}>
              <h2>
                {r.category} · {r.state}
              </h2>
              <small>
                {r.id} · {label(r.area)} · Submitted {new Date(r.createdAt).toLocaleString()} · Observed{' '}
                {new Date(r.observed).toLocaleString()} · {r.assigned || 'Unassigned'}
              </small>
              <p>{r.description}</p>
              {r.photos.map((id, i) => (
                <a href={base + '?photo=' + id} target="_blank" rel="noreferrer" key={id}>
                  View private photo {i + 1}
                </a>
              ))}
              <details>
                <summary>History</summary>
                {r.events.map((e) => (
                  <p key={e.at}>
                    {e.at} · {e.actor} · {e.state} · {e.note}
                  </p>
                ))}
              </details>
              {(!queue.limited || ['Pending', 'Reviewing', 'Information requested'].includes(r.state)) && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const data = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v));
                    const res = await fetch(base + (staff ? '?id=' : '/') + r.id, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(data),
                    });
                    if (res.ok) reload(refresh + 1);
                    else say((await res.json()).error);
                  }}
                >
                  <select name="state" aria-label="Next state">
                    {[...transitions[r.state], r.state]
                      .filter(
                        (v) =>
                          !queue.limited ||
                          [
                            'Reviewing',
                            'Information requested',
                            'Accepted',
                            'Rejected',
                            'Duplicate',
                          ].includes(v),
                      )
                      .map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                  </select>
                  {!queue.limited && (
                    <label>
                      Assignment
                      <select name="assigned">
                        <option value="">Keep current assignment</option>
                        {queue.assignees.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.admin_id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <input
                    name="reference"
                    maxLength={250}
                    placeholder="Referral destination or authority confirmation reference"
                  />
                  <input name="duplicate" placeholder="Original report ID for duplicate" />
                  <textarea
                    name="note"
                    required
                    minLength={3}
                    placeholder="Review notes, referral destination or authority reference"
                  />
                  <button>Record decision</button>
                </form>
              )}
            </section>
          ))}
          <div className="row">
            {cursor && <button onClick={() => page('')}>First page</button>}
            {queue?.more && (
              <button onClick={() => page(queue.rows[queue.rows.length - 1].id)}>Next page</button>
            )}
          </div>
        </>
      )}
    </main>
  );
}
