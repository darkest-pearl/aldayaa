import {QuoteServices} from './Marketplace';
import {Copy} from './Language';
export function QuotePrices({ pricing: p, renewal=false }) {
  return <div className="space-y-4 text-sm tabular-nums">
    <div className="flex flex-wrap justify-between gap-2 font-semibold">
      <span>{p.packageName ? p.packageName + ' v' + p.packageRevision + ' / tailored' : 'Custom package'}</span>
      <span>{p.currency} &middot; {p.interval.toLowerCase()}</span>
    </div>
    <table className="w-full text-right">
      <thead className="border-y border-neutral-300"><tr><th className="py-3 text-left"><Copy>Service</Copy></th><th><Copy>Setup</Copy></th><th><Copy>Recurring</Copy></th></tr></thead>
      <tbody>{p.items.map(row => <tr key={row.key}><td className="py-2 text-left">{row.label}</td><td>{renewal?'0':row.setup}</td><td>{row.recurring}</td></tr>)}
        {p.market?.map(({offer,setup,recurring})=><tr key={offer.id}><td className="py-2 text-left">{offer.data.en} / {offer.data.ar} v{offer.number}</td><td>{renewal?'0':setup}</td><td>{recurring}</td></tr>)}
        {Object.entries({ subtotal: 'Subtotal', discount: 'Discount', tax: p.taxLabel + ' (' + p.basisPoints + ' bps)', total: 'Total' })
          .map(([key, label]) => <tr className="border-t border-neutral-200" key={key}><th className="py-2 text-left">{label}</th>
            <td>{renewal?'0':p.setup[key]}</td><td>{p.recurring[key]}</td></tr>)}</tbody>
    </table>
    <QuoteServices market={p.market}/>
    <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-emerald-50 p-4 font-semibold text-emerald-950">
      <span>{renewal?'Recurring period':'Setup and first period'}</span><span>{p.currency} {renewal?p.recurring.total:p.firstPeriod}</span>
    </div>
  </div>;
}

export function QuoteSheet({ quote }) {
  const r = quote.revision;
  return <article className="quote-sheet min-w-0 space-y-6 rounded-xl border border-neutral-200 bg-white p-5 text-neutral-900 shadow-sm [overflow-wrap:anywhere] md:p-8">
    <header className="border-t-4 border-emerald-900 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Quotation &middot; Revision {r.number}</h2>
        <strong className="rounded bg-stone-100 px-3 py-1 text-xs">{quote.state}</strong>
      </div>
      <p className="my-2 text-xs text-neutral-600">{quote.reference}</p>
      <p>{r.business} &middot; {r.contact}</p>
      <p className="mt-2 text-sm text-neutral-600">{quote.issuedAt && 'Issued ' + new Date(quote.issuedAt).toUTCString() + ' / '}Valid until {new Date(r.expiresAt).toUTCString()}</p>
    </header>
    <QuotePrices pricing={r.pricing} />
    <section><h3 className="font-semibold">Service terms &middot; {r.termsVersion}</h3>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{r.termsText}</p>
    </section>
    {quote.agreement && <p><Copy>Agreement</Copy> {quote.agreement.id} &middot; Accepted {new Date(quote.agreement.acceptedAt).toUTCString()}</p>}
    <button type="button" className="font-semibold text-emerald-900 underline print:hidden" onClick={() => window.print()}><Copy>Print quotation</Copy></button>
  </article>;
}
