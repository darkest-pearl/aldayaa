'use client';
import { useState, useEffect } from 'react';
import { useLanguage } from '../../../../../components/Language';
import { displayMinor, currencies } from '../../../../../lib/money';
import { period } from '../../../../../lib/work-time';
import { exportRows } from '../../../../../lib/pay-export';
import styles from './work.module.css';

const arLabels = {
  OFF_CREDIT: 'دائن بعد الخدمة',
  OFF_DEBIT: 'مدين بعد الخدمة',
  OFF_COMPENSATION: 'تعويض بعد الخدمة',
  ACTIVE: 'نشط',
  SUSPENDED: 'موقوف',
  ON_LEAVE: 'في إجازة',
  ENDED: 'انتهى العمل',
  ARCHIVED: 'مؤرشف',
  ANNUAL: 'سنوية',
  SICK: 'مرضية',
  UNPAID: 'غير مدفوعة',
  OTHER: 'أخرى',
  IN: 'حضور',
  OUT: 'انصراف',
  BREAK: 'استراحة',
  RESUME: 'عودة',
  MANUAL: 'يدوي',
  SELF: 'ذاتي',
  ABSENCE: 'غياب',
  BALANCE: 'رصيد',
  CORRECTION: 'تصحيح',
  CANCEL: 'إلغاء',
  CHANGE: 'تغيير',
  LEAVE: 'إجازة',
  PENDING: 'قيد المراجعة',
  REJECTED: 'مرفوض',
  APPROVED: 'معتمد',
  DRAFT: 'مسودة',
  PUBLISHED: 'منشور',
  REPLACED: 'سابق',
  CANCELLED: 'ملغى',
  POLICY: 'السياسة',
  MONTHLY: 'شهري',
  HOURLY: 'بالساعة',
  HALF_UP: 'تقريب النصف لأعلى',
  DOWN: 'تقريب لأسفل',
  CALENDAR: 'أيام التقويم',
  FULL_ONLY: 'شهر كامل فقط',
  RETAIN: 'دون خصم',
  OFFSET: 'خصم بالساعات',
  BONUS: 'مكافأة',
  DEDUCTION: 'خصم',
  CREDIT: 'تصحيح موجب',
  DEBIT: 'تصحيح سالب',
  REVIEW: 'قيد المراجعة',
  CALCULATED: 'تم الحساب',
  FINALIZED: 'نهائي',
  scheduled: 'المجدول',
  recorded: 'المسجل',
  breaks: 'الاستراحات',
  late: 'تأخير',
  early: 'انصراف مبكر',
  missing: 'سجلات ناقصة',
  absence: 'غياب',
  paid: 'إجازة مدفوعة',
  unpaid: 'إجازة غير مدفوعة',
  regular: 'عادي',
  potential: 'إضافي محتمل',
  leave: 'إجازة',
  approved: 'المعتمد',
  overtime: 'إضافي',
  basic: 'الأساسي',
  allowance: 'بدل',
  extra: 'إضافي',
  bonus: 'مكافأة',
  deduction: 'خصومات',
  adjustment: 'تسوية',
  offset: 'إجازة غير مدفوعة',
  gross: 'الإجمالي',
  net: 'الصافي',
  Conflict: 'راجع البيانات والحالة الحالية',
  'Check fields': 'راجع الحقول',
  Forbidden: 'غير مصرح',
  'MFA required': 'سجل الدخول بمصادقة ثنائية حديثة',
  'Agreement required': 'اتفاق التعويض مطلوب',
  'Timesheet required': 'اعتماد الدوام مطلوب',
  'Policy required': 'السياسة مطلوبة',
  'Schedule overlap': 'تداخل الورديات',
  'Period still open': 'الفترة لم تنته',
  'Overlapping attendance': 'تداخل الحضور',
  'Balance exceeded': 'الرصيد غير كاف',
  'Leave conflict': 'تداخل مع إجازة',
  'Closed period': 'الفترة مغلقة',
  'Pending review': 'توجد طلبات معلقة',
  'Review hours': 'تحقق من الساعات',
  'First of month required': 'اختر أول الشهر',
  Recalculate: 'أعد الحساب',
  'Future work': 'الوقت في المستقبل',
  'Conflicting record': 'سجل مكرر',
  'Leave policy required': 'تحقق من سياسة الإجازات',
  'Proration required': 'حدد سياسة التجزئة',
  'Attendance required': 'يلزم تفعيل الحضور',
  'Currency mismatch': 'راجع العملة',
  'Overtime policy required': 'حدد قاعدة الإضافي',
  'Negative pay': 'صافي سالب',
};
const statuses = ['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'ENDED', 'ARCHIVED'],
  cats = ['ANNUAL', 'SICK', 'UNPAID', 'OTHER'];
const keys = ['basic', 'allowance', 'extra', 'bonus', 'adjustment', 'deduction', 'offset', 'gross', 'net'];
function saveFile(lines) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', exportRows(lines)], { type: 'text/csv;charset=utf-8' }));
  a.download = 'payroll-minor.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Board({ slug, sections, owner, attendance, payroll }) {
  const ar = useLanguage() === 'ar',
    l = (a, b) => (ar ? b : a);
  const label = (k) => (ar ? arLabels[k] || k : String(k).replaceAll('_', ' ').toLowerCase());
  const locale = ar ? 'ar-EG' : 'en-GB';
  const fmt = (x) => new Date(x).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const money = (n, currency) =>
    currency + ' ' + displayMinor(n, currency).replace(/\d/g, (d) => Number(d).toLocaleString(locale));
  const has = (k) => sections.includes(k),
    hr = has('HR'),
    scheduler = has('SCHEDULING'),
    manager = has('TIMEKEEPING'),
    prepare = has('PAY_PREPARE'),
    approve = has('PAY_APPROVE'),
    finance = prepare || approve;
  const [query, set] = useState({ view: 'DIRECTORY' }),
    [d, show] = useState(null),
    [error, warn] = useState(''),
    [saving, busy] = useState(false),
    [version, refresh] = useState(0);
  const api = '/api/restaurant-admin/workforce?restaurantSlug=' + encodeURIComponent(slug);
  useEffect(() => {
    let live = true;
    fetch(api + '&' + new URLSearchParams(query), { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (live) {
          if (j.success) show(j.data);
          else warn(j.error);
        }
      })
      .catch(() => {
        if (live) warn('Conflict');
      });
    return () => {
      live = false;
    };
  }, [api, query, version]);
  const month = query.month || d?.month,
    view = query.view;
  function go(next) {
    show(null);
    warn('');
    set(next);
  }
  async function send(action, body) {
    if (saving) return;
    busy(true);
    warn('');
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...body }),
      });
      const j = await r.json();
      if (!r.ok) {
        warn(j.error);
        return;
      }
      if (action === 'EXPORT') return saveFile(j.data.lines);
      if (action === 'CREATE') go({ view: 'PROFILE', employeeId: j.data.id, month });
      else {
        show(null);
        refresh((n) => n + 1);
      }
    } catch {
      warn('Conflict');
    } finally {
      busy(false);
    }
  }
  const select = (name, title, items, optional = false, initial = '') => (
    <label>
      {title}
      <select name={name} required={!optional} defaultValue={initial}>
        <option value="">—</option>
        {items.map((x) =>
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
  const input = (name, title, type = 'text', value = '', optional = false) => (
    <label>
      {title}
      <input required={!optional} name={name} type={type} defaultValue={value} maxLength={100} />
    </label>
  );
  const reason = input('reason', l('Reason · omit medical details', 'السبب دون معلومات طبية'));
  const day = input('day', l('Date', 'التاريخ'), 'date');
  const effective = input('effective', l('Effective from', 'يسري من'), 'date', month ? month + '-01' : '');
  const category = select('category', l('Category', 'الفئة'), cats);
  const currency = select(
    'currency',
    l('Currency', 'العملة'),
    currencies.map((x) => [x, x])
  );
  const minutes = input('minutes', l('Minutes', 'دقائق'), 'number');
  const check = (name, text) => (
    <label>
      <input type="checkbox" name={name} />
      {text}
    </label>
  );
  const toggle = (name, values) => values[name] === 'on';
  const p = d?.person,
    id = p?.id;
  const form = (title, action, fields, transform = (x) => x) => (
    <details>
      <summary>{title}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const x = Object.fromEntries(new FormData(e.currentTarget));
          for (const k of Object.keys(x)) if (!x[k]) delete x[k];
          send(action, transform(x));
        }}
      >
        {fields}
        <button>{title}</button>
      </form>
    </details>
  );
  const personForm = (title, action, fields, fn = (x) => x) =>
    form(title, action, fields, (x) => ({ employeeId: id, ...fn(x) }));
  const hours = (n) =>
    [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60].map((x) => String(x).padStart(2, '0')).join(':');
  const stats = (t) => (
    <dl>
      {Object.entries(t).map(([k, n]) => (
        <div key={k}>
          <dt>{label(k)}</dt>
          <dd dir="ltr">{k === 'missing' ? n : hours(n)}</dd>
        </div>
      ))}
    </dl>
  );
  const amounts = (a) => (
    <dl>
      {keys.map((k) => (
        <div key={k}>
          <dt>{label(k)}</dt>
          <dd dir="ltr">{money(a[k], a.currency)}</dd>
        </div>
      ))}
    </dl>
  );
  const dateTime = (t, zone = d.zone) =>
    new Date(t).toLocaleString(locale, { timeZone: zone, dateStyle: 'short', timeStyle: 'short' });
  const templates = d?.templates?.map((t) => [
    t.id,
    t.name + ' · ' + (t.rest ? l('Rest', 'راحة') : t.start + ' – ' + t.end + ' / ' + t.minutes),
  ]);
  const template = select('templateId', l('Template', 'النموذج'), templates || []);
  const range = (
    <>
      {input('start', l('Start', 'البداية'), 'time')}
      {input('end', l('End', 'النهاية'), 'time')}
      {input('minutes', l('Break minutes', 'دقائق الاستراحة'), 'number', 0)}
    </>
  );
  const slip = d?.slip,
    t = d?.time,
    s = d?.open,
    run = d?.run,
    state = run?.state,
    calc = run?.snapshot;
  const runButton = (stage, title) => (
    <button onClick={() => send('RUN', { stage, month, revision: run?.revision || 0 })}>{title}</button>
  );
  const profile = (employeeId) => go({ view: 'PROFILE', employeeId, month });
  const options = month ? { month } : {};
  return (
    <div className={styles.board}>
      <div className="print:hidden">
        <h2>{l('Workforce', 'شؤون الموظفين')}</h2>
        <div className={styles.bar}>
          {Object.entries({
            DIRECTORY: l('Team', 'الفريق'),
            ...((scheduler || manager || hr) && { REPORT: l('Hours & leave', 'الدوام والإجازات') }),
            ...(finance && { PAYROLL: l('Payroll', 'الرواتب') }),
          }).map(([key, title]) => (
            <button key={key} aria-pressed={key === view} onClick={() => go({ view: key, ...options })}>
              {title}
            </button>
          ))}
          <label>
            {l('Period', 'الفترة')}
            <input
              type="month"
              value={month || ''}
              onChange={(e) => {
                if (e.target.value) go({ ...query, month: e.target.value });
              }}
            />
          </label>
          <button onClick={() => go({ ...query })}>{l('Refresh', 'تحديث')}</button>
        </div>
        {error && (
          <p role="alert">
            {ar ? arLabels[error] || 'تعذر الحفظ. راجع البيانات والصلاحيات ثم حدث الصفحة.' : error}
          </p>
        )}
        {!d && !error && <p role="status">{l('Loading…', 'جار التحميل…')}</p>}
      </div>
      {d && (
        <fieldset disabled={saving} className={styles.grid}>
          {d.people && (
            <>
              <section>
                <h3>
                  {view === 'REPORT'
                    ? l('Employed during period', 'العاملون خلال الفترة') + ' · ' + d.headcount
                    : l('Directory', 'الدليل') + ' · ' + d.count}
                </h3>
                <p>{d.zone}</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const x = Object.fromEntries(new FormData(e.currentTarget));
                    go({ view, month, q: x.q, ...(x.status && { status: x.status }) });
                  }}
                >
                  {input('q', l('Name, number or department', 'الاسم أو الرقم أو القسم'), 'search', query.q, true)}
                  {select('status', l('Status', 'الحالة'), statuses, true, query.status)}
                  <button>{l('Search', 'بحث')}</button>
                </form>
                {d.people.map((x) => (
                  <article key={x.id}>
                    <button onClick={() => profile(x.id)}>
                      {x.number} · {x.name}
                    </button>{' '}
                    {label(x.status)}
                    <p>
                      {x.department} / {x.position}
                    </p>
                    {x.clock && (
                      <p>
                        {label(x.clock.pausedAt ? 'BREAK' : 'IN')} · {dateTime(x.clock.startAt, x.clock.zone)}{' '}
                        {x.clock.day < d.today && l('Review overnight interval', 'راجع الدوام الليلي')}
                      </p>
                    )}
                    {x.report && stats(x.report)}
                  </article>
                ))}
                {!d.people.length && (
                  <p>
                    {l(
                      'No matching employee. Ask the owner to verify your account link.',
                      'لا يوجد موظف مطابق. اطلب من المالك التحقق من الربط.'
                    )}
                  </p>
                )}
                {d.totals && (
                  <>
                    <h4>{l('Page totals', 'إجمالي الصفحة')}</h4>
                    {stats(d.totals)}
                  </>
                )}
                {query.page > 0 && (
                  <button onClick={() => go({ ...query, page: query.page - 1 })}>{l('Previous', 'السابق')}</button>
                )}
                {d.more && (
                  <button onClick={() => go({ ...query, page: (query.page || 0) + 1 })}>
                    {l('Next', 'التالي')}
                  </button>
                )}
              </section>
              <aside>
                {hr &&
                  form(
                    l('Add employee', 'إضافة موظف'),
                    'CREATE',
                    <>
                      {input('number', l('Employee number', 'رقم الموظف'))}
                      {input('name', l('Name', 'الاسم'))}
                      {input('contact', l('Business contact', 'اتصال العمل'))}
                      {input('department', l('Department', 'القسم'))}
                      {input('position', l('Position', 'الوظيفة'))}
                      {input('type', l('Employment type', 'نوع التوظيف'))}
                      {input('startDate', l('Start date', 'تاريخ المباشرة'), 'date')}
                      {select(
                        'managerId',
                        l('Manager on this page', 'المدير في الصفحة'),
                        d.people.map((x) => [x.id, x.name]),
                        true
                      )}
                    </>
                  )}
                {owner &&
                  form(
                    l('Approve leave policy', 'اعتماد سياسة الإجازات'),
                    'LEAVE_POLICY',
                    <>
                      {effective}
                      {category}
                      {input('minutes', l('Full day in minutes', 'دقائق اليوم الكامل'), 'number')}
                      {check('paid', l('Paid', 'مدفوعة'))}
                      {check('partial', l('Allow partial days', 'السماح بجزء من اليوم'))}
                    </>,
                    (x) => ({ ...x, paid: toggle('paid', x), partial: toggle('partial', x) })
                  )}
                {scheduler &&
                  form(
                    l('New shift template', 'نموذج وردية جديد'),
                    'TEMPLATE',
                    <>
                      {input('name', l('Name', 'الاسم'))}
                      {range}
                      {check('rest', l('Rest day · zero break', 'يوم راحة دون استراحة'))}
                    </>,
                    (x) => ({ ...x, rest: toggle('rest', x) })
                  )}
              </aside>
            </>
          )}
          {p && (
            <>
              <section className={styles.full}>
                <h3>
                  {p.number} · {p.name} / {label(p.status)}
                </h3>
                <p>
                  {p.department} · {p.position} · {fmt(p.startDate)} {p.endDate && ' – ' + fmt(p.endDate)} ·{' '}
                  {p.type} {p.contact} · {d.zone}
                </p>
                {hr &&
                  !d.linked &&
                  p.status !== 'ARCHIVED' &&
                  personForm(
                    l('Employment status', 'حالة التوظيف'),
                    'STATUS',
                    <>
                      {select('status', l('Status', 'الحالة'), p.endDate ? ['ARCHIVED'] : statuses.slice(0, 4))}
                      {input(
                        'endDate',
                        l('End date only when ending employment', 'آخر يوم عند إنهاء العمل فقط'),
                        'date',
                        '',
                        true
                      )}
                      {reason}
                    </>
                  )}
                {owner &&
                  (d.accountId
                    ? personForm(
                        l('Withdraw login access', 'سحب صلاحية الدخول'),
                        'WITHDRAW',
                        <>
                          <p>{d.accountId}</p>
                          {reason}
                        </>
                      )
                    : !p.endDate &&
                      personForm(
                        l('Verify account link', 'التحقق من ربط الحساب'),
                        'LINK',
                        <>
                          {select(
                            'accountId',
                            l('Account', 'الحساب'),
                            d.accounts.map((x) => [x.id, x.email + ' · ' + x.id])
                          )}
                          {input('email', l('Confirm verified email', 'تأكيد البريد المتحقق منه'), 'email')}
                        </>
                      ))}
              </section>
              {d.shifts && (
                <section>
                  <h3>{l('Schedule', 'الجدول')}</h3>
                  <div className={styles.calendar}>
                    {Array.from({ length: period(month).days }, (_, i) => {
                      const day = month + '-' + String(i + 1).padStart(2, '0');
                      const rows = d.shifts.filter((x) => x.day === day && x.state !== 'REPLACED');
                      return (
                        <span
                          key={day}
                          style={i === 0 ? { gridColumnStart: new Date(day).getUTCDay() + 1 } : undefined}
                          data-active={!!rows.length}
                        >
                          {new Date(day).toLocaleDateString(locale, {
                            weekday: 'short',
                            day: 'numeric',
                            timeZone: 'UTC',
                          })}
                          {rows.map((x) => (
                            <b key={x.id}>{d.templates.find((t) => t.id === x.templateId)?.name}</b>
                          ))}
                        </span>
                      );
                    })}
                  </div>
                  {scheduler &&
                    personForm(
                      l('Assign shift', 'إسناد وردية'),
                      'ASSIGN',
                      <>
                        {day}
                        {template}
                        {input(
                          'weeks',
                          l('Weekly repetitions including first', 'عدد الأسابيع مع الأول'),
                          'number',
                          1
                        )}
                        {check('publish', l('Publish', 'نشر'))}
                        {owner &&
                          input('override', l('Overlap exception reason', 'سبب استثناء التداخل'), 'text', '', true)}
                      </>,
                      (x) => ({ ...x, publish: toggle('publish', x) })
                    )}
                  {scheduler &&
                    !d.linked &&
                    personForm(
                      l('Submit absence', 'تسجيل غياب'),
                      'ABSENCE',
                      <>
                        {day}
                        {minutes}
                        {reason}
                      </>
                    )}
                  {d.shifts.map((x) => (
                    <article key={x.id}>
                      <strong>
                        {fmt(x.day)} · {label(x.state)}
                      </strong>
                      <p>
                        {templates.find((t) => t[0] === x.templateId)?.[1]} · {x.zone} {x.override}
                      </p>
                      {scheduler &&
                        x.state !== 'REPLACED' &&
                        personForm(l('Cancel assignment', 'إلغاء الوردية'), 'UNSCHEDULE', reason, (v) => ({
                          ...v,
                          shiftId: x.id,
                        }))}
                      {x.state === 'PUBLISHED' &&
                        personForm(
                          l('Request change', 'طلب تغيير'),
                          'CHANGE',
                          <>
                            {day}
                            {template}
                            {reason}
                          </>,
                          (v) => ({ ...v, shiftId: x.id })
                        )}
                      {scheduler &&
                        x.state !== 'REPLACED' &&
                        form(
                          l('Revise & publish', 'تعديل ونشر'),
                          'ASSIGN',
                          <>
                            {input('day', l('Date', 'التاريخ'), 'date', x.day)}
                            {select('templateId', l('Template', 'النموذج'), templates, false, x.templateId)}
                            {input('employeeId', l('Employee ID', 'معرف الموظف'), 'text', id)}
                            {reason}
                          </>,
                          (v) => ({ ...v, previousId: x.id, weeks: 1, publish: true })
                        )}
                    </article>
                  ))}
                  <small>
                    {l('Employee ID', 'معرف الموظف')} · {id}
                  </small>
                </section>
              )}
              {t && attendance && (
                <section>
                  <h3>{l('Attendance', 'الحضور')}</h3>
                  {s && (
                    <p>
                      {dateTime(s.startAt, s.zone)} · {label(s.pausedAt ? 'BREAK' : 'IN')}
                    </p>
                  )}
                  {d.mine &&
                    (s ? (s.pausedAt ? ['RESUME'] : ['BREAK', 'OUT']) : p.status === 'ACTIVE' ? ['IN'] : []).map(
                      (kind) => (
                        <button key={kind} onClick={() => send('CLOCK', { kind, employeeId: id })}>
                          {label(kind)}
                        </button>
                      )
                    )}
                  {manager &&
                    !d.linked &&
                    personForm(
                      l('Manual interval', 'دوام يدوي'),
                      'MANUAL',
                      <>
                        {day}
                        {range}
                        {reason}
                      </>
                    )}
                  {t.records.map((x) => (
                    <article key={x.id}>
                      {dateTime(x.startAt, x.zone)} –{' '}
                      {x.endAt ? dateTime(x.endAt, x.zone) : l('Missing clock-out', 'انصراف مفقود')} ·{' '}
                      {label(x.source)} · {hours(x.seconds)}
                      {personForm(
                        l('Request correction', 'طلب تصحيح'),
                        'CORRECTION',
                        <>
                          {range}
                          {reason}
                        </>,
                        (v) => ({ ...v, day: x.day, intervalId: x.id, version: x.version })
                      )}
                    </article>
                  ))}
                  <h4>{l('Timesheet', 'سجل الدوام')}</h4>
                  {stats(t.snapshot.totals)}
                  {t.last && (
                    <p>
                      {l('Regular payable / overtime', 'المستحق العادي / الإضافي')} · {hours(t.last.payable)} /{' '}
                      {hours(t.last.overtime)} · v{t.last.revision} ·{' '}
                      {t.current ? label('APPROVED') : l('Review again', 'راجع مجددا')}
                    </p>
                  )}
                  {manager &&
                    !d.linked &&
                    personForm(
                      l('Finalize timesheet', 'اعتماد الدوام'),
                      'SHEET',
                      <>
                        {input(
                          'payable',
                          l('Regular payable seconds', 'الثواني العادية المستحقة'),
                          'number',
                          t.snapshot.totals.regular
                        )}
                        {input('overtime', l('Approved overtime seconds', 'ثواني الإضافي المعتمدة'), 'number', 0)}
                        {reason}
                      </>,
                      (v) => ({ ...v, month, revision: t.last?.revision || 0 })
                    )}
                </section>
              )}

              {d.balances && (
                <section>
                  <h3>{l('Leave · minutes', 'الإجازات بالدقائق')}</h3>
                  <dl>
                    {Object.entries(d.balances).map(([k, v]) => (
                      <div key={k}>
                        <dt>{label(k)}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {d.policies.map((x) => (
                    <p key={x.id}>
                      {label(x.category)} · {fmt(x.effective)} · {x.minutes} ·{' '}
                      {x.paid ? label('paid') : label('unpaid')} {x.partial && l('Partial allowed', 'جزئي متاح')}
                    </p>
                  ))}
                  {personForm(
                    l('Request leave', 'طلب إجازة'),
                    'LEAVE',
                    <>
                      {category}
                      {day}
                      {input('start', l('Start for partial day', 'بداية اليوم الجزئي'), 'time', '00:00')}
                      {minutes}
                      {reason}
                    </>
                  )}
                  {hr &&
                    personForm(
                      l('Adjust balance', 'تعديل الرصيد'),
                      'BALANCE',
                      <>
                        {category}
                        {day}
                        {minutes}
                        {reason}
                      </>
                    )}
                </section>
              )}
              {d.rates && (
                <section>
                  <h3>{l('Compensation', 'التعويضات')}</h3>
                  {prepare &&
                    !d.linked &&
                    p.endDate &&
                    personForm(
                      l('Former employee adjustment', 'تسوية بعد الخدمة'),
                      'OFF',
                      <>
                        {day}
                        {input('lineId', l('Finalized payslip ID', 'معرف كشف نهائي'))}
                        {select('kind', l('Type', 'النوع'), ['OFF_CREDIT', 'OFF_DEBIT', 'OFF_COMPENSATION'])}
                        {currency}
                        {input('amount', l('Amount', 'المبلغ'))}
                        {reason}
                      </>
                    )}
                  {d.rates.map((x) => (
                    <p key={x.id}>
                      {fmt(x.effective)} · {label(x.basis)} · {money(x.rate, x.currency)} +{' '}
                      {money(x.allowance, x.currency)}
                    </p>
                  ))}
                  {prepare &&
                    !d.linked &&
                    personForm(
                      l('Record agreement', 'تسجيل اتفاق'),
                      'RATE',
                      <>
                        {effective}
                        {select('basis', l('Basis', 'الأساس'), ['MONTHLY', 'HOURLY'])}
                        {currency}
                        {input('rate', l('Rate', 'المبلغ'))}
                        {input('allowance', l('Fixed monthly allowance', 'البدل الشهري'))}
                      </>
                    )}
                  {prepare &&
                    !d.linked &&
                    personForm(
                      l('Pay item for this period', 'بند للفترة المختارة'),
                      'ITEM',
                      <>
                        {select('kind', l('Type', 'النوع'), ['BONUS', 'DEDUCTION', 'DEBIT', 'CREDIT'])}
                        {currency}
                        {input('amount', l('Amount', 'المبلغ'))}
                        {input(
                          'lineId',
                          l('Earlier payslip ID for credit or debit only', 'معرف كشف سابق للتصحيح فقط'),
                          'text',
                          '',
                          true
                        )}
                        {reason}
                      </>,
                      (x) => ({ ...x, month })
                    )}
                </section>
              )}
              <section>
                <h3>{l('Requests & decisions', 'الطلبات والقرارات')}</h3>
                {d.requests.map((r) => (
                  <article key={r.id}>
                    <strong>
                      {label(r.kind)} · {label(r.state)}
                    </strong>
                    <p>
                      {fmt(r.day)} · {r.payload.category && label(r.payload.category)} {r.payload.start}{' '}
                      {r.payload.end} {r.payload.startAt && dateTime(r.payload.startAt, r.payload.zone)}{' '}
                      {r.payload.minutes != null && r.payload.minutes + l(' min', ' دقيقة')}{' '}
                      {r.payload.currency && money(r.payload.amount, r.payload.currency)}{' '}
                      {r.payload.templateId && templates?.find((x) => x[0] === r.payload.templateId)?.[1]}
                    </p>
                    <p>
                      {r.reason} · {r.actorId} {r.lineId} {r.originalId} {r.intervalId} {r.shiftId}
                    </p>
                    {r.reviewedAt && (
                      <p>
                        {r.decision} · {r.reviewerId} · {dateTime(r.reviewedAt)}
                      </p>
                    )}
                    {r.kind.startsWith('OFF_') &&
                      r.state === 'APPROVED' &&
                      (r.settled
                        ? l('Settlement recorded', 'تم تسجيل التسوية')
                        : approve &&
                          !d.linked &&
                          personForm(
                            l('Record settlement evidence', 'توثيق التسوية'),
                            'SETTLE_OFF',
                            input('reference', l('Evidence reference', 'مرجع الإثبات')),
                            (v) => ({ ...v, id: r.id })
                          ))}
                    {r.canReview &&
                      personForm(
                        l('Decide', 'قرار'),
                        'DECIDE',
                        <>
                          {select('choice', l('Decision', 'القرار'), [
                            ['yes', l('Approve', 'اعتماد')],
                            ['no', l('Reject', 'رفض')],
                          ])}
                          {reason}
                        </>,
                        (x) => ({ reason: x.reason, id: r.id, approve: x.choice === 'yes' })
                      )}
                    {r.kind === 'LEAVE' &&
                      r.state === 'APPROVED' &&
                      personForm(l('Request cancellation', 'طلب الإلغاء'), 'CANCEL', reason, (x) => ({
                        ...x,
                        originalId: r.id,
                      }))}
                  </article>
                ))}
              </section>
              {slip && payroll && (
                <section className={styles.slip} data-testid="payslip">
                  <h3>
                    {l('Private payslip', 'كشف راتب خاص')} · {slip.restaurant.name}
                  </h3>
                  <h4>
                    {slip.employee.name} · {slip.employee.number} · {slip.month} · v{slip.revision}
                  </h4>
                  {amounts(slip.amounts)}
                  <p>
                    {slip.recorded
                      ? l('Manual evidence recorded', 'تم توثيق الصرف يدوياً')
                      : l('No disbursement recorded', 'لا يوجد صرف مسجل')}
                  </p>
                  <p>
                    {l(
                      'Internal record only. Synthetic examples carry no legal or tax approval.',
                      'سجل داخلي فقط. الأمثلة التجريبية دون اعتماد قانوني أو ضريبي.'
                    )}
                  </p>
                  <div className="print:hidden">
                    {finance && <p>{slip.id}</p>}
                    <button onClick={() => window.print()}>{l('Print payslip', 'طباعة الكشف')}</button>
                    <button onClick={() => send('EXPORT', { employeeId: query.employeeId, month })}>
                      {l('CSV · minor units', 'تصدير بالوحدات الصغرى')}
                    </button>
                    {approve &&
                      !d.linked &&
                      !slip.recorded &&
                      personForm(
                        l('Record manual evidence', 'توثيق الصرف اليدوي'),
                        'RECORD',
                        input('reference', l('Evidence reference only', 'مرجع الإثبات فقط')),
                        (x) => ({ ...x, lineId: slip.id })
                      )}
                  </div>
                </section>
              )}
            </>
          )}
          {view === 'PAYROLL' && (
            <>
              <section>
                <h3>
                  {month} · {state ? label(state) : l('New period', 'فترة جديدة')}
                </h3>
                <p>
                  {l(
                    'Changes require MFA in the last ten minutes. No transfers.',
                    'التغييرات تتطلب مصادقة ثنائية خلال عشر دقائق. لا توجد تحويلات.'
                  )}
                </p>
                {prepare && !run && runButton('DRAFT', l('Start draft', 'بدء مسودة'))}
                {prepare &&
                  run &&
                  state !== 'FINALIZED' &&
                  runButton('CALCULATED', l('Calculate / reset review', 'حساب وإعادة المراجعة'))}
                {prepare &&
                  state === 'CALCULATED' &&
                  d.mine &&
                  !!calc.lines.length &&
                  !calc.errors.length &&
                  runButton('REVIEW', l('Submit for review', 'إرسال للمراجعة'))}
                {approve &&
                  d.canApprove &&
                  state === 'REVIEW' &&
                  runButton('APPROVED', l('Approve run', 'اعتماد المسير'))}
                {approve &&
                  d.isReviewer &&
                  state === 'APPROVED' &&
                  runButton('FINALIZED', l('Finalize', 'إقفال نهائي'))}
                {calc?.errors?.map((x) => (
                  <article key={x.employee.id}>
                    <button onClick={() => profile(x.employee.id)}>{x.employee.name}</button>{' '}
                    {ar ? arLabels[x.message] || 'راجع المدخلات' : x.message}
                  </article>
                ))}
                {calc?.lines?.length === 0 && <p>{l('No calculated lines', 'لا توجد بنود محسوبة')}</p>}
                {calc?.lines?.map((x) => (
                  <article key={x.employee.id}>
                    <button onClick={() => profile(x.employee.id)}>
                      {x.employee.number} · {x.employee.name}
                    </button>
                    <p>
                      {label(x.agreement.basis)} · {money(x.agreement.rate, x.amounts.currency)} ·{' '}
                      {x.amounts.covered}/{x.amounts.days} · {label(x.policy.rounding)}{' '}
                      {x.sheet && hours(x.sheet.payable) + ' + ' + hours(x.sheet.overtime)}
                    </p>
                    {amounts(x.amounts)}
                  </article>
                ))}
              </section>
              <aside>
                <h3>{l('Policy & history', 'السياسة والسجل')}</h3>
                {d.policy && (
                  <p>
                    {fmt(d.policy.effective)} · {label(d.policy.proration)} · {label(d.policy.rounding)} ·{' '}
                    {label(d.policy.unpaid)} · {d.policy.monthlyHours} h · {d.policy.overtimeBps} bp
                  </p>
                )}
                {owner &&
                  form(
                    l('Approve policy', 'اعتماد السياسة'),
                    'POLICY',
                    <>
                      {effective}
                      {select('proration', l('Proration', 'التجزئة'), ['CALENDAR', 'FULL_ONLY'])}
                      {select('rounding', l('Rounding', 'التقريب'), ['HALF_UP', 'DOWN'])}
                      {select('unpaid', l('Monthly unpaid leave', 'الإجازة غير المدفوعة للراتب الشهري'), [
                        'RETAIN',
                        'OFFSET',
                      ])}
                      {input('monthlyHours', l('Monthly hour divisor', 'مقسوم الساعات الشهري'), 'number')}
                      {input(
                        'overtimeBps',
                        l('Overtime basis points · 10000 = 1×', 'نقاط الإضافي · ١٠٠٠٠ تعادل مرة'),
                        'number'
                      )}
                      {input(
                        'retentionMonths',
                        l('Retention review after months', 'أشهر حتى مراجعة الاحتفاظ'),
                        'number'
                      )}
                    </>
                  )}
                {d.history.map((x) => (
                  <button key={x.month} onClick={() => go({ view, month: x.month })}>
                    {x.month} · {label(x.state)}
                  </button>
                ))}
                {calc?.totals?.map((x) => (
                  <article key={JSON.stringify([x.currency, x.department])}>
                    {x.department || l('Total', 'المجموع')} · {label('gross')} {money(x.gross, x.currency)} ·{' '}
                    {label('net')} {money(x.net, x.currency)}
                  </article>
                ))}
                {state === 'FINALIZED' && (
                  <button onClick={() => send('EXPORT', { month })}>
                    {l('Export · minor units', 'تصدير بالوحدات الصغرى')}
                  </button>
                )}
              </aside>
            </>
          )}
        </fieldset>
      )}
    </div>
  );
}
