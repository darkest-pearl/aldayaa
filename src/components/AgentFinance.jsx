'use client';
import { useState } from 'react';
import { currencies } from '../lib/money';
import { useLanguage } from './Language';
import s from './AgentCenter.module.css';
export const financeRoles = {
  BOOKKEEPING: [
    'Bookkeeping',
    'مسك الدفاتر',
    'Check captured events and prepare balanced sales and cash entries.',
    'مراجعة الأحداث وإعداد قيود المبيعات والنقد المتوازنة.',
    'finance',
  ],
  CONTROLLER: [
    'Financial controller',
    'الرقابة المالية',
    'Compare posted results, operating margins and the expense target.',
    'مقارنة النتائج المرحلة وهوامش التشغيل والمصروفات المستهدفة.',
    'finance',
  ],
  PAYABLES: [
    'Accounts payable',
    'الذمم الدائنة',
    'Check receipts, invoices, credits and recorded obligations. No transfers.',
    'مطابقة الاستلام والفواتير والإشعارات والالتزامات دون تحويلات.',
    'finance',
  ],
  RECEIVABLES: [
    'Accounts receivable',
    'الذمم المدينة',
    'Review recognized sales, collections and missing documents. No credit terms inferred.',
    'مراجعة المبيعات والتحصيل والمستندات دون افتراض آجال ائتمانية.',
    'finance',
  ],
  RECONCILIATION: [
    'Reconciliation',
    'المطابقة',
    'Check statement links, drawers and terminal gaps. Only exact references can prepare a match.',
    'مراجعة الكشف والصندوق وفروقات الجهاز. يلزم مرجع مطابق لإعداد المطابقة.',
    'finance',
  ],
  TAX_ASSISTANT: [
    'Tax assistant',
    'مساعد الضرائب',
    'Check approved policies, tax snapshots and documents for professional review.',
    'مراجعة السياسات المعتمدة والضرائب والمستندات للمختص.',
    'finance',
  ],
  PAYROLL_FINANCE: [
    'Payroll finance',
    'مالية الرواتب',
    'Review payroll posting and settlement in aggregate. Groups below three are withheld.',
    'مراجعة ترحيل الرواتب والتسوية إجمالاً مع حجب المجموعات دون ثلاثة.',
    'finance',
  ],
  INTERNAL_AUDIT: [
    'Internal audit',
    'المراجعة الداخلية',
    'Review unusual patterns and control exceptions. Patterns require investigation.',
    'مراجعة الأنماط غير المعتادة واستثناءات الضبط. الأنماط تحتاج إلى تحقق.',
    'finance',
  ],
};
export const financeWords = {
  JOURNAL: ['Prepare journal draft', 'إعداد مسودة قيد'],
  BOOK_CHECK: ['Check source', 'فحص المصدر'],
  VARIANCE: ['Review variance', 'مراجعة الفرق'],
  PAYABLE: ['Review vendor obligation', 'مراجعة التزام المورد'],
  RECEIVABLE: ['Review collections', 'مراجعة التحصيل'],
  DOCUMENT: ['Check document evidence', 'مراجعة مستند'],
  MATCH: ['Prepare bank match', 'إعداد مطابقة بنكية'],
  RECON_CHECK: ['Investigate differences', 'فحص الفروقات'],
  TAX_CHECK: ['Review tax evidence', 'مراجعة الأدلة الضريبية'],
  PAY_CHECK: ['Review payroll totals', 'مراجعة إجمالي الرواتب'],
  AUDIT_CHECK: ['Investigate control', 'فحص الضوابط'],
  OBSOLETE: ['Obsolete', 'غير صالح'],
  EXACT: ['Exact reference and amount', 'تطابق المرجع والمبلغ'],
  AMBIGUOUS: ['Multiple candidates', 'عدة مرشحين'],
  AMOUNT: ['Amount only', 'المبلغ فقط'],
  UNMATCHED: ['Unmatched', 'دون مطابقة'],
  DUPLICATE: ['Possible duplicate', 'تكرار محتمل'],
  REVIEW: ['Review', 'مراجعة'],
  INFO: ['Information', 'معلومات'],
  HIGH: ['High', 'مرتفع'],
  OVERDUE: ['Past supplier due date', 'تجاوز استحقاق المورد'],
  UPCOMING: ['Due within a week', 'مستحق خلال أسبوع'],
  SNAPSHOT: ['Check tax snapshot', 'فحص سجل الضريبة'],
  INPUT: ['Input tax evidence', 'إثبات ضريبة المدخلات'],
  PATTERN: ['Unusual pattern', 'نمط غير معتاد'],
  INVARIANT: ['Control violation', 'خرق ضوابط'],
  UNPOSTED: ['Unposted', 'غير مرحل'],
  CHECK_SOURCE: ['Verify evidence', 'تحقق من الدليل'],
  BALANCE: ['Open balance', 'رصيد مفتوح'],
  QUANTITY: ['Quantity exception', 'فرق الكمية'],
  PRICE: ['Price variance', 'فرق السعر'],
  SETTLEMENT: ['Settlement evidence', 'دليل التسوية'],
  CLOSED: ['Period restricted', 'فترة مقيدة'],
  HELD: ['Under review', 'قيد المراجعة'],
  MISMATCH: ['Source mismatch', 'اختلاف المصدر'],
  VALUATION: ['Check valuation', 'راجع التقييم'],
  VOID: ['Check void', 'راجع الإلغاء'],
  CREDIT: ['Check credit', 'راجع الإشعار'],
};
export function Mandate({ t, a, data }) {
  const f = a.policy.finance || {};
  return (
    <div className={s.report}>
      <strong>{t('Financial source mandate', 'تفويض المصادر المالية')}</strong>
      <p dir="ltr">{data.definitions.find((d) => d.kind === a.kind).requires.join(' · ')}</p>
      <div className={s.fields}>
        <label>
          {t('Accounting period', 'الفترة المحاسبية')}
          <select required name="periodId" defaultValue={f.periodId || ''}>
            <option value="">—</option>
            {data.periods.map((x) => (
              <option key={x.id} value={x.id}>
                {x.fromDay} – {x.thruDay} · {x.state} {x.adjustment ? '*' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Currency', 'العملة')}
          <select name="currency" defaultValue={f.currency || 'AED'}>
            {currencies.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {a.kind === 'CONTROLLER' && (
          <label>
            {t('Expense target · minor units', 'هدف المصروفات بأصغر وحدة نقدية')}
            <input name="targetMinor" pattern="[0-9]{1,15}" defaultValue={f.targetMinor} />
          </label>
        )}
        {a.kind === 'TAX_ASSISTANT' && (
          <label>
            {t('Review deadline · optional', 'موعد المراجعة اختياري')}
            <input type="date" name="deadline" defaultValue={f.deadline} />
          </label>
        )}
      </div>
      <label>
        <input required type="checkbox" name="scope" value={a.kind} defaultChecked={!!f.scope} />{' '}
        {t('Authorize these sources for this review', 'أفوض هذه المصادر لهذه المراجعة')}
      </label>
      <label>
        <input type="checkbox" name="staff" defaultChecked={f.staff} />{' '}
        {t('Allow authorized finance staff to review', 'السماح لموظفي المالية المخولين بالمراجعة')}
      </label>
      <label>
        <input type="checkbox" name="brief" defaultChecked={f.brief} />{' '}
        {t('Include counts in executive briefing', 'إدراج الأعداد في الموجز التنفيذي')}
      </label>
    </div>
  );
}
const arNames = {
  quantityMicros: 'الكمية بأجزاء المليون',
  unit: 'الوحدة',
  costMinor: 'التكلفة بأصغر وحدة نقدية',
  receipt: 'الاستلام',
  allocations: 'عدد تخصيصات الاستلام',
  pendingCorrections: 'تصحيحات معلقة',
  revenue: 'الإيراد',
  cost: 'التكلفة',
  expenses: 'المصروفات',
  result: 'النتيجة',
  marginBps: 'الهامش بنقاط الأساس',
  previousFrom: 'بداية المقارنة',
  expenseChange: 'تغير المصروفات',
  marginDown: 'انخفاض الهامش',
  target: 'الهدف',
  aboveTarget: 'تجاوز الهدف',
  receivable: 'ذمم مدينة',
  payable: 'ذمم دائنة',
  stock: 'المخزون',
  ingredients: 'المكونات',
  cashMovement: 'حركة النقد',
  linkedBankMovement: 'حركة البنك المطابقة التراكمية',
  unmatched: 'دون مطابقة',
  collections: 'التحصيلات',
  labor: 'العمالة',
  salesEvents: 'المبيعات التشغيلية',
  days: 'أيام الحركة',
  amount: 'المبلغ',
  paid: 'المدفوع',
  credits: 'الإشعارات',
  variance: 'الفرق',
  allocatedMicros: 'الكمية بالمليون من الوحدة',
  suggested: 'مبلغ للمراجعة',
  postedDue: 'الرصيد المرحل',
  voided: 'ملغى',
  recorded: 'مسجل',
  settlementGaps: 'فجوات التسوية',
  differences: 'الفروقات',
  recognized: 'المعترف به',
  outstanding: 'المتبقي',
  creditLiability: 'التزامات الإشعارات',
  returns: 'المبالغ المردودة',
  missingDocuments: 'مستندات مفقودة',
  unlinkedBooks: 'قيود غير مطابقة',
  priorUnmatched: 'فروقات سابقة',
  pendingMatches: 'مطابقات معلقة',
  drawerIssues: 'مشكلات الصندوق',
  terminalGap: 'فرق جهاز الدفع',
  settlementVariance: 'فرق التسوية',
  fees: 'الرسوم',
  policyAtStart: 'سياسة البداية',
  policyAtEnd: 'سياسة النهاية',
  deadline: 'الموعد',
  taxOutput: 'ضريبة المخرجات',
  taxCredits: 'ضريبة الإشعارات',
  inputTax: 'ضريبة المدخلات',
  recoverable: 'قابلة للاسترداد',
  exemptLines: 'بنود معفاة',
  mixed: 'تصنيف مختلط',
  documents: 'المستندات',
  unsupported: 'دون إثبات',
  thresholdMet: 'تحقق حد الخصوصية',
  recordedNet: 'صافي الرواتب المسجلة',
  postedNet: 'صافي الرواتب المرحلة',
  unsettled: 'غير مسدد',
  inconsistent: 'غير متسق',
  approvedRuns: 'مسيرات معتمدة',
  adjustments: 'التعديلات',
  offCycle: 'تسويات لاحقة',
  invariants: 'مخالفات مؤكدة',
  patterns: 'أنماط',
  suspense: 'حركة الحساب المعلق',
  rejected: 'مرفوضة',
  duplicateSources: 'مصادر مكررة',
  unvalued: 'دون تقييم',
  held: 'معلق',
  unsupportedAccounts: 'حسابات غير متاحة',
  oldDrafts: 'مسودات قديمة',
  openingRecorded: 'قيد افتتاحي',
  historicalSales: 'مبيعات سابقة بلا حدث',
  id: 'السجل',
  sourceId: 'المصدر',
  day: 'يوم',
  taxPolicy: 'سياسة الضريبة',
  kind: 'نوع',
  journal: 'قيد',
  request: 'طلب',
  due: 'استحقاق',
  alternatives: 'بدائل',
  candidate: 'مرشح',
  department: 'القسم',
  net: 'الصافي',
  members: 'الأفراد',
  order: 'طلب',
};
function Values({ obj, t }) {
  return (
    <dl className={s.evidence}>
      {Object.entries(obj)
        .filter(([k]) => !['action', 'lines', 'reason', 'allocationEvidence'].includes(k))
        .map(([k, v]) => (
          <div key={k}>
            <dt>
              {t(
                k.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()),
                arNames[k] || k
              )}
            </dt>
            <dd>
              <bdi>
                {v == null ? '—' : typeof v === 'boolean' ? (v ? t('Yes', 'نعم') : t('No', 'لا')) : String(v)}
              </bdi>
            </dd>
          </div>
        ))}
    </dl>
  );
}
export function FinanceReport({ r, t, slug }) {
  const tr = (k) => financeWords[k]?.[t(0, 1)] || k;
  return (
    <div className={s.report} data-finance-report="">
      <div className={s.row}>
        <strong>
          {r.currency} · {r.from} — {r.to}
        </strong>
        <b>
          {tr(r.severity)} · {r.issues}
        </b>
      </div>
      <p>
        {t(
          'Posted and recorded evidence · internal review only. Amounts in minor units. A dash means unavailable or withheld.',
          'أدلة مرحلة ومسجلة للمراجعة الداخلية فقط. المبالغ بأصغر وحدة نقدية. الشرطة تعني غير متاح أو محجوب.'
        )}
      </p>
      <p>
        {r.periodState} · {r.unposted} {t('unposted · book policy', 'غير مرحل · سياسة الدفاتر')} <bdi>{r.book}</bdi>
      </p>
      <Values obj={r.facts} t={t} />
      {r.source === 'TAX_ASSISTANT' && (
        <p>
          {t(
            'Professional checklist · confirm policy dates, exemptions, credit notes, input evidence and numbering. No filing.',
            'للمختص · تأكد من التواريخ والإعفاءات والإشعارات والمدخلات والترقيم. لا تقديم للإقرارات.'
          )}
        </p>
      )}
      {['RECONCILIATION', 'CONTROLLER'].includes(r.source) && (
        <p>
          {t(
            'Imported statements and posted movements cannot establish available cash. Results are unaudited.',
            'الكشوف المستوردة والحركات المرحلة لا تثبت السيولة المتاحة. النتائج غير مدققة.'
          )}
        </p>
      )}
      <details>
        <summary>{t('Evidence · up to 20 records', 'الأدلة · حتى ٢٠ سجلاً')}</summary>
        {r.rows.map((x, i) => (
          <section key={i}>
            <strong>{tr(x.reason)}</strong>
            <Values obj={x} t={t} />
            {x.allocationEvidence?.map((part, i) => (
              <Values key={i} obj={part} t={t} />
            ))}
            {x.lines?.map((l) => (
              <div key={l.code}>
                {l.code} · {t('Debit', 'مدين')} {l.debit} · {t('Credit', 'دائن')} {l.credit}
              </div>
            ))}
          </section>
        ))}
      </details>
      <a href={'/r/' + slug + '/admin/finance'}>{t('Open Finance', 'فتح المالية')}</a>
    </div>
  );
}
export function FinanceQueue({ slug, Decision }) {
  const ar = useLanguage() === 'ar',
    t = (en, arabic) => (ar ? arabic : en);
  const [data, set] = useState(null),
    [error, fail] = useState(false),
    [busy, wait] = useState(false),
    [page, go] = useState(0);
  const [currency, choose] = useState(''),
    [period, select] = useState(''),
    [onlyOpen, filter] = useState(false);
  async function load(n, body) {
    wait(true);
    fail(false);
    try {
      const url = '/api/restaurant-admin/finance?restaurantSlug=' + encodeURIComponent(slug);
      if (body) {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'AGENT_REVIEW', ...body }),
        });
        if (!response.ok) throw Error();
      }
      const result = await fetch(url + '&view=AGENTS&page=' + n, { cache: 'no-store' });
      if (!result.ok) throw Error();
      const value = (await result.json()).data;
      set(value);
      go(n);
    } catch {
      set(null);
      fail(true);
    } finally {
      wait(false);
    }
  }
  const label = (k) =>
    financeWords[k]?.[t(0, 1)] ||
    {
      OPEN: t('Pending', 'معلق'),
      ACCEPTED: t('Accepted', 'مقبول'),
      MODIFIED: t('Modified', 'معدل'),
      REJECTED: t('Rejected', 'مرفوض'),
    }[k] ||
    k;
  const selected = data?.jobs.filter(
    (j) =>
      (!onlyOpen || data.actions.some((x) => x.taskId === j.id && x.state === 'OPEN')) &&
      (!currency || j.output.currency === currency) &&
      (!period || j.output.period === period)
  );
  return (
    <section className={s.center} data-finance-queue="" dir={ar ? 'rtl' : 'ltr'}>
      <div className={s.row}>
        <h2>{t('Finance department', 'قسم المالية')}</h2>
        <button disabled={busy} onClick={() => load(0)}>
          {t('Review agent reports', 'مراجعة تقارير الوكلاء')}
        </button>
      </div>
      {error && (
        <p role="alert">
          {t(
            'Access or evidence changed. Refresh and regenerate stale proposals.',
            'تغير الوصول أو الدليل. حدّث وأعد إنشاء المقترحات القديمة.'
          )}
        </p>
      )}
      {data && (
        <fieldset disabled={busy}>
          <p>
            {t(
              'Filter this page. Drafts and proposed matches still require a separate human decision.',
              'تصفية هذه الصفحة. تتطلب المسودات والمطابقات المقترحة قراراً بشرياً مستقلاً.'
            )}
          </p>
          <label>
            <input type="checkbox" checked={onlyOpen} onChange={(e) => filter(e.target.checked)} />
            {t('Pending decisions only', 'القرارات المعلقة فقط')}
          </label>
          <div className={s.fields}>
            <label>
              {t('Currency', 'العملة')}
              <select value={currency} onChange={(e) => choose(e.target.value)}>
                <option value="">—</option>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              {t('Period', 'الفترة')}
              <select value={period} onChange={(e) => select(e.target.value)}>
                <option value="">—</option>
                {Array.from(new Map(data.jobs.map((j) => [j.output.period, j.output])).values()).map((r) => (
                  <option key={r.period} value={r.period}>
                    {r.from} – {r.to} · {r.periodState}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!selected.length && <p>{t('No authorized reports in this view.', 'لا توجد تقارير مصرح بها هنا.')}</p>}
          {selected.map((j) => (
            <details key={j.id} className={s.surface}>
              <summary>
                {financeRoles[j.output.source][t(0, 1)]} · {j.output.currency} · v{j.revision} ·{' '}
                {new Date(j.finished).toLocaleString(ar ? 'ar' : 'en')}
              </summary>
              <FinanceReport r={j.output} t={t} slug={slug} />
              {data.actions
                .filter((x) => x.taskId === j.id)
                .map((x) => (
                  <Decision key={x.id} x={x} t={t} label={label} send={(body) => load(page, body)} />
                ))}
            </details>
          ))}
          <button
            disabled={!page}
            onClick={() => {
              select('');
              load(page - 1);
            }}
          >
            {t('Previous', 'السابق')}
          </button>
          <button
            disabled={data.jobs.length < 20}
            onClick={() => {
              select('');
              load(page + 1);
            }}
          >
            {t('Next', 'التالي')}
          </button>
        </fieldset>
      )}
    </section>
  );
}
