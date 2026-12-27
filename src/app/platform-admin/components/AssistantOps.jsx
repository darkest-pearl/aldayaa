'use client';
import { useState, useEffect } from 'react';
import s from '../../../components/Assistant.module.css';
const url = '/api/platform/assistant';
export default function AssistantOps() {
  const [page, setPage] = useState(0),
    [data, show] = useState(),
    [notice, tell] = useState(''),
    [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    fetch(url + '?page=' + page, { cache: 'no-store' })
      .then((r) => r.json())
      .then((x) => {
        if (active) {
          if (!x.success) throw Error();
          show(x.data);
        }
      })
      .catch(() => {
        if (active) tell('Unable to load. Refresh this view.');
      });
    return () => {
      active = false;
    };
  }, [page, version]);
  async function save(e, x) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const limits = Object.fromEntries(
      Object.keys(x.limits).map((k) => [k, k === 'enabled' ? form.has(k) : Number(form.get(k))])
    );
    if (!confirm('Change AI limits for ' + x.name + '?')) return;
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limits, version: x.version, restaurantId: x.id }),
      });
      if (!r.ok) throw Error();
      tell('Saved for ' + x.name);
      refresh((n) => n + 1);
    } catch {
      tell('Check limits, access and settings version. Refresh before retrying.');
    }
  }
  return (
    <main className={s.panel}>
      <h2>AI operations · {data?.month} UTC</h2>
      <p role="status">{notice}</p>
      <p>
        {data?.provider
          ? [data.provider.provider, data.provider.model, data.provider.pricing.revision].join(' · ')
          : 'Provider disabled'}
      </p>
      <p>
        Monthly ceilings include unresolved reservations. Costs are estimated in millionths of USD. Measured tokens
        come from provider responses. Verified invoice costs are unavailable.
      </p>
      {data?.entries.map((x) => (
        <details key={x.id}>
          <summary>
            {x.name} · {x.status} · {x.entitled ? 'Entitled' : 'No grant'} ·{' '}
            {x.limits.enabled ? (x.optedIn ? 'Allowed' : 'Tenant disabled') : 'Paused'}
          </summary>
          <form key={x.version} onSubmit={(e) => save(e, x)}>
            {Object.entries(x.limits).map(([k, v]) => (
              <label key={k}>
                {k}
                {k === 'enabled' ? (
                  <input name={k} type="checkbox" defaultChecked={v} />
                ) : (
                  <input required min="0" name={k} type="number" defaultValue={v} />
                )}
              </label>
            ))}
            <button type="submit">Save limits</button>
          </form>
          {!x.stats.length && <p>No requests</p>}
          {x.stats.map((row, i) => (
            <dl key={i}>
              {Object.entries(row).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
            </dl>
          ))}
          <h3>Recent changes</h3>
          {x.audit.map((a) => (
            <p key={a.id}>
              {a.createdAt} · {a.action} v{a.version} · {a.actorId}
            </p>
          ))}
        </details>
      ))}
      <button disabled={!page} onClick={() => setPage(page - 1)}>
        Previous
      </button>
      <button disabled={!data?.more} onClick={() => setPage(page + 1)}>
        Next
      </button>
    </main>
  );
}
