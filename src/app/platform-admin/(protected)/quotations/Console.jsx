'use client';

import {OfferChoices} from '../../../../components/Marketplace';
import { useEffect, useState } from 'react';
import { QuoteSheet, QuotePrices } from '../../../../components/Quotation';
import { can } from '../../../../lib/permissions';
import { currencies } from '../../../../lib/money';

const panel = 'min-w-0 space-y-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm [overflow-wrap:anywhere]';
const heading = 'text-lg font-semibold text-emerald-950';
const primary = 'rounded-lg bg-[#143a31] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
const field = 'mt-1 block w-full min-w-0 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-normal text-neutral-900';
const endpoint = '/api/platform/quotations';
const link = id => '/platform-admin/quotations?lead=' + encodeURIComponent(id);
const date = value => new Date(value).toLocaleString();
function Input({ label, ...props }) {
  return <label className="block min-w-0 text-sm font-medium">{label}<input required className={field} {...props}/></label>;
}

function Editor({ data, run, busy }) {
  const { quote, lead, modules, packages } = data;
  const old = quote?.revision;
  const price = old?.pricing;
  const [product, select] = useState(packages.find(p => p.id === (old ? old.packageVersionId : lead.packageVersionId)));
  const [interval, period] = useState(price?.interval || data.defaults?.intervals?.[0] || 'MONTHLY');
  const [currency, denominate] = useState(price?.currency || product?.currency || data.defaults?.currency || 'AED');
  const [expiry] = useState(()=>new Date(Date.now()+(data.defaults?.validDays || 1)*86400000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16));
  const [preview, show] = useState(null);
  const [editing, edit] = useState(Boolean(old));
  const initial = old?.modules || lead.requestedModules;
  const [selected, choose] = useState(new Set([...(old?[]:['WEBSITE']), ...initial, ...(old ? [] : product?.included || [])]));
  const [generation, reset] = useState(0);
  function changeProduct(p) {
    select(p);
    if (p) denominate(p.currency);
    edit(false);
    choose(new Set(p?.included || ['WEBSITE']));
    reset(n => n + 1);
  }
  async function submit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    const lines = modules.filter(m => selected.has(m.key)).map(m => ({
      key: m.key, setup: form['setup-' + m.key], recurring: form['recurring-' + m.key],
    }));
    const draft = { action: 'preview', currency, interval, packageVersionId: product?.id || null,
      termsPolicyId:form.TERMS,taxPolicyId:form.TAX,
      offers:new FormData(e.currentTarget).getAll('offer'),setupDiscount: form.setupDiscount, recurringDiscount: form.recurringDiscount, lines,
      expiresAt: new Date(form.expiry).toISOString() };
    const result = await run(draft);
    if (result) show({ draft, pricing: result.pricing });
  }
  return <form className={panel} onChange={() => show(null)} onSubmit={submit}>
    <h2 className={heading}>{old ? 'Prepare a replacement revision' : 'Build quotation'}</h2>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <label className="block text-sm">Package starting point
        <select className={field} value={product?.id || ''} onChange={e => changeProduct(packages.find(p => p.id === e.target.value))}>
          <option value="">Custom offer</option>
          {packages.map(p => <option key={p.id} value={p.id}>{p.name} v{p.number}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">Currency<select className={field} value={currency} disabled={Boolean(product)}
          onChange={e => denominate(e.target.value)}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="text-sm">Billing interval<select className={field} value={interval}
          onChange={e => { period(e.target.value); edit(false); reset(n => n + 1); }}>
          {data.defaults?.intervals.map(i=><option key={i}>{i}</option>)}</select></label>
      </div>
      <p className="text-xs text-neutral-600">Enter the agreed prices per service. Included package charges start on Website. Changing package or interval resets line prices. Currency changes never convert values.</p>
      <div key={generation} className="divide-y divide-neutral-100">
        {modules.map(m => {
          const prior = editing && price?.items.find(row => row.key === m.key);
          const base = m.required ? product : product?.options[m.key];
          return <div key={m.key} className="py-2">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" disabled={m.required && !!product}
              checked={selected.has(m.key)} onChange={e => {
                const next = new Set(selected);
                if (e.target.checked) next.add(m.key); else next.delete(m.key);
                choose(next);
              }}/>{m.label}</label>
            {selected.has(m.key) && <div className="mt-2 grid grid-cols-2 gap-3">
              <Input label="Setup" name={'setup-' + m.key} defaultValue={prior?.setup || base?.setup || '0'}/>
              <Input label="Recurring" name={'recurring-' + m.key} defaultValue={prior?.recurring || base?.[interval.toLowerCase()] || '0'}/>
              {m.dependencies.length > 0 && <small className="col-span-2 text-neutral-500">Requires {m.dependencies.join(', ')}</small>}
            </div>}
          </div>;
        })}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Setup discount" name="setupDiscount" defaultValue={price?.setup.discount || '0'}/>
        <Input label="Recurring discount" name="recurringDiscount" defaultValue={price?.recurring.discount || '0'}/>
        {['TERMS','TAX'].map(kind => <label className="text-sm" key={kind}>{kind} policy
          <select key={currency} required className={field} name={kind}>
            <option value="">Select approved version</option>
            {data.policies.filter(p=>p.kind===kind && p.data.currency===currency).map(p=>
              <option key={p.id} value={p.id}>{p.data.name} v{p.number} {kind==='TAX' && p.data.basisPoints+' bp'} / {p.data.from} to {p.data.until}</option>)}
          </select></label>)}
      </div>
      <Input label="Expires (local time)" name="expiry" type="datetime-local" defaultValue={expiry}/>
      {data.policies.filter(p=>p.kind==='TERMS' && p.data.currency===currency).map(p=><details key={p.id}>
        <summary>{p.data.name} v{p.number}</summary><p className="whitespace-pre-wrap">{p.data.text}</p></details>)}
      <p className="text-xs">Use only reviewed terms and tax instructions. No tax or legal policy is supplied.</p>
      <OfferChoices offers={data.offers} pricing={price}/>
      <button className={secondary}>Preview totals</button>
      {preview && <><QuotePrices pricing={preview.pricing}/>
        <button className={primary} type="button" onClick={() => run({ ...preview.draft, action: 'draft' },
          'Save a new immutable draft? This immediately supersedes any current offer and revokes access.')}>Save new draft</button></>}
    </fieldset>
  </form>;
}

function Setup({ agreement, lead, run, busy }) {
  const row = agreement.onboarding;
  return <section className={panel}>
    <h2 className={heading}>Restaurant onboarding</h2>
    <p className="text-sm">Accepted {date(agreement.acceptedAt)} &middot; {row?.attempts || 0} preparation attempts</p>
    <ol className="text-sm">{[[row,'Identity approved'],[row?.restaurantId,'Paused site, settings and branding prepared'],
      [row?.state === 'INVITED' || row?.state === 'OWNER_READY','Owner invited'],[row?.state === 'OWNER_READY','Owner account prepared']].map(([done,label]) =>
      <li key={label}>{done ? 'Done' : 'Pending'} &middot; {label}</li>)}</ol>
    {!row?.restaurantId ? <>
      <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        run({ action: 'prepare', ...Object.fromEntries(new FormData(e.currentTarget)) }, 'Approve this restaurant identity and branding?');
      }}>
        <Input name="name" label="Restaurant name" defaultValue={row?.name || lead.restaurantName}/>
        <Input name="slug" label="Unique restaurant slug" defaultValue={row?.slug}/>
        <Input name="color" label="Primary brand color" defaultValue={row?.color || '#143a31'}/>
        <button className={secondary} disabled={busy}>Approve identity</button>
      </form>
      {row && <button className={primary} disabled={busy} onClick={() => run({ action: 'provision', slug: row.slug, expected: row.updatedAt },
        'Create a paused restaurant for ' + row.slug + ' without grants?')}>Prepare approved site /{row.slug}</button>}
      {row?.state === 'RETRY' && <p>Slug already in use. Approve a different identity before retrying.</p>}
    </> : <><p>{row.name} / {row.slug} &middot; {row.activation ? 'Activated / '+row.activation.source : 'Service activation pending'}</p>
      {row.state !== 'OWNER_READY' && <button disabled={busy} className={primary}
        onClick={() => run({ action: 'owner' }, 'Replace any pending owner invitation for the verified recipient?')}>Invite first owner</button>}</>}
  </section>;
}

