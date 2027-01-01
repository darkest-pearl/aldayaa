'use client';
import { useState, useEffect } from 'react';
import { useLanguage } from '../../../../../components/Language';
import { chart, columns, csvCells } from '../../../../../lib/book-core';
import { displayMinor, currencies } from '../../../../../lib/money';
import s from './books.module.css';

const arabic = {
  trends: 'الاتجاهات اليومية',
  channels: 'قنوات البيع',
  menu: 'مساهمة الأصناف',
  procurement: 'اتجاهات التوريد',
  reservations: 'استخدام الحجوزات',
  kitchen: 'أداء المطبخ',
  departments: 'تكلفة الأقسام',
  categories: 'الفئات',
  documents: 'المستندات',
  trial: 'ميزان المراجعة',
  balances: 'الأرصدة',
  current: 'الحالي',
  prior: 'السابق',
  ledger: 'الأستاذ',
  checks: 'الفحوصات',
  aging: 'أعمار الذمم',
  DESK: 'دفتر اليومية',
  REPORT: 'القوائم والربحية',
  TAX: 'الضرائب',
  HISTORY: 'مراجعة السجلات السابقة',
  BANK: 'المطابقة البنكية',
  BOOT: 'اعتماد دليل مبدئي',
  BOOK: 'سياسة المحاسبة',
  RULE: 'سياسة',
  ACCOUNT: 'إضافة حساب',
  ARCHIVE: 'أرشفة',
  PERIOD: 'إنشاء فترة',
  REVIEW: 'مراجعة',
  CLOSE: 'إقفال',
  RETURN: 'إعادة للإعداد',
  DRAFT: 'مسودة',
  SUBMIT: 'إرسال للمراجعة',
  POST: 'ترحيل',
  REJECT: 'رفض',
  IMPORT: 'استيراد',
  MATCH: 'اقتراح مطابقة',
  VERIFY: 'تحقق',
  RESOLVE: 'تسوية استثناء',
  EXPORT: 'تصدير',
  PENDING: 'معلّق',
  APPROVED: 'معتمد',
  POSTED: 'مرحّل',
  REJECTED: 'مرفوض',
  OPEN: 'مفتوحة',
  CLOSED: 'مغلقة',
  SOURCE: 'من عملية',
  MANUAL: 'قيد يدوي',
  OPENING: 'قيد افتتاحي',
  EXPENSE: 'مصروف',
  SUPPLIER_CREDIT: 'إشعار دائن من المورد',
  EXPENSE_PAID: 'سداد مصروف',
  TERMINAL: 'تسوية جهاز',
  CUSTOMER_RETURN: 'سداد للعميل',
  REVERSE: 'عكس القيد',
  SALE: 'بيع',
  COLLECT: 'تحصيل',
  FLOAT: 'عهدة',
  CLOSE_DRAWER: 'إغلاق الصندوق',
  IN: 'إيداع',
  OUT: 'سحب',
  REVERSAL: 'عكس التحصيل',
  ACKNOWLEDGE: 'إقرار تصحيح',
  STOCK: 'مخزون',
  INVOICE: 'فاتورة',
  VENDOR_PAYMENT: 'دفع للمورد',
  VOID_PAYMENT: 'إلغاء دفعة',
  VOID_INVOICE: 'إلغاء فاتورة',
  PAY: 'راتب',
  PAY_SETTLED: 'سداد راتب',
  OFF: 'تسوية بعد الخدمة',
  OFF_SETTLED: 'سداد تسوية',
  ASSET: 'أصول',
  LIABILITY: 'التزامات',
  EQUITY: 'حقوق الملكية',
  REVENUE: 'إيراد',
  COST: 'تكاليف',
  STANDARD: 'عادية',
  ZERO: 'صفرية',
  EXEMPT: 'معفاة',
  INCLUSIVE: 'شاملة',
  EXCLUSIVE: 'مضافة',
  HALF_UP: 'تقريب النصف لأعلى',
  DOWN: 'تقريب لأسفل',
  CREDIT: 'إشعار دائن',
  SUPPLIER: 'مورد',
  UNCLASSIFIED: 'غير مصنف',
  CURRENT: 'حالي',
  evidence: 'مرجع الإثبات',
  effective: 'سارية من',
  prefix: 'بادئة الترقيم',
  registration: 'رقم التسجيل',
  jurisdiction: 'النطاق الضريبي',
  category: 'الفئة',
  bps: 'نقاط الأساس',
  rounding: 'التقريب',
  treatment: 'المعالجة',
  currency: 'العملة',
  from: 'من',
  to: 'إلى',
  fromDay: 'من',
  thruDay: 'حتى',
  name: 'الاسم',
  code: 'الرمز',
  day: 'التاريخ',
  description: 'الوصف',
  reference: 'مرجع الإثبات',
  amount: 'المبلغ',
  net: 'الصافي',
  fee: 'الرسوم',
  linkId: 'معرّف القيد الأصلي',
  opening: 'قيمة المخزون الافتتاحية',
  unit: 'تكلفة الوحدة',
  exception: 'سبب الفرق',
  journalId: 'معرّف القيد',
  debit: 'مدين',
  credit: 'دائن',
  kind: 'النوع',
  source: 'المصدر',
  id: 'المعرّف',
  number: 'الرقم',
  comparison: 'حركة سابقة',
  balance: 'الرصيد',
  base: 'الأساس',
  output: 'ضريبة المبيعات',
  credits: 'إشعارات ضريبية دائنة',
  supplier: 'ضريبة المورد',
  recoverable: 'المعتمد للاسترداد',
  returned: 'أساس المرتجعات',
  records: 'سجلات',
  revenue: 'صافي الإيراد',
  ingredients: 'المكونات',
  waste: 'الهدر',
  gross: 'مجمل الربح',
  labor: 'تكلفة العمل',
  rent: 'الإيجار',
  expenses: 'المصروفات',
  profit: 'ربح التشغيل',
  marginBps: 'هامش الربح',
  laborBps: 'نسبة العمل',
  cashFlow: 'صافي حركة النقد والبنك',
  earnings: 'الأرباح المتراكمة',
  orders: 'الطلبات',
  month: 'الشهر',
  department: 'القسم',
  scheduled: 'الساعات المجدولة',
  approved: 'الساعات المعتمدة',
  overtime: 'تكلفة الإضافي',
  bucket: 'العمر بالأيام',
  channel: 'القناة',
  units: 'الوحدات',
  sales: 'المبيعات',
  contribution: 'المساهمة المقدرة',
  seconds: 'متوسط الثواني',
  bookings: 'الحجوزات',
  status: 'الحالة',
  guests: 'الضيوف',
  guestMinutes: 'دقائق الضيوف',
  purchases: 'المشتريات',
  unposted: 'غير مرحل',
  drafts: 'مسودات',
  policies: 'سياسات',
  adjustments: 'تسويات',
  bank: 'البنك',
  unmatched: 'غير مطابق',
  late: 'تصحيح متأخر',
  drawers: 'الصناديق',
  terminal: 'الجهاز',
  unbalanced: 'غير متوازن',
  unknownOrderAmount: 'مبالغ غير مؤكدة',
  noTaxPolicy: 'دون سياسة ضريبية',
  legacySales: 'مبيعات سابقة',
  legacyCollections: 'تحصيل سابق',
  missingQuantity: 'نقص أدلة الكمية',
  unvaluedStock: 'مخزون غير مقيم',
  legacyInvoices: 'فواتير تحتاج مراجعة',
  legacyPayments: 'مدفوعات سابقة',
  legacyPay: 'رواتب سابقة',
  state: 'الحالة',
  lines: 'بنود',
  data: 'تفاصيل',
  tax: 'الضريبة',
  total: 'الإجمالي',
  original: 'الأصل',
  policyId: 'نسخة السياسة',
};
const english = {
  DESK: 'Journal desk',
  REPORT: 'Statements & profit',
  TAX: 'Tax reports',
  BANK: 'Bank matching',
  HISTORY: 'Historical review',
  BOOT: 'Propose setup',
  linkId: 'Original journal ID',
  opening: 'Opening stock value',
  reference: 'Evidence reference',
  unit: 'Unit cost',
  bps: 'Basis points',
  prefix: 'Document prefix',
  exception: 'Explain variance',
  output: 'Sales tax',
  credits: 'Credit tax',
  recoverable: 'Approved recoverable',
  cashFlow: 'Net cash and bank movement',
  earnings: 'Retained result',
  marginBps: 'Operating margin',
  laborBps: 'Labor share',
  seconds: 'Mean seconds',
  bucket: 'Days overdue',
  journalId: 'Journal ID',
  comparison: 'Prior movement',
};
const moneyKeys =
  'debit credit balance comparison amount base output credits supplier recoverable returned revenue ingredients waste gross labor rent expenses profit cashFlow earnings ASSET LIABILITY EQUITY REVENUE COST EXPENSE overtime sales contribution purchases'.split(
    ' '
  );
