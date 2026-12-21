'use client';
import { Copy, useLanguage } from '../../components/Language';
import { QuotePrices } from '../../components/Quotation';
const button = 'rounded-lg bg-emerald-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50';
import { localDate, localAmount } from '../../lib/locale';
function useDate() {
  const lang = useLanguage();
  return (d) => (lang === 'ar' ? localDate(lang, d) : new Date(d).toUTCString());
}
function Invoice({ invoice: i }) {
  const date = useDate();
  const lang = useLanguage();
  const doc = { document: 'Sandbox commercial service invoice', ...i };
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'service-' + i.id + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-semibold">
        {date(i.start)} /{' '}
        {lang === 'ar' ? localAmount(lang, i.amount, i.pricing.currency) : i.pricing.currency + ' ' + i.amount} /{' '}
        {i.state}
      </summary>
      <div className="mt-4 space-y-4">
        <p>Sandbox commercial service invoice {i.id}</p>
        <p>
          {date(i.start)} through {date(i.end)} (exclusive)
        </p>
        <QuotePrices pricing={i.pricing} renewal={i.renewal} />
        <p>
          {i.verified ? 'Capture verified ' + date(i.verified) : 'Payment outstanding'} /{' '}
          {i.issued ? 'Service issued' : 'Service pending'}
        </p>
        {i.refunds?.map((r) => (
          <p key={r.reference}>
            Refund {r.reference} / {r.amount} / {date(r.date)}
          </p>
        ))}
        {i.reviews?.map((r) => (
          <p key={r.kind + r.reference}>
            {r.kind} / {r.reference}
          </p>
        ))}
        <div className="flex gap-4 print:hidden">
          <button className="underline" onClick={() => window.print()}>
            <Copy>Print open documents</Copy>
          </button>
          <button className="underline" onClick={download}>
            <Copy>Download invoice (JSON)</Copy>
          </button>
        </div>
      </div>
    </details>
  );
}
export default function Subscription({ billing, pricing, busy, act }) {
  const date = useDate();
  const s = billing.subscription;
  const next = s.scheduled || s.current;
  const p = next.pricing;
  const j = s.outstanding;
  const failed = ['FAILED', 'PAST_DUE'].includes(j?.state);
  const run = (action) =>
    act({
      action,
      subscriptionId: s.id,
      boundary: s.through,
      plan: action === 'acceptChange' ? s.proposal.id : next.id,
      confirm: true,
    });
  const consent = (action) => (
    <form
      className="space-y-3 print:hidden"
      key={action + next.id + s.through}
      onSubmit={(e) => {
        e.preventDefault();
        run(action);
      }}
    >
      <label className="block">
        <input type="checkbox" required /> I authorize recurring sandbox charges of {p.currency} {p.recurring.total}{' '}
        {p.interval.toLowerCase()} until I cancel.
        {failed
          ? ' Retry the outstanding period now.'
          : ' Start at the next boundary or immediately if expired.'}{' '}
        Up to two automatic retries within {s.graceDays} days. Cancellation stops future attempts. A charge already
        submitted may need review.
      </label>
      <button className={button} disabled={busy}>
        {action === 'reverseCancellation'
          ? 'Reverse cancellation'
          : failed
            ? 'Recover payment with Stripe'
            : s.enabled
              ? 'Update payment method with Stripe'
              : 'Set up renewal with Stripe'}
      </button>
    </form>
  );
  return (
    <section className="space-y-5 rounded-xl border bg-white p-5 [overflow-wrap:anywhere]">
      <header className="border-t-4 border-emerald-900 pt-4">
        <h2 className="text-xl font-semibold">
          {s.current.packageName} / {s.state}
        </h2>
        <p>
          {s.current.pricing.interval} / {s.current.pricing.items.map((l) => l.label).join(', ')}
        </p>
        <p>
          <Copy>Paid period ends</Copy> {date(s.through)}
        </p>
        <p>
          {s.enabled && !failed
            ? 'Next renewal ' + date(s.through)
            : s.cancel
              ? 'Cancellation requested'
              : failed
                ? 'Payment outstanding'
                : 'Automatic renewal off'}
        </p>
      </header>
      {['STOP_PENDING', 'CANCEL_PENDING', 'COLLECTION_COMMITTED', 'CAPTURE_REVIEW'].includes(s.state) && (
        <p role="status">
          A charge has already been submitted or committed. Its outcome or access requires review. No refund is
          automatic.
        </p>
      )}
      {failed && (
        <div role="alert" className="rounded-lg bg-amber-50 p-4">
          Payment failed for {date(j.start)} to {date(j.end)}. Collection grace ends {date(j.graceUntil)}.{' '}
          {j.retry ? 'Next check ' + date(j.retry) : 'Automatic retries stopped.'} Paid modules require verified
          payment.
        </div>
      )}
      {s.scheduled && (
        <div>
          <h3 className="font-semibold">Approved change at renewal</h3>
          <QuotePrices pricing={p} renewal />
          <p className="whitespace-pre-line">{next.terms}</p>
        </div>
      )}
      {!s.stopped && (
        <div className="space-y-4 print:hidden">
          {!['STOP_PENDING', 'CANCEL_PENDING', 'COLLECTION_COMMITTED', 'CAPTURE_REVIEW'].includes(s.state) &&
            (s.canReverse ? consent('reverseCancellation') : consent('consent'))}
          {!s.cancel && (
            <button
              className="underline"
              disabled={busy}
              onClick={() => {
                if (window.confirm('End service at the paid boundary and stop renewal?')) run('cancelRenewal');
              }}
            >
              <Copy>Cancel at period end</Copy>
            </button>
          )}
        </div>
      )}
      {s.proposal && s.enabled && (
        <form
          key={s.proposal.id}
          className="space-y-4 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            run('acceptChange');
          }}
        >
          <h3 className="text-lg font-semibold">Proposed change from {date(s.proposal.effective)}</h3>
          <QuotePrices pricing={s.proposal.pricing} renewal />
          {p.interval === s.proposal.pricing.interval && (
            <p>
              For comparison, unused time today would credit {p.currency} {s.estimate.credit} and cost {p.currency}{' '}
              {s.estimate.debit} on the proposed plan.
            </p>
          )}
          <p>Due today {p.currency} 0.00. Changes take effect at renewal. No partial-period adjustments.</p>
          <p className="whitespace-pre-wrap">{s.proposal.terms}</p>
          <label className="block">
            <input type="checkbox" required /> I accept the revised terms and authorize the new recurring total and
            interval shown above until cancellation.
          </label>
          <button className={button} disabled={busy}>
            <Copy>Approve revised agreement</Copy>
          </button>
        </form>
      )}
      <h3 className="font-semibold">
        <Copy>Service invoices</Copy>
      </h3>
      <p className="text-sm">Sandbox documents only. Tax and legal policies await approval.</p>
      {s.invoices.map((i) => (
        <Invoice key={i.id} invoice={{ ...i, renewal: true }} />
      ))}
      <Invoice invoice={{ ...billing.receipt, state: 'PAID', issued: true, pricing }} />
      <nav className="flex gap-4 print:hidden" aria-label="Billing history">
        <button
          className={button}
          disabled={busy || s.page === 1}
          onClick={() => act({ action: 'refresh', page: s.page - 1 })}
        >
          <Copy>Newer</Copy>
        </button>
        <span>{s.page}</span>
        <button
          className={button}
          disabled={busy || !s.more}
          onClick={() => act({ action: 'refresh', page: s.page + 1 })}
        >
          <Copy>Older</Copy>
        </button>
      </nav>
      <details>
        <summary className="cursor-pointer font-semibold">
          <Copy>Recent account activity</Copy>
        </summary>
        {s.events.map((r, k) => (
          <p key={k} className="mt-2 text-sm">
            {date(r.createdAt)} / {r.action}
          </p>
        ))}
      </details>
    </section>
  );
}
