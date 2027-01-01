'use client';
import Marketplace from '../../components/Marketplace';
import {Copy,useLanguage} from '../../components/Language';
import {translate,localDate} from '../../lib/locale';

import { useEffect, useState } from 'react';
import Subscription from './Subscription';
import { QuoteSheet } from '../../components/Quotation';
import { PASSWORD_GUIDANCE } from '../../lib/password-policy';

const button = 'rounded-lg bg-[#143a31] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50';
const field = 'mt-2 block w-full rounded-lg border border-neutral-300 bg-white p-3';
async function send(body,page=1) {
  const response = await fetch(page>1?'/api/customer?page='+page:'/api/customer', {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const result = await response.json();
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export default function Customer() {
  const lang=useLanguage();
  const tr=text=>translate(lang,text);

  const [data, set] = useState(null);
  const [message, notice] = useState('');
  const [busy, lock] = useState(true);
  const [owner, mode] = useState(false);
  useEffect(() => {
    let live = true;
    send()
      .then((value) => {
        if (live) set(value);
      })
      .catch(() => {})
      .finally(() => {
        if (live) lock(false);
      });
    const reset = (event) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', reset);
    return () => {
      live = false;
      window.removeEventListener('pageshow', reset);
    };
  }, []);
  const billing = data?.agreement?.billing;
  async function act(body) {
    if (busy) return;
    lock(true);
    notice('');
    try {
      if (body.action === 'refresh') {
        set(await send(undefined,body.page));
        return;
      }
      const result = await send(body);
      if(body.action==='shortlist')return notice(lang==='ar'?'تم تسجيل طلب العرض':'Custom quotation requested.');
      if (['checkout', 'consent'].includes(body.action)) {
        if(result.localPending)return notice('Local simulation ready. Run settle in the acceptance console, then refresh.');
        if (result.url) {
          window.location.assign(result.url);
          return;
        }
        notice('Checking payment status. Refresh before retrying.');
      }
      if (body.action === 'logout') {
        set(null);
        return;
      }
      if (body.action === 'owner') {
        notice(
          result.pending
            ? 'Owner account prepared. Restaurant access is pending separate activation.'
            : 'Owner account created. Use your restaurant sign-in page.'
        );
        return;
      }
      set(await send());
    } catch {
      if(body.action==='shortlist')return notice(lang==='ar'?'حدث القائمة ثم أعد المحاولة':'Refresh the catalog and try again.');
      if (body.subscriptionId)
        return notice('Subscription change unavailable. Refresh verified status or contact billing support.');
      if (['checkout', 'refresh'].includes(body.action))
        return notice('Checkout unavailable. Refresh status or request a new access code.');
      set(null);
      notice('Unable to complete this request. Check the code and expiry or ask for a new invitation.');
    } finally {
      lock(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#f3f5f1] px-4 py-10 text-neutral-900 md:py-16">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center justify-between gap-4 print:hidden">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">RestaurantOps</p>
            <h1 className="mt-2 text-3xl font-semibold">{data ? data.application.business : 'Your invitation'}</h1>
          </div>
          {data && (
            <button disabled={busy} onClick={() => act({ action: 'logout' })}>
              <Copy>Sign out</Copy>
            </button>
          )}
        </header>
        {message && (
          <p role="status" className="rounded-lg bg-white p-4">
            <Copy>{message}</Copy>
          </p>
        )}
        {!data && !busy && (
          <form
            method="post"
            className="space-y-5 rounded-xl bg-white p-6 shadow-sm"
            onSubmit={(event) => {
              event.preventDefault();
              const values = Object.fromEntries(new FormData(event.currentTarget));
              event.currentTarget.reset();
              act({ ...values, action: owner ? 'owner' : 'exchange' });
            }}
          >
            <div className="flex flex-wrap gap-2">
              {['Review a quotation', 'Set up owner account'].map((label, i) => (
                <button
                  type="button"
                  className={owner === Boolean(i) ? button : 'px-4 py-2 text-sm'}
                  key={label}
                  onClick={() => {
                    mode(Boolean(i));
                    notice('');
                  }}
                >
                  {tr(label)}
                </button>
              ))}
            </div>
            <label className="block text-sm font-medium">
              <Copy>Single-use code</Copy>
              <input
                key={String(owner)}
                name="code"
                type="password"
                autoComplete="one-time-code"
                minLength={43}
                maxLength={43}
                required
                className={field}
              />
            </label>
            {owner && (
              <label className="block text-sm">
                <Copy>Choose your password</Copy>
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  required
                  autoComplete="new-password"
                  className={field}
                />
                {PASSWORD_GUIDANCE}
              </label>
            )}
            <p className="text-sm text-neutral-600">
              {lang==='ar'?'تنتهي صلاحية الرموز خلال ١٥ دقيقة.':'Codes expire in 15 minutes.'}{' '}
              <a href="/recovery" className="underline">
                <Copy>Recover quotation access</Copy>
              </a>{' '}
              {lang==='ar'?'أو تواصل مع فريق الدعم.':'or contact your onboarding team.'}
            </p>
            <button className={button}>{tr(owner ? 'Create owner account' : 'View quotation')}</button>
          </form>
        )}
        {busy && <p role="status"><Copy>Checking access...</Copy></p>}
        {data && (
          <>
            <p className="text-sm print:hidden">
              <Copy>Application for</Copy> {data.application.business} &middot; {data.application.email}
            </p>
            <details className="print:hidden">
              <summary className="cursor-pointer py-3 font-semibold">{lang==='ar'?'سوق الوكلاء والاشتراكات':'Agent marketplace & subscriptions'}</summary>
              <Marketplace marketplace={data.marketplace} passes={billing?.passes} act={act} busy={busy}/>
            </details>
            <QuoteSheet quote={data} />
            {data.state === 'ISSUED' && (
              <form
                method="post"
                className="space-y-4 rounded-xl bg-white p-6 print:hidden"
                onSubmit={(e) => {
                  e.preventDefault();
                  act({ action: 'accept', revisionId: data.revision.id, confirm: true });
                }}
              >
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1" required />I accept revision {data.revision.number}, its
                  prices and service terms {data.revision.termsVersion}. I am authorized to agree for this business.
                </label>
                <p className="text-sm">
                  Acceptance records your agreement. No payment is collected and services remain inactive.
                </p>
                <div className="flex gap-5">
                  <button className={button} disabled={busy}>
                    <Copy>Accept quotation</Copy>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      window.confirm(tr('Decline this quotation?')) &&
                      act({ action: 'decline', revisionId: data.revision.id, confirm: true })
                    }
                  >
                    <Copy>Decline</Copy>
                  </button>
                </div>
              </form>
            )}
            {data.agreement && (
              <p className="rounded-lg bg-white p-5 print:hidden">
                Onboarding &middot;{' '}
                {billing?.receipt?.end || data.agreement.onboarding?.activation
                  ? 'Setup complete / ' + data.agreement.onboarding.restaurant.status
                  : data.agreement.onboarding?.state.replaceAll('_', ' ') || 'Awaiting preparation'}
                .
              </p>
            )}
            {billing?.subscription && (
              <Subscription billing={billing} pricing={data.revision.pricing} busy={busy} act={act} />
            )}
            {billing && (
              <section className="space-y-4 rounded-xl bg-white p-6">
                <h2 className="text-lg font-semibold">
                  Sandbox payment &middot; {billing.currency} {billing.amount}
                </h2>
                {billing.receipt ? (
                  <>
                    <p>
                      <Copy>Verified</Copy> {localDate(lang,billing.receipt.verified)} &middot; Receipt{' '}
                      {billing.receipt.id}
                    </p>
                    <p>
                      {billing.receipt.end
                        ? 'Service period from ' +
                          localDate(lang,billing.receipt.start) +
                          ' until ' +
                          localDate(lang,billing.receipt.end)
                        : 'Activation pending. No further payment needed.'}
                    </p>
                    {billing.receipt.refunds.map((r, n) => (
                      <p key={n}>
                        Refund verified {billing.currency} {r.amount} on {localDate(lang,r.date)}
                      </p>
                    ))}
                  </>
                ) : billing.available ? (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => act({ action: 'checkout', agreementId: data.agreement.id })}
                  >
                    <Copy>Start or resume test checkout</Copy>
                  </button>
                ) : (
                  <p>{billing.free ? 'No payment due.' : 'Checkout unavailable pending review.'}</p>
                )}
                {billing.history.map((x, n) => (
                  <p key={n}>
                    {localDate(lang,x.date)} &middot; {x.state}
                  </p>
                ))}
                <button
                  className="underline print:hidden"
                  disabled={busy}
                  onClick={() => act({ action: 'refresh' })}
                >
                  <Copy>Refresh verified status</Copy>
                </button>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
