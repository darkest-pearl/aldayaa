'use client';
import { useState } from 'react';
import { useLanguage } from './Language';
import { Feedback, useDesk } from './GuideLibrary';
import { displayMinor, currencies } from '../lib/money';
import s from './AgentCenter.module.css';
import p from './Completion.module.css';
const specs = {
  ACCOUNT: 'type name terms contract',
  AR_BILL: 'customer department',
  ORDER_COPY: 'customer orderId',
  AR_CASH: 'customer amount',
  AR_APPLY: 'invoice receipt amount',
  AR_CREDIT: 'invoice amount reason',
  AR_UNAPPLY: 'allocation reason',
  AR_REFUND: 'receipt amount reason',
  DISPUTE: 'invoice reason',
  RELEASE: 'invoice reason',
  BUDGET: 'periodId department version revenue expense capital capitalCode forecast explanation proposal',
};
const words = {
  ACCOUNT: 'Customer account|حساب عميل',
  AR_BILL: 'Customer invoice|فاتورة عميل',
  ORDER_COPY: 'Order reference|مرجع طلب',
  AR_CASH: 'Cash received|قبض نقدي',
  AR_APPLY: 'Allocate receipt|تخصيص المقبوضات',
  AR_CREDIT: 'Credit note|إشعار دائن',
  AR_UNAPPLY: 'Reverse allocation|عكس التخصيص',
  AR_REFUND: 'Return unused cash|رد الرصيد المتبقي',
  DISPUTE: 'Dispute|اعتراض',
  RELEASE: 'Resolve dispute|حل الاعتراض',
  BUDGET: 'Budget|ميزانية',
  type: 'Type|النوع',
  name: 'Customer name|اسم العميل',
  terms: 'Credit days|أيام الائتمان',
  contract: 'Contract code|رمز العقد',
  customer: 'Customer|العميل',
  department: 'Department or ALL|القسم أو ALL',
  orderId: 'Order ID|معرف الطلب',
  amount: 'Amount|المبلغ',
  invoice: 'Invoice|فاتورة',
  receipt: 'Receipt|سند قبض',
  reason: 'Reason|السبب',
  allocation: 'Allocation|تخصيص',
  periodId: 'Period|الفترة',
  version: 'Version|إصدار',
  revenue: 'Revenue target|الإيراد المستهدف',
  expense: 'Operating expense target|المصروف التشغيلي المستهدف',
  capital: 'Capital target|الإنفاق الرأسمالي المستهدف',
  capitalCode: 'Asset code if applicable|رمز الأصل عند اللزوم',
  forecast: 'Expense forecast|توقع المصروفات',
  explanation: 'Explanation|التفسير',
  proposal: 'Proposed action|الإجراء المقترح',
  reference: 'Unique reference|مرجع فريد',
  day: 'Date|التاريخ',
  label: 'Description|الوصف',
  unit: 'Unit price|سعر الوحدة',
  quantity: 'Quantity|الكمية',
  discount: 'Line discount|خصم البند',
  BUSINESS: 'Business|شركة',
  INDIVIDUAL: 'Individual|فرد',
  PRODUCT: 'Product|منتج',
  SERVICE: 'Service|خدمة',
  DRAFT: 'Draft|مسودة',
  REVIEW: 'Awaiting review|بانتظار المراجعة',
  APPROVED: 'Approved|معتمد',
  REJECTED: 'Rejected|مرفوض',
  POSTED: 'Posted|مرحل',
  actualRevenue: 'Posted revenue|الإيرادات المرحلة',
  actualExpense: 'Posted expenses|المصروفات المرحلة',
  actualCapital: 'Posted capital|الرأسمالي المرحل',
  profit: 'Profit|الربح',
  revenueVariance: 'Revenue variance|فرق الإيرادات',
  expenseVariance: 'Expense variance|فرق المصروفات',
  capitalVariance: 'Capital variance|الفرق الرأسمالي',
  arOpen: 'Receivables|الذمم المدينة',
  arControl: 'Ledger receivables|ذمم الدفتر',
  unapplied: 'Unallocated cash|نقد غير مخصص',
  liability: 'Ledger liability|التزام الدفتر',
  differences: 'Exceptions|استثناءات',
  committed: 'Current commitments|الالتزامات الحالية',
  unpriced: 'Missing cost|تكلفة مفقودة',
  openLines: 'Open items|بنود مفتوحة',
  unassigned: 'Unassigned lines|بنود بلا قسم',
  VERIFY: 'Verify test consent|تحقق من الموافقة الاختبارية',
  WITHDRAW: 'Withdraw consent|سحب الموافقة',
  QUEUE: 'Authorize simulation|اعتماد المحاكاة',
  SIMULATE: 'Simulate|محاكاة',
  ACK: 'Record test acknowledgment|تسجيل إقرار تجريبي',
  CANCEL: 'Cancel|إلغاء',
};
function printSheet(e) {
  const sheet = e.currentTarget.parentElement.cloneNode(true);
  sheet.classList.add(p.printable);
  sheet.dir = e.currentTarget.closest('[dir]').dir;
  sheet.querySelectorAll('button').forEach((button) => button.remove());
  document.body.append(sheet);
  try {
    window.print();
  } finally {
    sheet.remove();
  }
}
export default function CustomerBooks({ slug }) {
  const ar = useLanguage() === 'ar',
    t = (en, a) => (ar ? a : en),
    L = (k) => words[k]?.split('|')[+ar] || k;
  const [open, toggle] = useState(false),
    [kind, choose] = useState('ACCOUNT'),
    [lines, setLines] = useState(1),
    [q, set] = useState({ view: 'CUSTOMERS', page: 0 }),
    [error, tell] = useState(false);
  const url =
    '/api/restaurant-admin/finance?restaurantSlug=' + encodeURIComponent(slug) + '&' + new URLSearchParams(q);
  const desk = useDesk(url, open),
    d = desk.data;
  const send = (op, x) => desk.send({ action: 'CUSTOMER', op, ...x });
  const money = (v) =>
    v == null
      ? '—'
      : (String(v).startsWith('-') ? '−' : '') + displayMinor(String(v).replace(/^-/, ''), d.currency);
  const fields = (names, i) =>
    names.split(' ').map((k) => {
      const name = i == null ? k : i + '_' + k;
      const opts = k === 'type' ? (i == null ? ['INDIVIDUAL', 'BUSINESS'] : ['SERVICE', 'PRODUCT']) : null;
      const related = { invoice: 'AR_BILL', customer: 'ACCOUNT', receipt: 'AR_CASH', allocation: 'AR_APPLY' }[k];
      return (
        <label key={name}>
          {L(k)}
          {opts ? (
            <select name={name}>
              {opts.map((o) => (
                <option value={o} key={o}>
                  {L(o)}
                </option>
              ))}
            </select>
          ) : k === 'periodId' ? (
            <select required name={name}>
              {d.periods
                .filter((x) => x.state === 'OPEN' && !x.adjustment)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.fromDay} – {x.thruDay}
                  </option>
                ))}
            </select>
          ) : (
            <input
              required={k !== 'capitalCode'}
              name={name}
              list={related}
              type={k === 'day' ? 'date' : 'text'}
              defaultValue={{ day: d.today, quantity: 1, discount: 0, version: 1, customer: q.customer }[k]}
              pattern={
                ['reference', 'contract', 'capitalCode'].includes(k) ? '[A-Z0-9][A-Z0-9_\\-]{0,47}' : undefined
              }
            />
          )}
        </label>
      );
    });
  function create(e) {
    e.preventDefault();
    const { reference, day, ...input } = Object.fromEntries(new FormData(e.currentTarget));
    for (const k of ['terms', 'version']) if (k in input) input[k] = Number(input[k]);
    if (!input.capitalCode) delete input.capitalCode;
    if (kind === 'AR_BILL')
      input.lines = Array.from({ length: lines }, (_, i) => {
        const row = {};
        for (const k of Object.keys(input))
          if (k.startsWith(i + '_')) {
            row[k.slice(String(i).length + 1)] = input[k];
            delete input[k];
          }
        return { ...row, quantity: Number(row.quantity) };
      });
    send('CREATE', { kind, day, input, reference, currency: d.currency });
  }
  async function download() {
    try {
      tell(false);
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CUSTOMER', op: 'EXPORT', query: q }),
      });
      if (!r.ok) throw Error();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify((await r.json()).data)], { type: 'application/json' }));
      a.download = 'statement-' + d.cut + '-' + q.page + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      tell(true);
    }
  }
  function figures(x) {
    return (
      <div className={s.fields}>
        {Object.entries(x || {})
          .filter(([k]) => k !== 'id')
          .map(([k, v]) => (
            <div key={k}>
              <small>{L(k)}</small>
              <br />
              <strong>{typeof v === 'string' && k !== 'department' ? money(v) : (v ?? '—')}</strong>
            </div>
          ))}
      </div>
    );
  }
  return (
    <section className={s.center} dir={ar ? 'rtl' : 'ltr'} data-customer-books="">
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        {t('Customers and budgets', 'العملاء والميزانيات')}
      </button>
      {open && (
        <>
          <Feedback t={t} status={desk} />
          {error && <p role="alert">{t('Export unavailable', 'التصدير غير متاح')}</p>}
          {d && (
            <>
              <form
                className={s.fields}
                onSubmit={(e) => {
                  e.preventDefault();
                  set({
                    view: 'CUSTOMERS',
                    page: 0,
                    ...Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v)),
                  });
                }}
              >
                <label>
                  {t('Currency', 'العملة')}
                  <select name="currency" defaultValue={d.currency}>
                    {currencies.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {L('day')}
                  <input type="date" name="day" defaultValue={q.day} />
                </label>
                <label>
                  {L('periodId')}
                  <select name="periodId" defaultValue={q.periodId}>
                    <option value="">—</option>
                    {d.periods.map((x) => (
                      <option value={x.id} key={x.id}>
                        {x.fromDay} – {x.thruDay}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {L('customer')}
                  <input name="customer" list="ACCOUNT" defaultValue={q.customer} />
                </label>
                <button>{t('Filter', 'تصفية')}</button>
              </form>
              <h2>
                {t('Ledger controls', 'ضوابط الدفتر')} · {d.currency} · {d.cut}
              </h2>
              {figures(d.summary.integrity)}
              {figures(d.summary.commitments)}
              <p>
                {t(
                  'Budget figures cover the selected period. Commitments are current.',
                  'الميزانية للفترة المختارة والالتزامات حالية.'
                )}
              </p>
              {d.summary.budgets?.map((x) => (
                <article key={x.id} className={s.surface}>
                  {figures(x)}
                </article>
              ))}
              {['ACCOUNT', 'AR_BILL', 'AR_CASH', 'AR_APPLY'].map((k) => (
                <datalist id={k} key={k}>
                  {d.records
                    .filter((x) => x.state === 'APPROVED' && x.kind === k)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.number} · {x.reference}
                      </option>
                    ))}
                </datalist>
              ))}
              {d.prepare && (
                <details>
                  <summary>{t('Prepare a document', 'إعداد مستند')}</summary>
                  <label>
                    {L('type')}
                    <select value={kind} onChange={(e) => choose(e.target.value)}>
                      {Object.keys(specs).map((k) => (
                        <option key={k} value={k}>
                          {L(k)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <form key={kind} onSubmit={create}>
                    <div className={s.fields}>{fields('reference day ' + specs[kind])}</div>
                    {kind === 'AR_BILL' && (
                      <>
                        {Array.from({ length: lines }, (_, i) => (
                          <fieldset key={i} className={s.fields}>
                            <legend>#{i + 1}</legend>
                            {fields('type label quantity unit discount', i)}
                          </fieldset>
                        ))}
                        <button type="button" disabled={lines >= 30} onClick={() => setLines(lines + 1)}>
                          +
                        </button>
                        <button type="button" disabled={lines <= 1} onClick={() => setLines(lines - 1)}>
                          −
                        </button>
                      </>
                    )}
                    <button disabled={desk.busy} className={s.primary}>
                      {t('Save draft', 'حفظ مسودة')}
                    </button>
                  </form>
                </details>
              )}

              <div className={p.sheet}>
                <h2>
                  {t('Customer statement', 'كشف حساب العميل')} · {q.customer || t('All accounts', 'كل الحسابات')} ·{' '}
                  {d.currency} · {d.cut}
                </h2>
                {d.limited && (
                  <p>{t('First 500 balances only. Filter by customer.', 'أول ٥٠٠ رصيد فقط. اختر العميل.')}</p>
                )}
                {!d.balances.length && <p>{t('No issued documents.', 'لا توجد مستندات صادرة.')}</p>}
                {d.balances.map((x) => (
                  <article key={x.id} className={s.surface}>
                    <b>
                      {L(x.kind)} · {d.records.find((r) => r.id === x.id)?.number || x.id}
                    </b>
                    <div>
                      {x.day} · {x.customer}
                    </div>
                    {money(x.amount)} ·{' '}
                    {x.posted
                      ? t('Outstanding', 'المتبقي') + ' ' + money(x.outstanding)
                      : t('Awaiting posting', 'بانتظار الترحيل')}{' '}
                    {x.due && (
                      <>
                        {' '}
                        · {t('Due', 'الاستحقاق')} {x.due} · {t('Days overdue', 'أيام التأخير')} {x.overdue}
                      </>
                    )}{' '}
                    {x.disputed && L('DISPUTE')}
                  </article>
                ))}
                <button onClick={printSheet}>{t('Print statement', 'طباعة الكشف')}</button>
              </div>
              <button onClick={download}>{t('Export this page', 'تصدير الصفحة')}</button>
              <h2>{t('Document review', 'مراجعة المستندات')}</h2>
              {d.records.map((r) => {
                const { id, posting: j, state, data: x } = r,
                  issued = state === 'APPROVED',
                  n = d.notices?.[id];
                const notify = (event) => (
                  <button
                    key={event}
                    onClick={() =>
                      send('NOTICE', {
                        event,
                        id,
                        version: (['VERIFY', 'WITHDRAW'].includes(event) ? n?.grant?.version : n?.version) || 0,
                        locale: ar ? 'ar' : 'en',
                      })
                    }
                  >
                    {L(event)}
                  </button>
                );
                return (
                  <details key={id} className={s.surface}>
                    <summary>
                      {L(r.kind)} · {r.number || r.reference} · {L(state)} {j && L(j.state)}
                    </summary>
                    <div className={p.sheet}>
                      <h2>
                        {L(r.kind)} {r.number} · {r.currency}
                      </h2>
                      <p>
                        {r.reference} · {r.day} · {L(state)}
                      </p>
                      <small dir="ltr">{id}</small>
                      {Object.entries(x.input)
                        .filter(([k]) => k !== 'lines')
                        .map(([k, v]) => (
                          <div key={k}>
                            {L(k)} · {v}
                          </div>
                        ))}
                      {x.lines?.map((l, i) => (
                        <div key={i}>
                          {L(l.type)} · {l.label} · {l.quantity} × {l.unit} − {l.discount} · {t('Tax', 'الضريبة')}{' '}
                          {money(x.tax.lines[i].tax)}
                        </div>
                      ))}
                      {x.tax && (
                        <p>
                          {t('Tax', 'الضريبة')} {money(x.tax.tax)} · {x.tax.policyId}
                        </p>
                      )}
                      {x.amount && (
                        <strong>
                          {L('amount')} {money(x.amount)}
                        </strong>
                      )}
                      {x.due && (
                        <p>
                          {t('Due', 'الاستحقاق')} {x.due}
                        </p>
                      )}
                      {issued && <button onClick={printSheet}>{t('Print document', 'طباعة المستند')}</button>}
                    </div>
                    {state === 'DRAFT' && d.prepare && d.actor === r.actorId && (
                      <button onClick={() => send('SUBMIT', { id })}>
                        {t('Submit for review', 'طلب المراجعة')}
                      </button>
                    )}
                    {state === 'REVIEW' && d.approve && r.actorId !== d.actor && (
                      <>
                        <button onClick={() => send('APPROVE', { id })}>
                          {t('Approve and issue', 'اعتماد وإصدار')}
                        </button>
                        <button onClick={() => send('REJECT', { id })}>{t('Reject', 'رفض')}</button>
                      </>
                    )}
                    {issued && r.kind.startsWith('AR_') && !j && d.prepare && (
                      <button onClick={() => send('JOURNAL', { id, periodId: d.period })}>
                        {t('Draft journal in selected period', 'إعداد القيد في الفترة المختارة')}
                      </button>
                    )}
                    {j && (
                      <p>
                        {t('Continue in journal review', 'المتابعة في مراجعة القيود')} · {j.id}
                      </p>
                    )}
                    {issued && d.notices && ['ACCOUNT', 'AR_BILL'].includes(r.kind) && (
                      <fieldset>
                        <legend>
                          {t('Test notifications only', 'إشعارات اختبارية فقط')} · {n?.state}
                        </legend>
                        <p>
                          {r.kind === 'ACCOUNT'
                            ? t('Your account statement is ready for review.', 'كشف حسابك جاهز للمراجعة.')
                            : t('Your invoice is ready for review.', 'فاتورتك جاهزة للمراجعة.')}
                        </p>
                        {d.approve &&
                          r.kind === 'ACCOUNT' &&
                          notify(n?.grant?.state === 'VERIFIED' ? 'WITHDRAW' : 'VERIFY')}
                        {d.prepare && n?.eligible && !n.state && notify('DRAFT')}
                        {d.approve &&
                          (
                            {
                              DRAFT: n.eligible ? ['QUEUE', 'CANCEL'] : ['CANCEL'],
                              QUEUED: n.eligible ? ['SIMULATE', 'CANCEL'] : ['CANCEL'],
                              SIMULATED: ['ACK'],
                              UNCERTAIN: ['REVIEW'],
                            }[n?.state] || []
                          ).map(notify)}
                      </fieldset>
                    )}
                  </details>
                );
              })}
              <button disabled={!q.page} onClick={() => set({ ...q, page: q.page - 1 })}>
                {t('Previous', 'السابق')}
              </button>
              <button disabled={!d.more} onClick={() => set({ ...q, page: q.page + 1 })}>
                {t('Next', 'التالي')}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
