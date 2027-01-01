'use client';

import MarketAdmin from '../../../../components/MarketAdmin';
import { useEffect, useState } from 'react';
import { currencies } from '../../../../lib/money';

const endpoint = '/api/platform/commercial';
const blank = { setup: '0', monthly: '0', annual: '0' };
const empty = { name: '', description: '', included: ['WEBSITE'], options: {}, currency: 'AED', available: true, published: false, ...blank };
const primary = 'rounded-md bg-[#143a31] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50';
const secondary = 'rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-40';
const panel = 'rounded-xl border border-neutral-200 bg-white p-5 shadow-sm';
const title = 'mb-4 text-lg font-semibold text-[#143a31]';
const date = value => value ? new Date(value).toLocaleString() : 'No expiry';

function Fees({ value, change, prefix = '' }) {
  return <div className="grid grid-cols-3 gap-3">{Object.keys(blank).map(key =>
    <label key={key} className="text-sm capitalize">{key}
      <input aria-label={(prefix + ' ' + key).trim()} className="mt-1 w-full min-w-0" required
        inputMode="decimal" value={value[key]} onChange={e => change({ ...value, [key]: e.target.value })} />
    </label>)}</div>;
}

function Pager({ page, count, onChange }) {
  if (!page && count < 25) return null;
  return <div className="mt-4 flex items-center gap-3 text-sm">
    <button className={secondary} disabled={!page} onClick={() => onChange(page - 1)}>Previous</button>
    Page {page + 1}
    <button className={secondary} disabled={count < 25} onClick={() => onChange(page + 1)}>Next</button>
  </div>;
}

function PackageEditor({ item, modules, save, busy, close }) {
  const [draft, set] = useState(item);
  const field = key => ({ value: draft[key], onChange: event => set({ ...draft, [key]: event.target.value }) });
  function select(key, mode) {
    const options = { ...draft.options };
    const included = draft.included.filter(k => k !== key);
    delete options[key];
    if (mode === 'included') included.push(key);
    if (mode === 'option') options[key] = blank;
    set({ ...draft, included, options });
  }
  return <form className={panel + ' grid gap-4'} onSubmit={event => {
    event.preventDefault();
    save({ ...draft, revision: draft.number, action: 'save' }, 'Save a new version of ' + draft.name + (draft.published ? ' and publish it?' : ' as unpublished? This replaces the current listing.'));
  }}>
    <h2 className="text-xl font-semibold">{draft.number ? 'New revision of ' + item.name : 'New package'}</h2>
    <label>Package name<input className="mt-1 w-full" required {...field('name')} /></label>
    <label>Description<textarea className="mt-1 w-full" required {...field('description')} /></label>
    <label>Currency<select className="mt-1 w-full" {...field('currency')}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label>
    <Fees value={draft} change={set} />
    <p className="text-sm text-neutral-600">Enter the base fees above. Optional modules have separate setup, monthly and annual additions.</p>
    {modules.filter(m => m.availability === 'AVAILABLE').map(m => <div key={m.key} className="border-t pt-3">
      <label className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">{m.label}
        <select disabled={m.required} value={draft.included.includes(m.key) ? 'included' : draft.options[m.key] ? 'option' : 'none'}
          onChange={e => select(m.key, e.target.value)}>
          <option value="none">Excluded</option><option value="included">Included</option><option value="option">Optional</option>
        </select>
      </label>
      {m.dependencies.length > 0 && <p className="my-1 text-xs text-neutral-500">Requires {m.dependencies.join(', ')}</p>}
      {draft.options[m.key] && <Fees prefix={m.label} value={draft.options[m.key]} change={fees => set({ ...draft, options: { ...draft.options, [m.key]: fees } })} />}
    </div>)}
    <div className="flex gap-5">{['available','published'].map(key => <label key={key} className="capitalize">
      <input className="mr-2" type="checkbox" checked={draft[key]} onChange={e => set({ ...draft, [key]: e.target.checked })} />{key}</label>)}</div>
    <div className="flex gap-2"><button disabled={busy} className={primary}>Save version</button>
      <button className={secondary} type="button" onClick={close}>Cancel</button></div>
  </form>;
}

