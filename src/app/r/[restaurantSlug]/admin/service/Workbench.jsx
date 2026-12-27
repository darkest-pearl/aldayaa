import { displayMinor } from '../../../../../lib/money';

const card =
  'min-w-0 space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm print:break-inside-avoid';
const form =
  'flex flex-wrap items-end gap-3 print:hidden [&_input]:max-w-full [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_select]:max-w-full [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_button]:rounded-lg [&_button]:bg-emerald-900 [&_button]:px-4 [&_button]:py-2 [&_button]:text-white';
function money(n, c) {
  return n == null ? '—' : (String(n).startsWith('-') ? '−' : '') + displayMinor(String(n).replace('-', ''), c);
}
function qty(n) {
  return n == null ? '—' : String(Number(n) / 1000000);
}
function download(rows) {
  const keys = [
    'register',
    'cashierId',
    'state',
    'currency',
    'opening',
    'gross',
    'cash',
    'terminal',
    'movements',
    'corrections',
    'expected',
    'counted',
    'difference',
    'openedAt',
    'submittedAt',
    'approvedAt',
    'approverId',
    'reason',
  ];
  const data = [keys, ...rows.map((s) => keys.map((k) => s[k] ?? ''))]
    .map((row) =>
      row
        .map(
          (x) =>
            '"' +
            String(x)
              .replace(/^[\s]*[+=@-]/, "'$&")
              .replaceAll('"', '""') +
            '"'
        )
        .join(',')
    )
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + data], { type: 'text/csv' }));
  a.download = 'shifts-minor-units.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Pager({ page = 0, more, change, query, label, search, ar }) {
  return (
    <form
      className={form}
      onSubmit={(e) => {
        e.preventDefault();
        if (search) search(e.currentTarget.query.value.trim());
      }}
    >
      {search && (
        <>
          <input name="query" aria-label={label} defaultValue={query} placeholder={label} maxLength={80} />
          <button>{ar ? 'بحث' : 'Search'}</button>
        </>
      )}
      {page > 0 && (
        <button type="button" onClick={() => change(page - 1)}>
          {ar ? 'السابق' : 'Previous'}
        </button>
      )}
      {(page > 0 || more) && (
        <span>
          {ar ? 'صفحة' : 'Page'} {page + 1} {more && ' · …'}
        </span>
      )}
      {more && (
        <button type="button" onClick={() => change(page + 1)}>
          {ar ? 'المزيد' : 'More'}
        </button>
      )}
    </form>
  );
}
export function Workbench({ section, d, ar, save, pager, slug }) {
  const l = (a, b) => (ar ? b : a);
  const state = (x) =>
    ar
      ? {
          LATE: 'فرق بعد الإغلاق',
          ACKNOWLEDGE: 'توثيق',
          DECLINE: 'رفض',
          OPEN: 'مفتوح',
          SUBMITTED: 'بانتظار المراجعة',
          APPROVED: 'معتمد',
          DRAFT: 'مسودة',
          REQUESTED: 'طلب اعتماد',
          ORDERED: 'تم الطلب',
          PARTIAL: 'استلام جزئي',
          RECEIVED: 'مستلم',
          CANCELLED: 'ملغى',
          CLOSED: 'مغلق',
          PENDING: 'قيد الانتظار',
          FAILED: 'فشل',
          SUPPRESSED: 'موقوف',
          SIMULATED: 'محاكاة',
          RETRY: 'إعادة المحاولة',
          LOCAL: 'محلي',
          IN: 'إيداع',
          OUT: 'سحب',
          REUSE: 'إرجاع',
          REVERSAL: 'قيد عكسي',
          COUNT: 'جرد',
          WASTE: 'هدر',
          SPOILAGE: 'تلف',
          DAMAGE: 'ضرر',
          ADD: 'إضافة',
          REMOVE: 'خصم',
          CONSUME: 'استهلاك',
          RECEIPT: 'استلام',
          VOID: 'إبطال',
          CORRECTION: 'تصحيح',
          REJECT: 'رفض',
          'Price difference': 'فرق السعر',
          'Receipt mismatch': 'فرق الاستلام',
          'Supplier or currency': 'المورد أو العملة',
        }[x] || x
      : x;
  const run = (input) => save({ action: 'WORK', section, input });
  const submit = (fn) => (e) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    run(fn(Object.fromEntries(data), data, e.nativeEvent.submitter?.value));
  };
  const input = (name, label, initial = '', required = true) => (
    <label className="grid min-w-0 gap-1 text-sm">
      {label}
      <input name={name} required={required} defaultValue={initial} maxLength={240} />
    </label>
  );
  const reason = input('reason', l('Reason', 'السبب')),
    currency = input('currency', l('Currency', 'العملة'), 'AED'),
    amount = input('amount', l('Amount', 'المبلغ'));
  if (section === 'BULLETIN')
    return (
      <form className={card + ' ' + form} onSubmit={submit((x) => x)}>
        {d.announcement && (
          <>
            {input('en', 'English', d.copy.en, false)}
            {input('ar', 'العربية', d.copy.ar, false)}
          </>
        )}
        {d.contact &&
          input(
            'phone',
            l('WhatsApp contact only (+country code)', 'للتواصل فقط عبر واتساب (+رمز الدولة)'),
            d.phone,
            false
          )}
        <button>{l('Publish', 'نشر')}</button>
      </form>
    );
  if (section === 'NOTICES')
    return (
      <>
        <article className={card}>
          <h2 className="text-xl font-semibold">{l('Delivery review', 'مراجعة الإشعارات')}</h2>
          <p>
            {l(
              'Only local simulation is active. External channels are disabled.',
              'المحاكاة المحلية فقط متاحة. القنوات الخارجية معطلة.'
            )}
          </p>
          <form
            className={form}
            onSubmit={submit((_, f) => ({
              muted: d.channels.filter((c) => !f.has(c)),
              disabled: Object.keys(d.templates).filter((c) => !f.has(c)),
            }))}
          >
            {d.channels.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  name={c}
                  disabled={c !== 'LOCAL'}
                  defaultChecked={c === 'LOCAL' && !d.muted.includes(c)}
                />{' '}
                {state(c)}
              </label>
            ))}
            <div className="grid w-full gap-2">
              {Object.entries(d.templates).map(([k, v]) => (
                <label key={k}>
                  <input type="checkbox" name={k} defaultChecked={!d.disabled.includes(k)} /> {v[0]} · {v[1]}
                </label>
              ))}
            </div>
            <button>{l('Save events', 'حفظ الأحداث')}</button>
            <button type="button" onClick={() => save({ action: 'SIMULATE' })}>
              {l('Process queue', 'معالجة الطابور')}
            </button>
          </form>
          {d.stats.map((x) => (
            <span key={x.state + x.channel} className="me-3 inline-block rounded-md bg-stone-100 p-2">
              {state(x.channel)} · {state(x.state)} {x._count}
            </span>
          ))}
        </article>
        {d.jobs.map((j) => (
          <article className={card} key={j.id}>
            <strong>{d.templates[j.event][ar ? 1 : 0]}</strong> · {j.locale} · {j.channel} · {state(j.state)} ·{' '}
            {j.lastCode}{' '}
            <p>
              {l('Attempts', 'المحاولات')} {j.attempts} · {j.createdAt} → {j.finishedAt || j.nextAttempt}
            </p>
            {j.retry && (
              <button className="underline" onClick={() => run({ op: 'RETRY', id: j.id })}>
                {l('Retry', 'إعادة المحاولة')}
              </button>
            )}
          </article>
        ))}
      </>
    );
  if (section === 'DRAWER')
    return (
      <>
        <section className={card}>
          <h2 className="text-xl font-semibold">{l('Register reconciliation', 'تسوية الصندوق')}</h2>
          <form className={form} onSubmit={submit((x) => ({ ...x, op: 'OPEN' }))}>
            {input('register', l('Register', 'الصندوق'))}
            {currency}
            {input('amount', l('Opening float', 'الرصيد الافتتاحي'), '0')}
            <button>{l('Open shift', 'فتح وردية')}</button>
          </form>
          <div className={form}>
            <button onClick={() => window.print()}>{l('Print page', 'طباعة الصفحة')}</button>
            <button onClick={() => download(d.shifts)}>
              {l('Export page · minor units', 'تصدير الصفحة بالوحدات الصغرى')}
            </button>
          </div>
        </section>
        {d.closed?.length > 0 && (
          <details className={card}>
            <summary>
              {l(
                'Late discrepancy · evidence only, no refund or posting',
                'فرق بعد الإغلاق · توثيق فقط دون رد أو ترحيل'
              )}
            </summary>
            <form className={form} onSubmit={submit((x) => ({ ...x, op: 'LATE' }))}>
              <select required name="id">
                {d.closed.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.reference} · {c.id} · {c.currency} {money(c.net, c.currency)}
                  </option>
                ))}
              </select>
              <input name="amount" required placeholder={l('Disputed amount', 'المبلغ محل الخلاف')} />
              <input name="reference" required placeholder={l('Evidence reference', 'مرجع الإثبات')} />
              {reason}
              <button>{l('File exception', 'سجل الفرق')}</button>
            </form>
          </details>
        )}
        {d.requests.map((r) => (
          <article key={r.id} className={card}>
            <strong>
              {r.reference} · {state(r.kind)} · {r.currency} {money(r.deltaMinor, r.currency)}
            </strong>
            <p>
              {r.originalId} · {r.method} · {r.reason}
            </p>
            <form className={form} onSubmit={submit((x, _, op) => ({ ...x, id: r.id, op }))}>
              {reason}
              {r.kind === 'LATE' ? (
                <>
                  <p>
                    {r.subject} · {l('Evidence only', 'توثيق فقط')}
                  </p>
                  <button value="ACKNOWLEDGE">{l('Confirm discrepancy', 'تأكيد الفرق')}</button>
                  <button value="DECLINE">{l('Reject', 'رفض')}</button>
                </>
              ) : (
                <>
                  <button value="APPROVE">{l('Approve ledger change', 'اعتماد التصحيح')}</button>
                  <button value="REJECT">{l('Reject', 'رفض')}</button>
                </>
              )}
            </form>
          </article>
        ))}
        {d.shifts.map((s) => (
          <article key={s.id} className={card}>
            <h3 className="font-semibold">
              {s.register} · {s.cashierId} · {state(s.state)} · {s.currency}
            </h3>
            <p>
              {s.openedAt} · {s.approvedAt} {s.reason}
            </p>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Object.entries({
                opening: l('Opening', 'الافتتاح'),
                cash: l('Net cash', 'صافي النقد'),
                terminal: l('Terminal', 'الجهاز'),
                movements: l('In / out', 'الإيداع والسحب'),
                corrections: l('Reversals', 'القيود العكسية'),
                expected: l('Expected', 'المتوقع'),
                counted: l('Counted', 'الفعلي'),
                difference: l('Difference', 'الفرق'),
              }).map(([k, label]) => (
                <div className="bg-stone-50 p-2" key={k}>
                  <dt className="text-sm">{label}</dt>
                  <dd dir="ltr" className="text-xl tabular-nums">
                    {money(s[k], s.currency)}
                  </dd>
                </div>
              ))}
            </dl>
            {s.state === 'OPEN' && s.mine && (
              <form className={form} onSubmit={submit((x) => ({ ...x, id: s.id, op: 'SUBMIT' }))}>
                {input('amount', l('Cash count', 'النقد الفعلي'))}
                <button>{l('Submit close', 'طلب الإغلاق')}</button>
              </form>
            )}
            {s.state === 'OPEN' && d.manager && (
              <form className={form} onSubmit={submit((x, _, op) => ({ ...x, id: s.id, op }))}>
                {amount}
                {reason}
                <button value="IN">{l('Cash in', 'إيداع')}</button>
                <button value="OUT">{l('Cash out', 'سحب')}</button>
              </form>
            )}
            {s.state === 'SUBMITTED' && d.manager && !s.mine && (
              <form className={form} onSubmit={submit((x) => ({ ...x, id: s.id, op: 'SIGN' }))}>
                {reason}
                <button>{l('Approve close', 'اعتماد الإغلاق')}</button>
              </form>
            )}
            {d.history
              .filter((x) => x.shiftId === s.id)
              .map((x) => (
                <p key={x.id}>
                  {state(x.kind)} {money(x.deltaMinor, s.currency)} · {x.reason} · {x.createdAt}
                </p>
              ))}
          </article>
        ))}
      </>
    );
  if (section === 'STOCK')
    return (
      <>
        <h2 className="text-xl font-semibold">
          {l('Stock control · 30-day movements', 'مراقبة المخزون · حركات ٣٠ يومًا')}
        </h2>
        {d.items.map((i) => (
          <article className={card} key={i.id}>
            <strong>
              {i.name} · {i.currentStock} {i.unit}
            </strong>{' '}
            · {l('Reorder at', 'حد الطلب')} {i.reorderLevel ?? '—'}
            <form
              className={form}
              onSubmit={submit((x) => {
                if (x.op !== 'REUSE') delete x.orderId;
                return { ...x, id: i.id };
              })}
            >
              <select name="op" aria-label={l('Movement', 'الحركة')}>
                {[
                  'WASTE',
                  'SPOILAGE',
                  'DAMAGE',
                  ...(d.manager ? ['COUNT', 'ADD', 'REMOVE', ...(d.recipes ? ['REUSE'] : [])] : []),
                ].map((k) => (
                  <option key={k} value={k}>
                    {state(k)}
                  </option>
                ))}
              </select>
              {input('quantity', l('Quantity / count', 'الكمية أو الجرد'))}
              {reason}
              {d.manager &&
                d.recipes &&
                input('orderId', l('Cancelled ticket ID for reuse', 'معرّف الطلب الملغى للإرجاع'), '', false)}
              <button>{l('Record', 'تسجيل')}</button>
            </form>
            {d.report
              .filter((x) => x.id === i.id)
              .map((x, k) => (
                <p key={k}>
                  {state(x.kind)} × {x.n} · {qty(x.delta)} {i.unit}
                </p>
              ))}
            {d.counts
              .filter((x) => x.itemId === i.id)
              .map((x, k) => (
                <p key={k}>
                  {x.createdAt} · {qty(x.beforeMicros)} → {qty(x.afterMicros)} · {x.reason}
                </p>
              ))}
          </article>
        ))}
      </>
    );
  if (section !== 'PROCUREMENT') return null;
  return (
    <>
      <section className={card}>
        <h2 className="text-xl font-semibold">{l('Replenishment', 'تجديد المخزون')}</h2>
        <p>
          {l(
            'At or below threshold, target twice the threshold less stock and outstanding requests.',
            'عند بلوغ حد الطلب نستهدف ضعفه بعد خصم المخزون والكميات المعلقة.'
          )}
        </p>
        {d.owner && (
          <form className={form} onSubmit={submit((x) => ({ ...x, op: 'LIMIT' }))}>
            {currency}
            {amount}
            <button>{l('Set manager limit', 'تحديد سقف المدير')}</button>
          </form>
        )}
        {d.limit?.approvalCurrency}{' '}
        {d.limit?.approvalCurrency && money(d.limit.approvalMinor, d.limit.approvalCurrency)}
        {d.items.map((i) => (
          <details className="border-t py-3" key={i.id} open={!!i.suggested}>
            <summary>
              {i.name} · {i.currentStock} {i.unit} · {l('Threshold', 'الحد')} {i.reorderLevel ?? '—'} ·{' '}
              {l('Pending', 'المعلق')} {i.pending} · {l('Suggested', 'المقترح')} {i.review ? '—' : i.suggested}
            </summary>
            {d.history
              .filter((x) => x.id === i.id)
              .map((x) => (
                <p key={x.id}>
                  {l('Last recorded price', 'آخر سعر مسجل')} {x.currency} {x.unitCost} / {x.unit}
                </p>
              ))}
            {d.manager && (
              <form
                className={form}
                onSubmit={submit((x) => ({ op: 'PREFER', id: i.id, supplierId: x.supplierId || null }))}
              >
                <select
                  name="supplierId"
                  defaultValue={i.preferredSupplierId || ''}
                  aria-label={l('Supplier', 'المورد')}
                >
                  <option value="">—</option>
                  {d.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button>{l('Set preferred supplier', 'اختيار المورد المفضل')}</button>
              </form>
            )}
            {i.suggested > 0 && (
              <button
                className="py-2 underline"
                onClick={() => run({ op: 'DRAFT', id: i.id, quantity: String(i.suggested) })}
              >
                {l('Create draft', 'إنشاء مسودة')}
              </button>
            )}
          </details>
        ))}
      </section>
      <a className="block underline" href={'/r/' + slug + '/admin/purchase-requests'}>
        {l('Purchase requests', 'طلبات الشراء')}
      </a>
      {pager}
      {d.requests.map((r) => (
        <article className={card} key={r.id}>
          <strong>
            {r.reference} · {state(r.status)} · {r.currency} ·{' '}
            {d.suppliers.find((s) => s.id === r.supplierId)?.name}
          </strong>
          {r.lines.map((x) => (
            <section key={x.id} className="space-y-2 border-t py-2">
              <p>
                {x.itemName} · {l('Ordered', 'المطلوب')} {x.quantity} {x.unit}
                {x.orderedMicros && (
                  <>
                    {' '}
                    · {l('Received', 'المستلم')} {qty(x.receivedMicros)} · {l('Remaining', 'المتبقي')}{' '}
                    {qty(BigInt(x.orderedMicros) - BigInt(x.receivedMicros))}
                  </>
                )}{' '}
                {x.unitMinor && money(x.unitMinor, r.currency)}
                {x.invoiced !== undefined && (
                  <>
                    {' '}
                    · {l('Invoiced', 'المفوتر')} {qty(x.invoiced)} · {l('Uninvoiced', 'غير المفوتر')} {x.uninvoiced==null?'—':qty(x.uninvoiced)} ·{' '}
                    {l('Unit price differences', 'فروق سعر الوحدة')}{' '}
                    {x.differences.map((v) => money(v, r.currency)).join(', ') || '—'}
                  </>
                )}
              </p>
              {d.receipts
                .filter((z) => z.lineId === x.id)
                .map((z) => (
                  <p key={z.id}>
                    {z.createdAt} · {qty(z.received)} · {l('Damaged', 'التالف')} {qty(z.damaged)} {z.reason}
                  </p>
                ))}
              {['ORDERED', 'PARTIAL'].includes(r.status) && BigInt(x.orderedMicros) > BigInt(x.receivedMicros) && (
                <form
                  className={form}
                  onSubmit={submit((v) => {
                    if (!v.reason) delete v.reason;
                    return { ...v, op: 'RECEIVE', id: r.id, lineId: x.id };
                  })}
                >
                  {input('quantity', l('Accepted', 'المقبول'))}
                  {input('damaged', l('Rejected damage', 'التالف المرفوض'), '0')}
                  {input('reason', l('Damage reason', 'سبب التلف'), '', false)}
                  <button>{l('Receive', 'استلام')}</button>
                </form>
              )}
            </section>
          ))}
          {r.purchaseInvoices?.map((x) => (
            <p key={x.invoiceNumber}>
              {x.invoiceNumber} · {l('Manual balance due', 'المستحق حسب السجل اليدوي')} {x.currency}{' '}
              {money(x.due, x.currency)}
            </p>
          ))}
          {r.exceptions?.map((x) => (
            <p className="text-amber-900" key={x}>
              {state(x)}
            </p>
          ))}
          {r.status === 'REQUESTED' && d.manager && (
            <form
              className={form}
              onSubmit={submit((x) => ({
                op: 'APPROVED',
                id: r.id,
                currency: x.currency,
                prices: r.lines.map((v) => ({ id: v.id, amount: x[v.id] })),
              }))}
            >
              {currency}
              {r.lines.map((x) => (
                <div key={x.id}>{input(x.id, l('Unit cost ', 'تكلفة الوحدة ') + x.itemName)}</div>
              ))}
              <button>{l('Approve purchase', 'اعتماد الشراء')}</button>
            </form>
          )}
          <div className={form}>
            {r.status === 'DRAFT' && (
              <button onClick={() => run({ op: 'REQUESTED', id: r.id })}>
                {l('Request approval', 'طلب الموافقة')}
              </button>
            )}
            {d.manager && r.status === 'APPROVED' && (
              <button onClick={() => run({ op: 'ORDERED', id: r.id })}>
                {l('Record order locally', 'تسجيل الطلب محلياً')}
              </button>
            )}
            {d.manager && ['DRAFT', 'REQUESTED', 'APPROVED', 'ORDERED', 'PARTIAL'].includes(r.status) && (
              <button
                onClick={() => {
                  const reason = window.prompt(l('Reason', 'السبب'));
                  if (reason) run({ op: r.status === 'PARTIAL' ? 'CLOSED' : 'CANCELLED', id: r.id, reason });
                }}
              >
                {l('Close / cancel', 'إغلاق أو إلغاء')}
              </button>
            )}
          </div>
        </article>
      ))}
    </>
  );
}
