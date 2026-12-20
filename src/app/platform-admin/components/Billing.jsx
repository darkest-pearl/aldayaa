'use client';
import { useEffect, useState } from 'react';
const button = 'rounded-lg border border-emerald-800 px-3 py-2 text-sm font-semibold disabled:opacity-50';
const field = 'rounded-lg border border-stone-300 bg-white p-2';
const endpoint = '/api/platform/billing';
export default function Billing() {
  const [filter, set] = useState({ view: 'payments', page: 1, q: '' });
  const [data, show] = useState(null);
  const [notice, say] = useState('');
  const [busy, wait] = useState(false);
  const { page, view } = filter;
  useEffect(() => {
    let active = true;
    fetch(endpoint + '?' + new URLSearchParams(filter), { cache: 'no-store' })
      .then((r) => r.json())
      .then((r) => {
        if (active) {
          if (!r.success) say(r.error);
          else show(r.data);
        }
      })
      .catch(() => {
        if (active) say('Billing unavailable');
      });
    return () => {
      active = false;
    };
  }, [filter]);
  function load(change) {
    show(null);
    say('');
    set({ ...filter, ...change });
  }
  async function act(action, id, fields = {}) {
    if (busy || !window.confirm('Confirm ' + action + ' for ' + id + '?')) return;
    wait(true);
    try {
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id, ...fields }),
      });
      const json = await r.json();
      if (json.success) {
        load({});
        say('Recorded. Check the relevant tab for progress.');
      } else say(json.error);
    } catch {
      say('Refresh before retrying.');
    } finally {
      wait(false);
    }
  }
  return (
    <main className="space-y-5 text-emerald-950">
      <h1 className="text-3xl font-semibold">Sandbox billing</h1>
      <p>
        Test captures only. Refunds need a separate owner approval. Sign in again if your MFA check is older than
        five minutes.
      </p>
      <nav className="flex flex-wrap gap-2">
        {['payments', 'refunds', 'exceptions', 'events', 'audit'].map((v) => (
          <button
            className={button + ' capitalize ' + (view === v ? 'bg-emerald-900 text-white' : 'bg-white')}
            key={v}
            onClick={() => load({ view: v, page: 1, q: '' })}
          >
            {v}
          </button>
        ))}
      </nav>
      <form
        key={view}
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load({ q: new FormData(e.currentTarget).get('search').trim(), page: 1 });
        }}
      >
        <input className={field} name="search" placeholder="Exact ID or reference" maxLength={128} />
        <button className={button}>Search or refresh</button>
      </form>
      <p role="status">{notice}</p>
      {data?.totals.map((t) => (
        <p key={t.currency} className="rounded-lg bg-emerald-100 p-4 font-semibold">
          All {t.currency} captures {t.captured} &middot; Refunded {t.refunded}
        </p>
      ))}
      {data && !data.rows.length && <p>No matching records</p>}
      {data?.rows.map((r) => (
        <article key={r.id} className="space-y-4 rounded-xl border bg-white p-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(r)
              .filter(([, v]) => v != null)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="font-semibold capitalize">{k}</dt>
                  <dd className="break-all">{v}</dd>
                </div>
              ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            {(view === 'payments' && r.state !== 'EXPIRED'
              ? ['retryPayment']
              : view === 'refunds'
                ? r.state === 'REQUESTED' && data.owner && r.requester !== data.actor
                  ? ['approve', 'reject']
                  : ['REVIEW', 'PENDING', 'APPROVED'].includes(r.state)
                    ? ['retryRefund']
                    : []
                : view === 'events'
                  ? ['retryEvent']
                  : view === 'exceptions' && !r.reviewedAt
                    ? ['review']
                    : []
            ).map((a) => (
              <button key={a} disabled={busy} className={button} onClick={() => act(a, r.id)}>
                {a.startsWith('retry') ? 'Queue verification' : a}
              </button>
            ))}
          </div>
          {r.verified && view === 'payments' && (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                form.dataset.key ||= crypto.randomUUID();
                act('request', r.checkout, {
                  ...Object.fromEntries(new FormData(form)),
                  requestKey: form.dataset.key,
                  currency: r.currency,
                });
              }}
            >
              <input
                className={field}
                required
                name="amount"
                aria-label="Refund amount"
                placeholder={'Amount in ' + r.currency}
              />
              <select className={field} name="reason" aria-label="Refund reason">
                <option value="CUSTOMER_REQUEST">Customer request</option>
                <option value="DUPLICATE">Duplicate</option>
                <option value="SERVICE_REVIEW">Service review</option>
              </select>
              <button disabled={busy} className={button}>
                Request refund
              </button>
            </form>
          )}
        </article>
      ))}
      <div className="flex items-center gap-4">
        <button className={button} disabled={page <= 1} onClick={() => load({ page: page - 1 })}>
          Previous
        </button>
        Page {page}
        <button className={button} disabled={!data?.more || page >= 500} onClick={() => load({ page: page + 1 })}>
          Next
        </button>
      </div>
    </main>
  );
}