function GrantEditor({ tenant, modules, save, busy }) {
  const demo = tenant.id === 'demo-restaurant';
  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const keys = data.getAll('keys');
    const stamp = name => data.get(name) ? new Date(data.get(name)).toISOString() : undefined;
    save({ action: 'grant', restaurantId: tenant.id, keys, source: data.get('source'), reason: data.get('reason'),
      configure: data.has('configure'), startsAt: stamp('start'), expiresAt: stamp('end') },
      'Grant ' + keys.join(', ') + ' to ' + tenant.slug + '?' + (data.has('configure') ? ' This also enables the selected features and their prerequisites.' : ''));
  }
  return <form className={panel + ' grid gap-4'} onSubmit={submit}>
    <h2 className="font-semibold">Grant access to {tenant.name}</h2>
    <p className="text-sm">These grants record administrative decisions. They carry no payment status. Include prerequisites unless already granted for the full term.</p>
    <label>Source<select className="mt-1 w-full" name="source">{demo ? <option>DEMO</option> : <><option>MANUAL</option><option>TRIAL</option></>}</select></label>
    <div className="grid gap-2 text-sm sm:grid-cols-2">{modules.filter(m => m.availability === 'AVAILABLE' || (demo && m.availability === 'DEMO_ONLY')).map(m =>
      <label key={m.key} className="flex items-start gap-2"><input type="checkbox" name="keys" value={m.key} />
        <span>{m.label}<small className="block text-neutral-500">{m.dependencies.join(', ')}</small></span></label>)}</div>
    <label><input type="checkbox" name="configure" /> Also enable configuration preferences</label>
    <label>Start (local time, blank for now)<input className="mt-1 w-full" type="datetime-local" name="start" /></label>
    <label>Expiry (required for trials)<input className="mt-1 w-full" type="datetime-local" name="end" /></label>
    <label>Reason<input className="mt-1 w-full" name="reason" minLength={3} maxLength={320} required /></label>
    <button className={primary} disabled={busy}>Grant access</button>
  </form>;
}

