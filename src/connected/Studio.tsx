'use client';
import { useEffect, useState } from 'react';
import { catalog, Chapter } from './catalog';
import { areas, districts } from './areas';
import './connected.css';
type Library = {
  draft: Chapter[];
  staff: { id: string; admin_id: string }[];
  grants: { id: string; role: string; expires: string }[];
  updated: string | null;
  live: boolean;
  accounts: { id: string; scopes: string[]; expires: string; revoked: boolean; disabled: boolean }[];
  events: { id: string; login: string; at: string; event: string }[];
  viewers: { id: string; area: string; institution: string; expires: string; disabled: boolean }[];
  revisions: { id: string; createdAt: string }[];
};
const local = (days: number) =>
  new Date(Date.now() + days * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const api = '/api/admin/presentations';
export default function Studio() {
  const [slug, choose] = useState('corporate'),
    [library, set] = useState<Library>(),
    [msg, say] = useState(''),
    [busy, lock] = useState(false),
    [tab, open] = useState('Library'),
    [refresh, reload] = useState(0);
  useEffect(() => {
    let alive = true;
    set(undefined);
    fetch(api + '?slug=' + slug, { cache: 'no-store' })
      .then(async (r) => {
        const data = await r.json();
        if (alive) {
          if (r.ok) set(data);
          else say(data.error);
        }
      })
      .catch(() => say('Unable to load library.'));
    return () => {
      alive = false;
    };
  }, [slug, refresh]);
  async function send(action: string, extra: Record<string, unknown> = {}) {
    if (busy) return;
    lock(true);
    try {
      const res = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slug, updated: library?.updated, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        say(data.error);
        return;
      }
      say(
        data.password
          ? 'Copy now · Password ' +
              data.password +
              (data.secret ? ' · Authenticator setup key ' + data.secret + ' · Deliver separately.' : '')
          : 'Saved',
      );
      reload((n) => n + 1);
    } catch {
      say('Unable to save. Reload before retrying.');
    } finally {
      lock(false);
    }
  }
  const gov = tab === 'Government access';
  return (
    <div className="operations">
      <h1>Presentation studio</h1>
      <div className="row">
        {['Library', 'Partner access', 'Government access', 'Incident staff', 'History'].map((v) => (
          <button
            key={v}
            aria-pressed={tab === v}
            onClick={() => {
              open(v);
              say('');
            }}
          >
            {v}
          </button>
        ))}
      </div>
      {msg && (
        <output>
          {msg} <button onClick={() => say('')}>Dismiss</button>
        </output>
      )}
      {library && tab === 'Library' && (
        <>
          <section>
            <select aria-label="Presentation" value={slug} onChange={(e) => choose(e.target.value)}>
              {catalog.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.en}
                </option>
              ))}
            </select>
            <p>
              {library.live ? 'Published' : 'Withdrawn'} · {library.draft.length} bilingual chapters ·{' '}
              {library.updated || 'Original edition'}
            </p>
            <div className="row">
              <button disabled={busy} onClick={() => send('save', { draft: library.draft })}>
                Save draft
              </button>
              <a
                className="action"
                target="_blank"
                rel="noreferrer"
                href={'/presentation/' + slug + '?preview=1'}
              >
                Preview saved draft
              </a>
              <button onClick={() => send('publish')}>Publish saved draft</button>
              <button onClick={() => send('withdraw')}>Withdraw</button>
            </div>
            {library.revisions.map((r) => (
              <button key={r.id} onClick={() => send('restore', { revision: r.id })}>
                Restore and publish {new Date(r.createdAt).toLocaleString()}
              </button>
            ))}
          </section>
          {library.draft.map((c, i) => (
            <section key={i}>
              <details>
                <summary>
                  {i + 1}. {c.title}
                </summary>
                {(['title', 'body', 'bn', 'detail', 'notes', 'notesBn'] as const).map((k) => (
                  <label key={k}>
                    {k}
                    <textarea
                      maxLength={600}
                      value={c[k]}
                      onChange={(e) =>
                        set({
                          ...library,
                          draft: library.draft.map((item, j) =>
                            i === j ? { ...item, [k]: e.target.value } : item,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Chapter transition
                  <select
                    value={c.animation || 'rise'}
                    onChange={(e) =>
                      set({
                        ...library,
                        draft: library.draft.map((item, j) =>
                          i === j ? { ...item, animation: e.target.value as Chapter['animation'] } : item,
                        ),
                      })
                    }
                  >
                    <option value="rise">Rise</option>
                    <option value="fade">Fade</option>
                    <option value="static">Static</option>
                  </select>
                </label>
                <label>
                  Approved chapter image
                  <select
                    value={c.picture || ''}
                    onChange={(e) =>
                      set({
                        ...library,
                        draft: library.draft.map((item, j) =>
                          i === j ? { ...item, picture: e.target.value } : item,
                        ),
                      })
                    }
                  >
                    <option value="">Use scene default</option>
                    {['volunteer', 'team', 'clinic', 'ward', 'reception', 'physician', 'earth'].map(
                      (photo) => (
                        <option key={photo}>{photo}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Presenter source reference
                  <input
                    maxLength={250}
                    value={c.source || ''}
                    onChange={(e) =>
                      set({
                        ...library,
                        draft: library.draft.map((item, j) =>
                          i === j ? { ...item, source: e.target.value } : item,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={c.visible}
                    onChange={(e) =>
                      set({
                        ...library,
                        draft: library.draft.map((item, j) =>
                          i === j ? { ...item, visible: e.target.checked } : item,
                        ),
                      })
                    }
                  />{' '}
                  Visible · {c.scene}
                </label>
                <button
                  disabled={!i}
                  onClick={() => {
                    const draft = library.draft.slice();
                    draft.splice(i, 1);
                    draft.splice(i - 1, 0, c);
                    set({ ...library, draft });
                  }}
                >
                  Move up
                </button>
              </details>
            </section>
          ))}
        </>
      )}
      {library && tab === 'Incident staff' && (
        <section>
          <h2>Incident review access</h2>
          <p>
            Managers sign in with their own credentials and open /incidents/review. Reviewers only see
            assigned cases. Supervisors can see all reports, assign cases and record official referrals.
          </p>
          {library.staff.map((person) => {
            const grant = library.grants.find((g) => g.id === person.id);
            return (
              <form
                key={person.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void send('grantStaff', {
                    id: person.id,
                    role: f.get('role'),
                    expires: new Date(String(f.get('expires'))).toISOString(),
                  });
                }}
              >
                <b>
                  {person.admin_id} · {grant ? grant.role + ' until ' + grant.expires : 'No access'}
                </b>
                <label>
                  Scope
                  <select name="role">
                    <option>Reviewer</option>
                    <option>Supervisor</option>
                  </select>
                </label>
                <label>
                  Expires
                  <input name="expires" type="datetime-local" defaultValue={local(7)} required />
                </label>
                <button disabled={busy}>Grant access</button>
                {grant && (
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => send('removeStaff', { id: person.id })}
                  >
                    Revoke
                  </button>
                )}
              </form>
            );
          })}
          {!library.staff.length && <p>No manager accounts found.</p>}
        </section>
      )}
      {library && tab === 'History' && (
        <section>
          {library.events.map((e) => (
            <p key={e.id}>
              {e.at} · {e.login} · {e.event}
            </p>
          ))}
        </section>
      )}
      {library && (gov || tab === 'Partner access') && (
        <>
          <section>
            <form
              key={tab}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                void send(gov ? 'viewer' : 'create', {
                  ...Object.fromEntries(data),
                  expires: new Date(String(data.get('expires'))).toISOString(),
                  starts: gov ? undefined : new Date(String(data.get('starts'))).toISOString(),
                  scopes: data.getAll('scopes'),
                  brand: data.get('name')
                    ? { name: data.get('name'), color: data.get('color'), campaign: data.get('campaign') }
                    : undefined,
                });
              }}
            >
              <label>
                Login ID
                <input name="id" required pattern="[a-zA-Z0-9_.]{3,60}" />
              </label>
              {gov ? (
                <>
                  <label>
                    Verified institution
                    <input required name="institution" />
                  </label>
                  <label>
                    Identity and approval reference
                    <input required name="evidence" />
                  </label>
                  <label>
                    Scope
                    <select name="area" required defaultValue="">
                      <option disabled value="">
                        Choose access
                      </option>
                      <option value="BGD">Bangladesh · National</option>
                      {[...districts, ...areas.map((a) => [a.id, a.label])].map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Government users sign in at /government with a password and a separate authenticator code.
                  </p>
                </>
              ) : (
                <>
                  {catalog
                    .filter((d) => d.restricted)
                    .map((d) => (
                      <label key={d.slug}>
                        <input type="checkbox" name="scopes" value={d.slug} /> {d.en}
                      </label>
                    ))}
                  <label>
                    Start
                    <input name="starts" type="datetime-local" required defaultValue={local(0)} />
                  </label>
                  <h2>Private brand preview</h2>
                  <label>
                    Approved name (optional)
                    <input name="name" />
                  </label>
                  <label>
                    Brand color
                    <input type="color" name="color" />
                  </label>
                  <label>
                    Campaign
                    <input name="campaign" />
                  </label>
                </>
              )}
              <label>
                Expires
                <input type="datetime-local" name="expires" required defaultValue={local(7)} />
              </label>
              <button disabled={busy}>Issue credentials</button>
            </form>
          </section>
          {gov
            ? library.viewers.map((v) => (
                <section key={v.id}>
                  {v.id} · {v.institution} · {v.area} · {v.expires}
                  <button disabled={v.disabled} onClick={() => send('disableViewer', { id: v.id })}>
                    Revoke viewer
                  </button>
                </section>
              ))
            : library.accounts.map((a) => (
                <section key={a.id}>
                  {a.id} · {a.scopes.join(', ')} · {a.expires}
                  {a.revoked ? (
                    'Revoked'
                  ) : (
                    <div className="row">
                      {[a.disabled ? 'resume' : 'suspend', 'reset', 'revoke'].map((v) => (
                        <button key={v} onClick={() => send(v, { id: a.id })}>
                          {v}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              ))}
        </>
      )}
    </div>
  );
}