export default function Console({ leadId }) {
  const [data, update] = useState(null);
  const [message, notify] = useState('');
  const [page, paginate] = useState(0);
  const [version, refresh] = useState(0);
  const [busy, lock] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    fetch(endpoint + '?' + new URLSearchParams({ lead: leadId, page }), { signal: control.signal, cache: 'no-store' })
      .then(r => r.json()).then(r => {
        if (!r.success) throw new Error(r.error);
        if (!control.signal.aborted) update(r.data);
      }).catch(() => { if (!control.signal.aborted) notify('Unable to load applications. Check administrator access.'); });
    return () => control.abort();
  }, [leadId, version, page]);
  const lead = data?.lead;
  const quote = data?.quote;
  async function run(body, confirmation) {
    if (busy || (confirmation && !window.confirm(confirmation))) return;
    lock(true);
    notify('');
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, leadId, revisionId: quote?.revision.id || null }) });
      const r = await response.json();
      if (!r.success) throw new Error(r.error);
      if (body.action !== 'preview') {
        notify(r.data.state === 'RETRY' ? 'Slug conflict. Existing restaurant preserved.' : 'Saved to application history.');
        update(null);
        refresh(n => n + 1);
      }
      return r.data;
    } catch (error) { notify(error.message); }
    finally { lock(false); }
  }
  function action(name, label) {
    return <button type="button" disabled={busy} className={secondary} onClick={() => run({ action: name }, label + '?')}>{label}</button>;
  }
  const pager = <div className="flex items-center gap-3 text-sm">
    <button className={secondary} disabled={!page} onClick={() => paginate(page - 1)}>Previous</button>{page+1}
    <button className={secondary} disabled={(data?.applications || data?.history || []).length < 20} onClick={() => paginate(page+1)}>Next</button>
  </div>;
  return <div className="space-y-5 text-neutral-900">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl font-semibold tracking-tight">Quotations</h1>
      <a className="underline" href={leadId ? '/platform-admin/quotations' : '/platform-admin/leads'}>{leadId ? 'All applications' : 'Manage leads'}</a></div>
    {message && <p role="status" className="sticky top-2 z-10 rounded-lg border bg-white p-3 shadow">{message}</p>}
    {!data ? <p>Loading applications...</p> : !lead ? <section className={panel}>
      {data.applications.map(a => <a key={a.id} href={link(a.id)} className="flex flex-wrap justify-between gap-3 border-b py-3">
        <strong>{a.restaurantName}</strong><span>{a.commercialStage} &middot; {date(a.createdAt)}</span></a>)}
      {!data.applications.length && <p>No applications on this page.</p>}{pager}
    </section> : <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="min-w-0 space-y-5">
        <section className={panel}>
          <h2 className={heading}>{lead.restaurantName} &middot; {lead.commercialStage}</h2>
          <p>{lead.contactName} / {lead.email || 'No email supplied'} / {lead.phone}</p>
          <p>Requested services &middot; {lead.requestedModules.join(', ') || 'Custom inquiry'}</p>
          <p className="whitespace-pre-wrap text-sm">{lead.message}</p>
          <p className="text-sm">{data.existingCustomer ? 'Existing verified contact' : 'No verified contact on file'}</p>
          {data.matches.map(m => <a key={m.id} href={link(m.id)} className="block text-sm underline">Possible duplicate &middot; {m.restaurantName} / {m.commercialStage}</a>)}
          <p className="rounded bg-stone-100 p-3 text-sm">Internal notes &middot; {lead.internalNotes || 'None'}</p>
          {can(data.permissions,'sales') && !['DRAFT','REVIEWED','ISSUED','ACCEPTED'].includes(quote?.state) && lead.commercialStage !== 'CLOSED' ?
            <form className="space-y-3" onSubmit={e => {
              e.preventDefault();
              run({ action: 'review', requirements: e.currentTarget.elements.requirements.value, stage: e.nativeEvent.submitter.value }, 'Update application review?');
            }}>
              <label className="text-sm">Requirements (internal)<textarea className={field} name="requirements" required rows={3} defaultValue={lead.requirements}/></label>
              <div className="flex flex-wrap gap-2">
                <button disabled={busy} value="UNDER_REVIEW" className={secondary}>Start review</button>
                <button disabled={busy} value="REQUIREMENTS_CONFIRMED" className={primary}>Confirm requirements</button>
                <button disabled={busy} value="CLOSED" className={secondary}>Close</button>
              </div>
            </form> : <p className="text-sm">Internal requirements &middot; {lead.requirements}</p>}
        </section>
        {can(data.permissions,'control') && quote && <section className={panel}>
          <h2 className={heading}>Offer controls</h2>
          <div className="flex flex-wrap gap-2">
            {quote.state === 'DRAFT' && action('approve','Approve draft')}
            {quote.state === 'REVIEWED' && action('issue','Issue quotation')}
            {['DRAFT','REVIEWED','ISSUED'].includes(quote.state) && <>
              {action('withdraw','Withdraw offer')}{new Date(quote.revision.expiresAt) <= new Date() && action('expire','Record expiry')}</>}
            {['ISSUED','ACCEPTED'].includes(quote.state) && <>
              {action('invite','Issue new customer code')}{action('revoke','Revoke codes and sessions')}</>}
          </div>
          <p className="text-sm">{data.delivery ? 'Delivery queue configured' : 'Delivery unavailable. No invitations will be sent.'}</p>
        </section>}
        {can(data.permissions,'prepare') && data.agreement && <Setup agreement={data.agreement} lead={lead} run={run} busy={busy}/>}
        <section className={panel}><h2 className={heading}>Application history</h2>
          {data.history.map(e => <details className="border-t pt-2 text-sm" key={e.id}>
            <summary>{date(e.createdAt)} &middot; {e.action} {e.detail.number || ''}</summary>
            {e.action==='SERVICE_REQUEST'&&<p>{e.detail.items.map(id=>data.offers.find(o=>o.id===id)?.data.en||id).join(' / ')}</p>}
            Actor {e.actorId}{e.detail.revisionId && <p>Revision {e.detail.revisionId}</p>}
            {e.detail.replacement && <p>Replaced by {e.detail.replacement}</p>}
          </details>)}
          {pager}
          {data.past.map(r => <details key={r.id}><summary>Revision {r.number} &middot; {date(r.createdAt)}</summary>
            <p>Revision ID {r.id}</p><QuotePrices pricing={r.pricing}/><p className="whitespace-pre-wrap">{r.termsVersion} &middot; {r.termsText}</p></details>)}
        </section>
      </div>
      <div className="min-w-0 space-y-5">
        {quote && <QuoteSheet quote={{ ...quote, agreement: data.agreement }}/>}
        {can(data.permissions,'sales') && (can(data.permissions,'control') || !['ISSUED','REVIEWED'].includes(quote?.state)) && ['REQUIREMENTS_CONFIRMED','QUOTED'].includes(lead.commercialStage) &&
          <Editor data={data} run={run} busy={busy}/>}
      </div>
    </div>}
  </div>;
}