export default function CommercialConsole() {
  const [data, setData] = useState(null);
  const [query, setQuery] = useState({});
  const [access, setAccess] = useState(false);
  const [tenant, choose] = useState(null);
  const [item, edit] = useState(null);
  const [message, notify] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    const control = new AbortController();
    fetch(endpoint + '?' + new URLSearchParams(query), { signal: control.signal, cache: 'no-store' })
      .then(r => r.json()).then(body => {
        if (control.signal.aborted) return;
        if (!body.success) throw new Error();
        setData({ ...body.data, query });
      }).catch(() => { if (!control.signal.aborted) { setData(null); notify('Could not load commercial data. Check administrator access.'); } });
    return () => control.abort();
  }, [query, refresh]);
  async function save(body, prompt) {
    if (busy || !window.confirm(prompt)) return;
    setBusy(true);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!result.success) throw new Error(result.error);
      edit(null);
      notify('Change recorded in the audit history.');
      reload(n => n + 1);
    } catch (e) { notify(e.message); }
    finally { setBusy(false); }
  }
  function page(key) {
    return <Pager page={query[key] || 0} count={data[key].length} onChange={n => setQuery({ ...query, [key]: n })} />;
  }
  return <div className="space-y-6 text-neutral-900">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-semibold tracking-tight text-[#143a31]">Packages and access</h1>
      <a className="text-sm font-semibold text-emerald-800 underline" href="/platform-admin/quotations">Quotations</a>
      <div className="flex gap-2">{(data?.control ? ['Packages', 'Restaurant access'] : ['Packages']).map((label, i) =>
        <button key={label} className={access === Boolean(i) ? primary : secondary} onClick={() => {
          setAccess(Boolean(i)); choose(null); setQuery({}); edit(null); notify('');
        }}>{label}</button>)}</div>
    </div>
    {message && <p role="status" className="sticky top-2 z-10 rounded-lg border bg-white p-3 shadow">{message}</p>}
    {!data || data.query !== query ? <p>Loading catalog...</p> : <>
      {access && <section className={panel}>
        <form className="flex gap-3" onSubmit={e => {
          e.preventDefault(); choose(null); setQuery({ search: new FormData(e.currentTarget).get('search') });
        }}>
          <input className="min-w-0 flex-1" aria-label="Restaurant search" name="search" defaultValue={query.search} placeholder="Restaurant name or slug" />
          <button className={secondary}>Search</button>
        </form>
        <select aria-label="Restaurant" className="mt-3 w-full" value={tenant?.id || ''} onChange={e => {
          const restaurant = data.restaurants.find(r => r.id === e.target.value);
          choose(restaurant); setQuery({ ...query, restaurantId: restaurant.id, grants: 0, audit: 0 });
        }}><option disabled value="">Choose a restaurant</option>{data.restaurants.map(r =>
          <option key={r.id} value={r.id}>{r.name} / {r.slug} ({r.status})</option>)}</select>
      </section>}
      <MarketAdmin key={tenant?.id||"offers"} modules={data.modules} tenant={access?tenant:null}/>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {!access ? <section className={panel}>
          <div className="flex items-center justify-between gap-2"><h2 className={title}>Package library</h2>
            <button className={primary} onClick={() => edit(empty)}>New package</button></div>
          {!data.packages.length && <p className="mt-4 text-neutral-500">No packages yet. Create a version to start the catalog.</p>}
          {data.packages.map(p => <article key={p.id} className="mt-4 border-t pt-4">
            <h3 className="font-semibold">{p.name} &middot; v{p.number}</h3>
            <p className="my-1 text-sm">{p.archived ? 'Archived' : p.published ? 'Published' : p.available ? 'Unpublished' : 'Unavailable'} &middot; {p.currency} {p.monthly} monthly</p>
            {!p.archived && <div className="mt-3 flex gap-2"><button className={secondary} onClick={() => edit(p)}>Edit</button>
              <button className={secondary} onClick={() => save({ action: 'archive', packageId: p.packageId, revision: p.number }, 'Archive ' + p.name + ' and withdraw it from the gateway?')}>Archive</button></div>}
          </article>)}{page('packages')}
        </section> : tenant && <section className={panel}>
          <h2 className={title}>Grant history</h2>
          {!data.grants.length && <p>No grants for this restaurant.</p>}
          {data.grants.map(g => <article className="border-t py-4" key={g.id}>
            <h3 className="font-semibold">{g.moduleKey} &middot; {g.status}</h3>
            <p className="text-sm">{g.source} &middot; {g.reason}</p>
            <p className="my-2 text-xs">{date(g.startsAt)} &mdash; {date(g.expiresAt)}</p>
            {!['REVOKED','EXPIRED'].includes(g.status) && <div className="flex gap-2">
              {[g.state === 'SUSPENDED' ? 'resume' : 'suspend','revoke'].map(action =>
                <button key={action} className={secondary + ' capitalize'} disabled={busy} onClick={() => {
                  const reason = window.prompt('Reason for this change (at least three characters)');
                  if (reason) save({ action, reason, grantId: g.id, restaurantId: tenant.id },
                    action + ' ' + g.moduleKey + ' for ' + tenant.slug + '? Dependent access may also change.');
                }}>{action}</button>)}</div>}
          </article>)}{page('grants')}
        </section>}
        {access && tenant ? <GrantEditor key={tenant.id + refresh} tenant={tenant} modules={data.modules} save={save} busy={busy} />
          : item ? <PackageEditor key={item.id || 'new'} item={item} modules={data.modules} close={() => edit(null)} save={save} busy={busy} />
          : <section className={panel}><h2 className={title}>Module catalog</h2>
            {data.modules.map(m => <details key={m.key} className="border-t py-3 text-sm">
              <summary className="cursor-pointer font-medium">{m.label} &middot; {m.required ? 'Required' : m.availability}</summary>
              <p className="mt-2">{m.description}</p><small>{m.key} &middot; Requires {m.dependencies.join(', ') || 'no other module'}</small>
            </details>)}</section>}
      </div>
      {data.control && (!access || tenant) && <section className={panel}><h2 className={title}>Audit history</h2>
        {!data.audit.length && <p>No changes recorded.</p>}
        {data.audit.map(a => <p key={a.id} className="break-words border-t py-3 text-sm">
          {date(a.createdAt)} &middot; <strong>{a.action}</strong> {a.detail.name || a.detail.key || a.detail.keys?.join(', ') || a.subject} &middot; {a.detail.reason} &middot; Admin {a.actorId}
        </p>)}{page('audit')}</section>}
    </>}
  </div>;
}
