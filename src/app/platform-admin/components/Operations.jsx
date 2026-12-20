'use client';
import { useEffect, useState } from 'react';
import { groups } from '../../../lib/permissions';
import { currencies } from '../../../lib/money';

const panel =
  'space-y-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm min-w-0 [overflow-wrap:anywhere]';
const field = 'mt-1 block w-full rounded-lg border border-stone-300 bg-white p-2.5 font-normal text-neutral-950';
const button = 'rounded-lg bg-emerald-950 px-4 py-2.5 font-semibold text-white disabled:opacity-40';
const link = 'rounded-lg border border-emerald-900/30 px-3 py-2 font-semibold text-emerald-950 disabled:opacity-40';
const line = 'flex flex-wrap items-center gap-3';
const titles = {
  WEBSITE: 'Gateway website',
  SETTINGS: 'Platform settings',
  TERMS: 'Agreement templates',
  TAX: 'Tax treatments',
  operators: 'Operator access',
  delivery: 'Delivery queue',
  customers: 'Customers',
};
const date = (value) => new Date(value).toLocaleString();
const endpoint = '/api/platform/operations';
function Field({ label, multi = false, ...props }) {
  const Control = multi ? 'textarea' : 'input';
  return (
    <label className="block font-medium">
      {label}
      <Control required className={field} {...props} />
    </label>
  );
}
function Choices({ options, selected = [], name }) {
  return (
    <div className={line}>
      {options.map((o) => (
        <label key={o.id || o}>
          <input type="checkbox" name={name} value={o.id || o} defaultChecked={selected.includes(o.id || o)} />{' '}
          {o.label || o}
        </label>
      ))}
    </div>
  );
}
function Collection({ items, stories, change }) {
  const names = stories ? ['name', 'text'] : ['question', 'answer'];
  return (
    <section className="space-y-3">
      <strong>{stories ? 'Case studies with publication consent' : 'Frequently asked questions'}</strong>
      {items.map((row, i) => {
        function edit(key, value) {
          change(items.map((r, n) => (n === i ? { ...r, [key]: value } : r)));
        }
        return (
          <div key={i} className="space-y-2 rounded-lg bg-stone-50 p-3">
            {names.map((k) => (
              <Field label={k} key={k} value={row[k] || ''} onChange={(e) => edit(k, e.target.value)} />
            ))}
            {stories && (
              <label>
                <input type="checkbox" checked={row.publish} onChange={(e) => edit('publish', e.target.checked)} />{' '}
                Consent confirmed for publication{' '}
              </label>
            )}
            <button type="button" className={link} onClick={() => change(items.filter((_, n) => n !== i))}>
              Remove
            </button>
          </div>
        );
      })}
      <button className={link} type="button" onClick={() => change([...items, stories ? { publish: false } : {}])}>
        Add {stories ? 'story' : 'question'}
      </button>
    </section>
  );
}
function Editor({ kind, data, run, initial }) {
  const [draft, set] = useState(initial || {});
  const site = kind === 'WEBSITE';
  const settings = kind === 'SETTINGS';
  const change = (k, value) => set({ ...draft, [k]: value });
  function fieldFor(k, label, type = 'text', multi = false) {
    return (
      <Field
        key={k}
        label={label}
        multi={multi}
        type={type}
        value={draft[k] ?? ''}
        onChange={(e) => change(k, type === 'number' ? Number(e.target.value) : e.target.value)}
      />
    );
  }
  const select = (k, options) => <Choices name={k} selected={draft[k]} options={options} />;
  return (
    <form
      className={panel}
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        const payload = site
          ? { faq: [], stories: [], ...draft }
          : settings
            ? {
                ...draft,
                policies: values.getAll('policies'),
                intervals: values.getAll('intervals'),
                maintenance: !!draft.maintenance,
                notifications: !!draft.notifications,
              }
            : draft;
        run({ kind, action: 'save', data: payload });
      }}
    >
      <h2 className="text-xl font-semibold">New revision</h2>
      {site ? (
        <>
          <p>Use plain text. Prices and available services come from Packages.</p>
          {Object.entries({
            heading: 'Hero heading',
            description: 'Hero description',
            intro: 'Business introduction',
            services: 'Service descriptions',
            cta: 'Application button',
            contact: 'Public email',
            seoTitle: 'SEO title',
            seoDescription: 'SEO description',
          }).map(([k, v]) =>
            fieldFor(
              k,
              v,
              k === 'contact' ? 'email' : 'text',
              ['description', 'intro', 'services', 'seoDescription'].includes(k)
            )
          )}
          <Collection items={draft.faq || []} change={(v) => change('faq', v)} />
          <Collection stories items={draft.stories || []} change={(v) => change('stories', v)} />
        </>
      ) : (
        <>
          {settings ? (
            <>
              {fieldFor('brand', 'Public brand')}
              {fieldFor('contact', 'Business email', 'email')}
              {fieldFor('support', 'Support email', 'email')}
              <h3 className="font-semibold">Restricted configuration</h3>
              {fieldFor('validDays', 'Default quote validity in days', 'number')}
              {fieldFor('trialDays', 'Trial days (zero disables trials)', 'number')}
              <p>Billing intervals</p>
              {select('intervals', ['MONTHLY', 'ANNUAL'])}
              <p>Allowed approved policies</p>
              {select(
                'policies',
                data.policies.map((p) => ({
                  id: p.id,
                  label: p.kind + ' ' + p.data.currency + ' / ' + p.data.name + ' v' + p.number,
                }))
              )}
              {['maintenance', 'notifications'].map((k) => (
                <label key={k} className="block">
                  <input type="checkbox" checked={!!draft[k]} onChange={(e) => change(k, e.target.checked)} />
                  {k === 'maintenance' ? ' Pause new quotes and activations' : ' Highlight delivery failures'}
                </label>
              ))}
            </>
          ) : (
            <>
              {fieldFor('name', 'Version title')}
              {fieldFor('from', 'Effective from (UTC)', 'date')}
              {fieldFor('until', 'Ends before (UTC)', 'date')}
              {kind === 'TAX'
                ? fieldFor('basisPoints', 'Tax basis points (100 = 1%)', 'number')
                : fieldFor('text', 'Service agreement text', 'text', true)}
            </>
          )}
          <label className="block">
            Currency
            <select
              required
              className={field}
              value={draft.currency || ''}
              onChange={(e) => change('currency', e.target.value)}
            >
              <option value="">Choose currency</option>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <button className={button}>Save draft</button>
    </form>
  );
}
function Preview({ kind, value: v }) {
  return kind === 'WEBSITE' ? (
    <div className="space-y-3">
      <div className="rounded-lg bg-emerald-950 p-6 text-white [overflow-wrap:anywhere]">
        <h3 className="text-2xl font-semibold text-white">{v.heading}</h3>
        <p className="my-4">{v.description}</p>
        <span className="rounded-full bg-white px-3 py-1 text-emerald-950">{v.cta}</span>
      </div>
      <p>{v.intro}</p>
      <p className="whitespace-pre-line">{v.services}</p>
      {v.faq.map((f, i) => (
        <p key={i}>
          <b>{f.question}</b> {f.answer}
        </p>
      ))}
      {v.stories
        .filter((s) => s.publish)
        .map((s, i) => (
          <blockquote key={i}>
            {s.text} / {s.name}
          </blockquote>
        ))}
      <p>{v.contact}</p>
      <p>
        SEO / {v.seoTitle} &middot; {v.seoDescription}
      </p>
    </div>
  ) : (
    <dl>
      {Object.entries(v).map(([k, val]) => (
        <div className="my-2" key={k}>
          <dt className="font-semibold">{k}</dt>
          <dd className="whitespace-pre-wrap">{Array.isArray(val) ? val.join(', ') : String(val)}</dd>
        </div>
      ))}
    </dl>
  );
}
function Versions({ kind, data, run }) {
  const [source, edit] = useState(data.live);
  const policy = ['TERMS', 'TAX'].includes(kind);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Editor key={source?.id || 'new'} kind={kind} initial={source?.data} data={data} run={run} />
      <section className={panel}>
        <h2 className="text-xl font-semibold">Preview and history</h2>
        {data.live && <p>Live version {data.live.number}</p>}
        {data.rows.map((row) => (
          <details key={row.id} className="space-y-3 border-t py-3">
            <summary className="cursor-pointer font-semibold">
              v{row.number} {row.data.name || row.data.heading || row.data.brand} &middot; {row.state}
            </summary>
            <Preview kind={kind} value={row.data} />
            {data.events
              .filter((e) => e.subject === row.id)
              .map((e) => (
                <p key={e.action} className="text-xs">
                  {date(e.createdAt)} / {e.action} / {e.actorId}
                </p>
              ))}
            <div className={line}>
              <button className={link} onClick={() => edit(row)}>
                Edit as new
              </button>
              {data.control && row.state === 'DRAFT' && (
                <button
                  className={button}
                  onClick={() => run({ kind, id: row.id, action: 'publish', expected: data.live?.id || null })}
                >
                  {policy ? 'Approve' : 'Publish'}
                </button>
              )}
              {data.control && row.state === 'APPROVED' && (
                <button className={link} onClick={() => run({ kind, id: row.id, action: 'retire' })}>
                  Retire
                </button>
              )}
              {!policy && row.state === 'RETIRED' && (
                <button className={link} onClick={() => run({ kind, id: row.id, action: 'rollback' })}>
                  Restore as draft
                </button>
              )}
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
function Operators({ data, run }) {
  return (
    <section className={panel}>
      {[null, ...data.rows].map((user) => (
        <form
          key={user?.id || 'new'}
          className="space-y-3 border-b pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run({
              groups: form.getAll('group'),
              ...(user
                ? { action: 'access', id: user.id, version: user.sessionVersion, active: form.has('active') }
                : { action: 'invite', email: form.get('email') }),
            });
          }}
        >
          {user ? (
            <strong>
              {user.email} {user.isActive ? '' : ' / Inactive'}
            </strong>
          ) : (
            <Field type="email" label="Invite a dedicated operator" name="email" />
          )}
          <fieldset className="space-y-3" disabled={user?.id === data.actor}>
            <Choices name="group" options={groups} selected={user?.groups} />
            {user && (
              <label className="block">
                <input type="checkbox" name="active" defaultChecked={user.isActive} /> Active
              </label>
            )}
            <button className={button}>{user ? 'Apply and revoke sessions' : 'Send invitation'}</button>
          </fieldset>
        </form>
      ))}
      {data.pending.map((p) => (
        <div className={line} key={p.id}>
          {p.recipient} / {p.groups.join(', ')} / {date(p.expiresAt)}
          <button className={link} onClick={() => run({ action: 'cancel', id: p.id })}>
            Cancel invitation
          </button>
        </div>
      ))}
    </section>
  );
}
function Customers({ data, search, run }) {
  return (
    <>
      <form
        className={line}
        onSubmit={(e) => {
          e.preventDefault();
          search(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <input
          name="search"
          aria-label="Search customers"
          placeholder={data.detail ? 'Business, exact email or quote reference' : 'Business name'}
          className="max-w-full rounded-lg border bg-white p-3 sm:w-96"
        />
        <select name="stage" aria-label="Application stage" className="rounded-lg border bg-white p-3">
          <option value="">All stages</option>
          {['NEW', 'UNDER_REVIEW', 'REQUIREMENTS_CONFIRMED', 'QUOTED', 'ACCEPTED', 'DECLINED', 'CLOSED'].map(
            (k) => (
              <option key={k}>{k}</option>
            )
          )}
        </select>
        <button className={button}>Search</button>
      </form>
      {data.rows.map((row) => (
        <article className={panel} key={row.id}>
          <div className="flex flex-wrap justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {row.restaurantName} / {row.commercialStage}
            </h2>
            <strong className="text-emerald-800">{row.task}</strong>
          </div>
          <p>
            {date(row.createdAt)} &middot; {row.state} {row.setup} {row.slug} {row.status}
          </p>
          {row.subscription && <p>Sandbox service {row.subscription.state} through {date(row.subscription.through)} / renewal {row.subscription.enabled?'enabled':'off'}</p>}
          {data.detail && (
            <>
              <p>
                {row.contactName} / {row.email} {row.verifiedAt && ' / Verified ' + date(row.verifiedAt)}
              </p>
              <details className="space-y-2">
                <summary className="cursor-pointer font-semibold">Application and history</summary>
                <p>
                  {row.message} {row.requirements}
                </p>
                <p>{row.requestedModules.join(', ')}</p>
                <p>
                  {row.reference} {row.number && 'v' + row.number}{' '}
                  {row.agreementId && ' / Agreement ' + row.agreementId + ' accepted ' + date(row.acceptedAt)}
                </p>
                {row.events.map((e, i) => (
                  <p key={i}>
                    {date(e.createdAt)} / {e.action}
                  </p>
                ))}
              </details>
              <a
                className="inline-block underline"
                href={'/platform-admin/quotations?lead=' + encodeURIComponent(row.id)}
              >
                Open application and quotation workflow
              </a>
              {row.grants?.map((g, i) => (
                <p key={i}>
                  {g.moduleKey} / {g.source} / {g.state} {g.expiresAt && date(g.expiresAt)}
                </p>
              ))}
            </>
          )}
          {row.jobs.map((j, i) => (
            <p key={i}>
              Delivery &middot; {j.purpose} / {j.state} / {date(j.createdAt)}
            </p>
          ))}
          {data.full && row.setup === 'OWNER_READY' && !row.activation && (
            <form
              className="space-y-3 border-t pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                run({
                  action: 'activate',
                  leadId: row.id,
                  revisionId: row.revisionId,
                  restaurantId: row.restaurantId,
                  keys: f.getAll('key'),
                  source: f.get('source'),
                  reason: f.get('reason'),
                });
              }}
            >
              <strong>Activate {row.slug} with selected modules</strong>
              <Choices name="key" options={row.keys} />
              <select required className={field} aria-label="Activation source" name="source">
                <option value="">Choose authorization</option>
                {!!data.trialDays && <option value="TRIAL">Trial for {data.trialDays} days</option>}
                <option value="MANUAL">Manual access without expiry</option>
              </select>
              <Field name="reason" label="Approval evidence and reason" minLength={8} />
              <button className={button}>Authorize activation</button>
            </form>
          )}
        </article>
      ))}
    </>
  );
}
export default function Operations({ view }) {
  const [kind, set] = useState(view);
  const [data, show] = useState(null);
  const [message, notify] = useState('');
  const [version, reload] = useState(0);
  const [page, go] = useState(0);
  const [query, filter] = useState({});
  const [busy, wait] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    fetch(endpoint + '?' + new URLSearchParams({ kind, page, ...query }), {
      signal: control.signal,
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((j) => (j.success ? show(j.data) : notify(j.error)))
      .catch((e) => {
        if (e.name !== 'AbortError') notify('Unavailable');
      });
    return () => control.abort();
  }, [kind, page, version, query]);
  function refresh() {
    show(null);
    reload((v) => v + 1);
  }
  async function run(body) {
    if (busy || !window.confirm('Confirm ' + body.action + ' for ' + titles[kind] + '?')) return;
    wait(true);
    try {
      const result = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());
      if (!result.success) return notify(result.error);
      notify('Saved');
      go(0);
      refresh();
    } catch {
      notify('Request failed');
    } finally {
      wait(false);
    }
  }
  return (
    <div className="mx-auto max-w-6xl space-y-5 text-sm text-emerald-950">
      <h1 className="text-3xl font-semibold">{titles[kind]}</h1>
      {message && (
        <p role="status" className="sticky top-24 z-10 rounded-lg border bg-white p-3">
          {message}
        </p>
      )}
      {!data ? (
        <p>Loading authorized records...</p>
      ) : (
        <>
          {view === 'TERMS' && (
            <nav className={line}>
              {['TERMS', 'TAX', ...(data.control ? ['operators', 'delivery'] : [])].map((k) => (
                <button
                  className={kind === k ? button : link}
                  key={k}
                  onClick={() => {
                    set(k);
                    go(0);
                    notify('');
                    refresh();
                  }}
                >
                  {titles[k]}
                </button>
              ))}
            </nav>
          )}
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            {kind === 'operators' ? (
              <Operators data={data} run={run} />
            ) : kind === 'delivery' ? (
              <>
                {data.alert && <strong>Delivery failures require review.</strong>}
                {data.rows.map((j) => (
                  <div key={j.id} className={panel}>
                    <p>
                      {j.purpose} / {j.state} / Attempt {j.attempts} / {j.subject}
                    </p>
                    <p>
                      Created {date(j.createdAt)} &middot; Next check {date(j.nextAt)} &middot; Expires{' '}
                      {date(j.expiresAt)}
                    </p>
                    {['FAILED', 'QUEUED'].includes(j.state) && j.attempts > 0 && (
                      <button className={link} onClick={() => run({ action: 'retry', id: j.id })}>
                        Retry delivery
                      </button>
                    )}
                  </div>
                ))}
              </>
            ) : kind === 'customers' ? (
              <Customers
                data={data}
                run={run}
                search={(q) => {
                  filter(q);
                  go(0);
                }}
              />
            ) : (
              <Versions data={data} kind={kind} run={run} />
            )}
          </fieldset>
          {!data.rows.length && <p>No records on this page.</p>}
          <div className={line}>
            <button className={link} disabled={!page} onClick={() => go(page - 1)}>
              Previous
            </button>
            {page + 1}
            <button
              className={link}
              disabled={data.rows.length < 15 && (data.pending?.length || 0) < 15}
              onClick={() => go(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}