const money = (v, c) =>
  v == null ? '—' : (String(v).startsWith('-') ? '−' : '') + displayMinor(String(v).replace(/^-/, ''), c);
const rowsOf = (r) =>
  Object.entries(r || {}).flatMap(([key, val]) =>
    Array.isArray(val) ? [[key, val]] : typeof val === 'object' && val ? [[key, [val]]] : []
  );
const today = new Date().toISOString().slice(0, 10);
const shift = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
export default function Board({ slug, sections }) {
  const ar = useLanguage() === 'ar',
    t = (en, arab) => (ar ? arab : en);
  const label = (k) =>
    (ar ? arabic[k] : english[k]) ||
    english[k] ||
    String(k)
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replaceAll('_', ' ')
      .replace(/^./, (x) => x.toUpperCase());
  const prep = sections.includes('FINANCE_PREPARE'),
    approve = sections.includes('FINANCE_APPROVE'),
    tax = sections.includes('TAX_ADMIN');
  const tabs = [
    ...(prep || approve ? ['DESK', 'BANK', 'HISTORY'] : []),
    ...(sections.includes('FINANCE_REPORT') ? ['REPORT'] : []),
    ...(tax ? ['TAX'] : []),
  ];
  const [view, tab] = useState(tabs[0]),
    [page, go] = useState(0),
    [all, toggle] = useState(false),
    [range, setRange] = useState({ from: today, to: today, currency: 'AED' }),
    [rev, reload] = useState(0),
    [response, set] = useState(null),
    [busy, wait] = useState(false),
    [message, say] = useState('');
  const reporting = ['REPORT', 'TAX'].includes(view),
    url = '/api/restaurant-admin/finance?restaurantSlug=' + encodeURIComponent(slug),
    query = url + '&' + new URLSearchParams({ view, page, ...(all && { all: 1 }), ...(reporting && range) }),
    key = query + rev;
  const d = response?.key === key ? response.data : null;
  useEffect(() => {
    let alive = true;
    fetch(query, { cache: 'no-store' })
      .then((r) => r.json())
      .then((r) => {
        if (alive) {
          set({ key, data: r.data });
          if (!r.success) say('error');
          else if (rev === 0 && r.data.today !== today)
            setRange((prev) =>
              prev.from === today && prev.to === today ? { ...prev, from: r.data.today, to: r.data.today } : prev
            );
        }
      })
      .catch(() => {
        if (alive) say('error');
      });
    return () => {
      alive = false;
    };
  }, [query, key, rev]);
  const codeName = (code, fallback) => (ar ? chart.find((x) => x[0] === code)?.[3] || fallback : fallback);
  const format = (k, v, row = {}) =>
    v == null
      ? '—'
      : typeof v === 'object'
        ? JSON.stringify(v)
        : k === 'name'
          ? codeName(row.code, v)
          : k.endsWith('Bps')
            ? money(v, 'AED') + '%'
            : moneyKeys.includes(k)
              ? money(v, row.currency || range.currency)
              : arabic[v]
                ? label(v)
                : String(v);
  async function send(action, body) {
    if (busy) return;
    wait(true);
    say('');
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...body }),
      }).then((x) => x.json());
      if (!r.success) {
        say(r.error || 'error');
        return;
      }
      if (action === 'EXPORT') {
        const rows = [
          [
            label(view),
            range.from,
            range.to,
            range.currency,
            page + 1,
            t('Unaudited • current page • raw minor units', 'غير مدقق • الصفحة الحالية • وحدات نقدية صغرى'),
          ],
        ];
        for (const [section, list] of rowsOf(r.data.report)) {
          if (!list.length) continue;
          rows.push(
            [label(section)],
            Object.keys(list[0]).map(label),
            ...list.map((x) =>
              Object.entries(x).map(([k, v]) =>
                typeof v === 'object' ? JSON.stringify(v) : k === 'name' ? codeName(x.code, v) : v
              )
            )
          );
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + csvCells(rows)], { type: 'text/csv;charset=utf-8' }));
        a.download = 'books-' + range.to + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } else reload((x) => x + 1);
      say('ok');
    } catch {
      say('error');
    } finally {
      wait(false);
    }
  }
  const field = (k, type = 'text', value = '', optional = false, title = label(k)) => (
    <label>
      {title}
      <input name={k} type={type} maxLength={120} defaultValue={value} required={!optional} />
    </label>
  );
  const select = (k, list, title = label(k)) => (
    <label>
      {title}
      <select name={k} required>
        {list.map((x) =>
          Array.isArray(x) ? (
            <option key={x[0]} value={x[0]}>
              {x[1]}
            </option>
          ) : (
            <option key={x} value={x}>
              {label(x)}
            </option>
          )
        )}
      </select>
    </label>
  );
  const check = (k, title) => (
    <label>
      <input type="checkbox" name={k} />
      {title}
    </label>
  );
  const button = (title, fn) => (
    <button type="button" disabled={busy} onClick={fn}>
      {title}
    </button>
  );
  const form = (action, children, extra = {}, title = label(action), convert = (x) => x) => (
    <form
      key={action}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        send(action, { ...convert(Object.fromEntries([...data].filter(([, v]) => v)), data), ...extra });
      }}
    >
      {children}
      <button disabled={busy}>{title}</button>
    </form>
  );
  const table = (rows) =>
    !rows?.length ? (
      <p>{t('No entries', 'لا توجد قيود')}</p>
    ) : (
      <div className={s.scroll}>
        <table>
          <thead>
            <tr>
              {Object.keys(rows[0]).map((k) => (
                <th key={k}>{label(k)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {Object.entries(row).map(([k, v]) => (
                  <td key={k}>
                    <bdi>{format(k, v, row)}</bdi>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  const panel = (title, content, open = false) => (
    <details open={open}>
      <summary>{title}</summary>
      {content}
    </details>
  );
  const show = (x) => <pre dir="ltr">{JSON.stringify(x, null, 2)}</pre>;
  const counts = (x) => (
    <div className={s.counts}>
      {Object.entries(x).map(([k, v]) => (
        <span key={k} data-alert={!!v}>
          {label(k)} <b>{v}</b>
        </span>
      ))}
    </div>
  );
  const decisions = (action, id) => (
    <>
      {button(t('Approve', 'اعتماد'), () => send(action, { id, approve: true }))}
      {button(label('REJECT'), () => send(action, { id, approve: false }))}
    </>
  );
  const reportRange = (from, to, currency = range.currency) => {
    setRange({ from, to, currency });
    go(0);
  };
  const rounding = select('rounding', ['HALF_UP', 'DOWN']);
  const evidence = field('evidence');
  const periods =
    d?.periods
      ?.filter((p) => p.state === 'OPEN')
      .map((p) => [p.id, p.fromDay + ' — ' + p.thruDay + (p.adjustment ? t(' · Adjustment', ' · تسوية') : '')]) ||
    [];
  function draft(kind, event) {
    const manual = ['OPENING', 'MANUAL'].includes(kind),
      link = ['TERMINAL', 'REVERSE', 'CUSTOMER_RETURN', 'EXPENSE_PAID', 'SUPPLIER_CREDIT'].includes(kind);
    const inputs = (
      <>
        {select('periodId', periods, t('Period', 'الفترة'))}
        {field('day', 'date', event?.day || d.today)}
        {!event?.currency && select('currency', currencies)}
        {field('reference')}
        {field('description')}
        {link && field('linkId')}
        {kind === 'EXPENSE' &&
          select(
            'code',
            d.accounts
              .filter(
                (x) =>
                  x.active &&
                  x.category === 'EXPENSE' &&
                  !['600', '601', '602', '603', '620', '621', '622'].includes(x.code)
              )
              .map((x) => [x.code, x.code + ' ' + codeName(x.code, x.name)])
          )}
        {['EXPENSE','MANUAL'].includes(kind)&&field('department','text','',true,label('departments'))}
        {(kind === 'EXPENSE' || (link && kind !== 'REVERSE')) && field('amount')}
        {kind === 'SUPPLIER_CREDIT'&&<>
          <label>{t('Credited supplier tax','ضريبة المورد المستردة')}<input name="fee" defaultValue="0" required /></label>
          {field('exception')}
        </>}
        {kind === 'TERMINAL' && (
          <>
            {field('fee')}
            {field('net')}
            {field('exception', 'text', '', true)}
          </>
        )}
        {event?.kind === 'STOCK' && (
          <>
            {field('opening', 'text', '', true)}
            {field('unit', 'text', '', true)}
          </>
        )}
        {event?.kind === 'INVOICE' && (
          <>
            {field('exception', 'text', '', true)}
            {tax && check('recover', t('Recovery evidence verified', 'تم التحقق من إثبات الاسترداد'))}
          </>
        )}
        {manual && (
          <label>
            {t('One line per row • code, D or C, amount', 'سطر لكل بند • الرمز، مدين D أو دائن C، المبلغ')}
            <textarea dir="ltr" name="entries" required placeholder={'100,D,10.00\n300,C,10.00'} />
          </label>
        )}
      </>
    );
    return form(
      'DRAFT',
      inputs,
      { kind, ...(event && { eventId: event.id }) },
      t('Save draft', 'حفظ المسودة'),
      ({ entries, recover, ...values }) => ({
        ...values,
        ...(recover && { recover: true }),
        ...(manual && {
          lines: entries
            .trim()
            .split('\n')
            .map((l) => {
              const [code, side, amount] = l.split(',').map((x) => x.trim());
              return { code, side, amount };
            }),
        }),
      })
    );
  }
  function desk() {
    return (
      <>
        {!d.active && prep && (
          <section>
            <h2>{t('Start with a configurable chart', 'ابدأ بدليل قابل للتخصيص')}</h2>
            <p>
              {t(
                'Record revenue on completion. Value stock at moving weighted average. Obtain professional approval before use.',
                'إثبات الإيراد عند الإكمال وتقييم المخزون بالمتوسط المرجح المتحرك. احصل على الموافقة المهنية قبل الاستخدام.'
              )}
            </p>
            {form(
              'BOOT',
              <>
                {tax&&check('requireTax',t('Block orders without approved tax coverage','منع الطلبات دون سياسة ضريبة معتمدة'))}
                {rounding}
                {evidence}
              </>,
              { recognition: 'COMPLETION', valuation: 'WEIGHTED_AVERAGE' },label('BOOT'),v=>({...v,requireTax:!!v.requireTax})
            )}
          </section>
        )}
        {panel(
          t('Policies and exceptions', 'السياسات والاستثناءات'),
          <>
            {tax &&
              prep &&
              d.active &&
              form(
                'TAX',
                <>
                  {field('effective', 'date', d.today)}
                  {field('jurisdiction')}
                  {field('registration')}
                  {field('prefix')}
                  {select('category', ['STANDARD', 'ZERO', 'EXEMPT'])}
                  {field('bps', 'number', 0)}
                  <label>{t('Optional item overrides. One row per item, comma separated.','تخصيص اختياري. سطر لكل صنف بفواصل.')}
                    <textarea dir="ltr" name="items" placeholder="ID,STANDARD|ZERO|EXEMPT,bps,INCLUSIVE|EXCLUSIVE" />
                  </label>
                  <details><summary>{t('Menu identifiers','معرفات القائمة')}</summary>{table(d.menuIds)}</details>
                  {rounding}
                  {select('treatment', ['INCLUSIVE', 'EXCLUSIVE'])}
                  {evidence}
                </>,
                {},
                t('Propose tax policy', 'اقتراح سياسة ضريبية'),
                (v) => ({ ...v, bps: Number(v.bps),items:v.items?.trim().split(/\r?\n/).map(line=>{
                  const [itemId,category,rate,treatment,...extra]=line.split(',').map(x=>x.trim())
                  return {itemId,category,bps:rate&&!extra.length?Number(rate):null,treatment}
                }) })
              )}
            {d.rules.map((r) => (
              <article key={r.id}>
                <b>
                  {label(r.kind)} · {r.effective} · {label(r.state)}
                </b>
                <p>
                  {r.evidence} · {r.actorId} → {r.reviewerId}
                </p>
                {show(r.data)}
                {approve && !r.mine && r.state === 'PENDING' && decisions('RULE', r.id)}
              </article>
            ))}
          </>,
          !d.active
        )}
        {d.active && (
          <>
            {panel(
              t('Accounting periods', 'الفترات المحاسبية'),
              <>
                {prep &&
                  form(
                    'PERIOD',
                    <>
                      {field('fromDay', 'date', d.today)}
                      {field('thruDay', 'date', d.today)}
                      {check('adjustment', t('Adjust a closed period', 'تسوية فترة مغلقة'))}
                      {evidence}
                    </>,
                    {},
                    label('PERIOD'),
                    (v) => ({ ...v, adjustment: !!v.adjustment })
                  )}
                {d.periods.map((p) => (
                  <article key={p.id}>
                    <b>
                      {p.fromDay} — {p.thruDay} · {label(p.state)} {p.adjustment && t('Adjustment', 'تسوية')}
                    </b>
                    <p>
                      {p.evidence} · {p.zone}
                    </p>
                    {p.checks && counts(p.checks)}
                    {prep && p.mine && p.state === 'OPEN' && form('REVIEW', evidence, { id: p.id })}
                    {approve &&
                      !p.mine &&
                      p.state === 'REVIEW' &&
                      ['CLOSE', 'RETURN'].map((k) => form(k, evidence, { id: p.id }))}
                  </article>
                ))}
              </>,
              true
            )}
            {panel(
              t('Chart of accounts', 'دليل الحسابات'),
              <>
                {prep &&
                  form(
                    'ACCOUNT',
                    <>
                      {field('code')}
                      {field('name')}
                      {select('category', ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COST', 'EXPENSE'])}
                      {field('parentId', 'text', '', true, t('Parent ID', 'معرّف الأصل'))}
                    </>
                  )}
                {d.accounts.map((x) => (
                  <article key={x.id}>
                    {x.code} · {codeName(x.code, x.name)} · {label(x.category)}{' '}
                    <small>
                      {x.id} {x.parentId && '← ' + x.parentId}
                    </small>{' '}
                    {!x.active
                      ? t('Archived', 'مؤرشف')
                      : approve && !chart.some(([k]) => k === x.code) && form('ARCHIVE', evidence, { id: x.id })}
                  </article>
                ))}
              </>
            )}
            {prep &&
              periods.length > 0 &&
              panel(
                t('Expenses, settlements and manual journals', 'المصروفات والتسويات والقيود اليدوية'),
                <>
                  <p>
                    {t(
                      'Enter evidence from your records. Terminal settlements are manual observations. No funds move here.',
                      'أدخل الإثبات من سجلاتك. تسوية الجهاز ملاحظة يدوية. لا يتم تحويل أموال هنا.'
                    )}
                  </p>
                  {['EXPENSE', 'EXPENSE_PAID', 'SUPPLIER_CREDIT', 'TERMINAL', 'CUSTOMER_RETURN', 'OPENING', 'MANUAL', 'REVERSE'].map(
                    (k) => (
                      <div key={k}>{panel(label(k), draft(k))}</div>
                    )
                  )}
                </>
              )}
            <section>
              <h2>{t('Waiting for posting', 'بانتظار الترحيل')}</h2>
              {d.events.map((e) => (
                <div key={e.id}>
                  {panel(
                    '#' + e.seq + ' · ' + label(e.kind) + ' · ' + e.day + ' · ' + (e.currency || '—'),
                    <>
                      <p>{e.recordId}</p>
                      {show(e.data)}
                      {prep && periods.length > 0 && draft('SOURCE', e)}
                      {prep &&
                        panel(
                          t(
                            'Resolve against reviewed opening or manual entry',
                            'التسوية بقيد يدوي أو افتتاحي معتمد'
                          ),
                          form(
                            'RESOLVE',
                            <>
                              {field('journalId')}
                              {evidence}
                            </>,
                            { eventId: e.id }
                          )
                        )}
                    </>
                  )}
                </div>
              ))}
            </section>
            <section>
              <h2>{all ? t('Journal archive', 'أرشيف القيود') : t('Review queue', 'قائمة المراجعة')}</h2>
              {button(all ? t('Review queue', 'قائمة المراجعة') : t('Journal archive', 'أرشيف القيود'), () => {
                toggle(!all);
                go(0);
              })}
              {d.journals.map((j) => (
                <article key={j.id}>
                  <b>
                    {label(j.kind)} · {j.day} · {j.currency} · {label(j.state)}
                  </b>
                  <p>
                    {j.id} · {j.reference} · {j.description}
                  </p>
                  {table(j.snapshot.lines.map((x) => ({ ...x, currency: j.currency })))}
                  {panel(
                    t('Source evidence', 'أدلة المصدر'),
                    show({
                      source: j.sourceKey,
                      maker: j.actorId,
                      reviewer: j.reviewerId,
                      approved: j.postedAt,
                      ...j.snapshot,
                    })
                  )}
                  {prep &&
                    j.mine &&
                    j.state === 'DRAFT' &&
                    button(label('SUBMIT'), () => send('SUBMIT', { id: j.id }))}
                  {approve && !j.mine && !all && (
                    <>
                      {j.state === 'REVIEW' && button(label('POST'), () => send('POST', { id: j.id }))}
                      {form('REJECT', evidence, { id: j.id })}
                    </>
                  )}
                </article>
              ))}
            </section>
          </>
        )}
      </>
    );
  }
  function bank() {
    return (
      <section>
        <h2>{label(view)}</h2>
        {prep &&
          form(
            'IMPORT',
            <>
              <label>
                CSV ·{' '}
                {t(
                  'Paste up to 100 rows plus header. Number columns from 1.',
                  'الصق حتى مئة صف مع العناوين. يبدأ ترقيم الأعمدة من ١.'
                )}
                <textarea name="csv" maxLength={65536} required dir="ltr" />
              </label>
              {columns.map((k) => (
                <div key={k}>{field(k, 'number')}</div>
              ))}
            </>,
            {},
            label('IMPORT'),
            (v) => ({ csv: v.csv, mapping: columns.map((k) => Number(v[k]) - 1) })
          )}
        {panel(t('Unmatched bank journals', 'القيود البنكية غير المطابقة'), table(d.candidates), true)}
        {d.rows.map((x) => (
          <article key={x.id}>
            <b>
              {x.day} · {x.reference} · {x.currency} {money(x.amount, x.currency)}
            </b>
            <p>{x.description}</p>
            {x.match ? (
              <>
                <p>
                  {label(x.match.state)} · {x.match.journalId} · {x.match.evidence}
                </p>
                {approve && x.canApprove && decisions('VERIFY', x.match.id)}
              </>
            ) : (
              prep &&
              form(
                'MATCH',
                <>
                  {field('journalId', 'text', x.suggest)}
                  {evidence}
                </>,
                { bankId: x.id }
              )
            )}
          </article>
        ))}
      </section>
    );
  }
  function dashboard() {
    const max = Math.max(...(d.trends || []).map((x) => Math.abs(Number(x.revenue))), 1);
    return (
      <div className={s.report} data-testid="statement">
        <h2>
          {label(view)} · {range.currency}
        </h2>
        <p>
          {range.from} — {range.to} ·{' '}
          {t(
            'Unaudited. Posted entries within your access. Detail page',
            'غير مدقق. القيود المرحلة ضمن صلاحياتك. صفحة التفاصيل'
          )}{' '}
          {page + 1}
        </p>
        {d.restricted && (
          <strong>
            {t('Partial scope. Some source permissions are missing.', 'نطاق جزئي. بعض صلاحيات المصدر غير متاحة.')}
          </strong>
        )}
        {d.checks && counts(d.checks)}
        {d.history && (
          <>
            <h3>{t('Historical review • all dates and currencies', 'مراجعة السجل • جميع التواريخ والعملات')}</h3>
            {counts(Object.fromEntries(Object.entries(d.history).filter(([, v]) => v != null)))}
          </>
        )}
        {view === 'TAX' ? (
          <>
            <h3>{t('Sales and input tax by category', 'المبيعات وضريبة المدخلات حسب الفئة')}</h3>
            {table(d.categories)}
            <p>
              {t(
                'Review unclassified transactions and historical gaps before use. Supplier tax requires separate recovery approval.',
                'راجع المعاملات غير المصنفة والفجوات التاريخية. يتطلب استرداد ضريبة المورد اعتماداً مستقلاً.'
              )}
            </p>
            {d.documents.map((x) => (
              <article key={x.id}>
                <h3>
                  {label(x.kind)} · {x.number}
                </h3>
                <p>
                  {x.day} · {x.journalId}
                </p>
                {Object.entries(x.data).map(([k, v]) => (
                  <p key={k}>
                    {label(k)} ·{' '}
                    {['original', 'base', 'tax', 'total'].includes(k) ? money(v, x.currency) : labelValue(v)}
                  </p>
                ))}
              </article>
            ))}
          </>
        ) : (
          <>
            <h3>{t('Income and cash movement', 'الدخل وحركة النقد')}</h3>
            <p>
              {t('Previous period from', 'الفترة السابقة من')} {d.previous} ·{' '}
              {t('Average net order', 'متوسط صافي الطلب')} {money(d.average, range.currency)}
            </p>
            <div className={s.tiles}>
              {Object.entries(d.current).map(([k, v]) => (
                <div key={k}>
                  {label(k)}
                  <strong>{format(k, v)}</strong>
                  <small>
                    {t('Prior', 'السابق')} {format(k, d.prior[k])}
                  </small>
                </div>
              ))}
            </div>
            <h3>{t('Daily net sales', 'صافي المبيعات اليومي')}</h3>
            <div className={s.graph}>
              {d.trends.map((x) => (
                <div key={x.day}>
                  <small>{x.day}</small>
                  <span>
                    <i style={{ width: (100 * Math.abs(Number(x.revenue))) / max + '%' }} />
                  </span>
                  <b>{money(x.revenue, range.currency)}</b>
                </div>
              ))}
            </div>
            <h3>{t('Balance sheet • debit positive', 'الميزانية • المدين موجب')}</h3>
            {table([d.balances])}
            <h3>{t('Trial balance', 'ميزان المراجعة')}</h3>
            {table(d.trial)}
            <h3>{t('Receivables and payables', 'أعمار الذمم')}</h3>
            {table(d.aging)}
            {['trends', 'channels', 'menu', 'procurement', 'reservations', 'kitchen', 'departments'].map(
              (k) =>
                d[k] && (
                  <section key={k}>
                    <h3>{label(k)}</h3>
                    {k === 'menu' && (
                      <p>
                        {t(
                          'Estimated by share of order value before credits',
                          'تقدير حسب حصة قيمة الطلب قبل الإشعارات الدائنة'
                        )}
                      </p>
                    )}
                    {table(d[k])}
                  </section>
                )
            )}
            <h3>{t('General ledger', 'دفتر الأستاذ')}</h3>
            {d.ledger.map((x) => (
              <article key={x.id}>
                <b>
                  {x.day} · {label(x.kind)} · {x.reference}
                </b>
                <p>
                  {x.description} · {x.source} · {x.id}
                </p>
                {table(x.lines)}
              </article>
            ))}
          </>
        )}
      </div>
    );
  }
  function labelValue(v) {
    if(v&&typeof v==='object')return JSON.stringify(v);
    return arabic[v] ? label(v) : String(v);
  }
  return (
    <div className={s.books}>
      <header>
        <small>
          {slug} / {d?.zone}
        </small>
        <h1>{t('Restaurant accounts', 'حسابات المطعم')}</h1>
      </header>
      <nav>
        {tabs.map((k) => (
          <button
            type="button"
            key={k}
            data-testid={k}
            aria-pressed={view === k}
            onClick={() => {
              tab(k);
              go(0);
              say('');
            }}
          >
            {label(k)}
          </button>
        ))}
      </nav>
      {reporting && (
        <div className={s.tools}>
          <form
            key={JSON.stringify(range)}
            onSubmit={(e) => {
              e.preventDefault();
              const { from, to, currency } = Object.fromEntries(new FormData(e.currentTarget));
              reportRange(from, to, currency);
            }}
          >
            {field('from', 'date', range.from)}
            {field('to', 'date', range.to)}
            {select('currency', [range.currency, ...currencies.filter((k) => k !== range.currency)])}
            <button>{t('Apply', 'تطبيق')}</button>
          </form>
          <label>
            {t('Calendar month', 'الشهر')}
            <input
              type="month"
              onChange={(e) => {
                const month = e.target.value;
                if (!month) return;
                const end = new Date(month + '-01T00:00:00Z');
                end.setUTCMonth(end.getUTCMonth() + 1, 0);
                reportRange(month + '-01', end.toISOString().slice(0, 10));
              }}
            />
          </label>
          {[1, 7, 30].map((n, i) => (
            <button key={n} onClick={() => reportRange(shift(d?.today || today, 1 - n), d?.today || today)}>
              {[t('Day', 'اليوم'), t('Week', 'أسبوع'), t('30 days', '٣٠ يومًا')][i]}
            </button>
          ))}
          {d && (
            <>
              {button(t('Print', 'طباعة'), () => window.print())}
              {button('CSV', () => send('EXPORT', { ...range, page, taxOnly: view === 'TAX' }))}
            </>
          )}
        </div>
      )}
      <div role="status">
        {busy
          ? '…'
          : message === 'ok'
            ? t('Recorded', 'تم الحفظ')
            : message
              ? t(
                  message === 'error' ? 'Check access and fields' : message,
                  'تعذّر الحفظ أو العرض. راجع الحقول والصلاحيات والمصادقة.'
                )
              : ''}
      </div>
      {d &&
        (view === 'DESK' ? (
          desk()
        ) : view === 'BANK' ? (
          bank()
        ) : view === 'HISTORY' ? (
          <section>
            <h2>{label(view)}</h2>
            <p>
              {t(
                'Read-only review counts can overlap. Verify original evidence before posting opening balances.',
                'قد تتداخل أعداد المراجعة للقراءة فقط. تحقق من الأدلة قبل ترحيل الأرصدة الافتتاحية.'
              )}
            </p>
            {counts(d.history)}
            {table(d.cases)}
          </section>
        ) : (
          dashboard()
        ))}
      <footer>
        {page > 0 && button(t('Previous', 'السابق'), () => go(page - 1))}
        {d?.more && button(t('Next', 'التالي'), () => go(page + 1))}
        {button(t('Refresh', 'تحديث'), () => reload((x) => x + 1))}
      </footer>
    </div>
  );
}
