'use client';
import { useState, useEffect } from 'react';
import { useLanguage } from './Language';
import s from './AgentCenter.module.css';

export const peopleRoles = {
  SCHEDULER: [
    'Workforce scheduler',
    'مخطط المناوبات',
    'Prepare weekly drafts from demand, limits and explicit availability.',
    'إعداد مسودات أسبوعية حسب الطلب والقيود والتوفر المصرح به.',
    'workforce',
  ],
  ATTENDANCE_OFFICER: [
    'Attendance officer',
    'مسؤول الحضور',
    'Review time records and request independent corrections.',
    'مراجعة السجلات وطلب تصحيح مستقل.',
    'workforce',
  ],
  LEAVE_COORDINATOR: [
    'Leave coordinator',
    'منسق الإجازات',
    'Check balances, overlaps and coverage before human decisions.',
    'فحص الأرصدة والتعارضات والتغطية قبل القرار البشري.',
    'workforce',
  ],
  HR_ADMIN: [
    'HR administrator',
    'مسؤول الموارد البشرية',
    'Review access, handoffs and renewals.',
    'مراجعة الوصول والتسليم والتجديدات.',
    'workforce',
  ],
  TRAINING: [
    'Training coordinator',
    'منسق التدريب',
    'Assign internal learning and review renewals.',
    'إسناد التدريب الداخلي ومراجعة التجديد.',
    'workforce',
  ],
  RECRUITMENT: [
    'Recruitment coordinator',
    'منسق التوظيف',
    'Track intake and suggest interview times. All hiring decisions stay with the owner.',
    'متابعة الطلبات واقتراح أوقات المقابلات. قرار التعيين للمالك فقط.',
    'workforce',
  ],
  PAYROLL_PREP: [
    'Payroll preparation',
    'إعداد الرواتب',
    'Review readiness and initiate preliminary calculations only.',
    'مراجعة الجاهزية وبدء الحسابات الأولية فقط.',
    'workforce',
  ],
};
export const peopleWords = {
  SHIFT_DRAFT: ['Create draft shift', 'إنشاء مسودة مناوبة'],
  TIME_REVIEW: ['Request correction', 'طلب تصحيح'],
  LEAVE_COVER: ['Review coverage', 'مراجعة التغطية'],
  HR_CHECK: ['Review checklist', 'مراجعة القائمة'],
  TRAIN_ASSIGN: ['Assign course', 'إسناد التدريب'],
  INTAKE_CHECK: ['Review intake', 'مراجعة الطلبات'],
  PAY_CALC: ['Calculate draft', 'حساب المسودة'],
};
const labels = {
  truncated: 'Only first 100 targets shown|عرض أول مئة هدف فقط',
  daily: 'Daily limit|الحد اليومي',
  weekly: 'Weekly limit|الحد الأسبوعي',
  regular: 'Regular week|الأسبوع العادي',
  rest: 'Minimum rest|أقل راحة',
  break: 'Minimum break|أقل استراحة',
  TARGET: 'Staffing target|هدف التغطية',
  AVAILABLE: 'Availability|التوفر',
  CHECKLIST: 'Personnel checklist|قائمة الموظف',
  COURSE: 'Training material|مادة التدريب',
  ENROL: 'Assignment|تكليف',
  VERIFY: 'Verify completion|تأكيد الإتمام',
  PROGRESS: 'Learning progress|تقدم التعلم',
  VACANCY: 'Vacancy|شاغر',
  INTAKE: 'Applicant intake|طلب توظيف',
  UPDATE: 'Application review|مراجعة الطلب',
  PURGE: 'Erase expired applications|محو الطلبات المنتهية',
  employeeId: 'Employee|الموظف',
  day: 'Day|التاريخ',
  templateId: 'Template|النموذج',
  seats: 'Minimum staff|أقل عدد',
  capacity: 'Demand units per person|وحدات الطلب للفرد',
  undesirable: 'Rotate unpopular shifts|تدوير المناوبات غير المفضلة',
  preference: 'Preference|التفضيل',
  department: 'Department|القسم',
  position: 'Position|المسمى',
  item: 'Requirement|المتطلب',
  done: 'Complete|مكتمل',
  due: 'Due|الاستحقاق',
  title: 'Title|العنوان',
  material: 'Internal text|المحتوى الداخلي',
  verify: 'Supervisor required|يلزم مشرف',
  repeat: 'Renewal days (0 for once)|أيام التجديد (صفر لمرة واحدة)',
  active: 'Active|نشط',
  assignment: 'Assignment ID|معرف التكليف',
  course: 'Course version ID|معرف إصدار المادة',
  percent: 'Progress %|التقدم ٪',
  acknowledge: 'I completed this material|أقر بإتمام هذه المادة',
  criteria: 'Approved criteria|الشروط المعتمدة',
  days: 'Retention days (1–90)|أيام الاحتفاظ (١–٩٠)',
  vacancyId: 'Vacancy ID|معرف الشاغر',
  id: 'Reference|المرجع',
  state: 'Status|الحالة',
  time: 'Interview time|وقت المقابلة',
  revision: 'Current revision (0 for new)|الإصدار الحالي (صفر للجديد)',
  required: 'Required|المطلوب',
  filled: 'Planned|المخطط',
  gaps: 'Uncovered|بلا تغطية',
  prevented: 'Blocked choices|خيارات محظورة',
  proposed: 'Proposed|مقترح',
  covered: 'Existing|الحالي',
  gap: 'Shortfall|العجز',
  history: '28-day orders|طلبات ٢٨ يوما',
  live: 'Active orders|طلبات نشطة',
  guests: 'Confirmed guests|ضيوف مؤكدون',
  peakGap: 'Advisor peak gap|عجز الذروة',
  excluded: 'Constraints|القيود',
  reason: 'Reason|السبب',
  overtime: 'Overtime warning|تنبيه إضافي',
  minutes: 'Net minutes|الدقائق الصافية',
  start: 'Start|البداية',
  end: 'End|النهاية',
  startAt: 'Recorded in UTC|الدخول العالمي',
  endAt: 'Recorded out UTC|الخروج العالمي',
  version: 'Version|الإصدار',
  shift: 'Shift|المناوبة',
  zone: 'Zone|المنطقة',
  exceptions: 'Exceptions|الاستثناءات',
  pending: 'Pending|معلق',
  missingSheets: 'Missing sheets|كشوف ناقصة',
  flags: 'Observations|ملاحظات',
  approved: 'Approved|معتمد',
  cancelled: 'Cancelled|ملغى',
  valid: 'Current evidence|أدلة سارية',
  sufficient: 'Sufficient balance|رصيد كاف',
  concurrent: 'Department overlaps|تداخل القسم',
  conflicts: 'Shift conflicts|تعارضات المناوبات',
  startDate: 'Employment start|بدء العمل',
  endDate: 'End date|نهاية العمل',
  deadlines: 'Deadlines|المواعيد',
  departments: 'Departments|الأقسام',
  complete: 'Completed|مكتمل',
  overdue: 'Overdue|متأخر',
  progress: 'Progress revision|إصدار التقدم',
  missing: 'Missing information|بيانات ناقصة',
  interviews: 'Interviews|المقابلات',
  handoffs: 'Handoffs|تسليم',
  followUp: 'Follow-up|متابعة',
  proposal: 'Suggested date|موعد مقترح',
  ready: 'Ready|جاهز',
  employees: 'Employees|الموظفون',
  missingTerms: 'Missing terms|شروط ناقصة',
  allocations: 'Reviewed allocations differing from clock totals|توزيعات معتمدة تختلف عن إجمالي الحضور',
  discrepancies: 'Hours to verify|ساعات للمراجعة',
  openClocks: 'Open clocks|سجلات مفتوحة',
  currencyErrors: 'Currency conflicts|تعارض العملات',
  adjustments: 'Adjustments|التسويات',
  policy: 'Policy|السياسة',
  closedMonth: 'Past month|شهر سابق',
  paid: 'Paid|مدفوع',
  unpaid: 'Unpaid|غير مدفوع',
  target: 'Target ID|معرف الهدف',
  forecast: 'Advisor weekly forecast|توقع المستشار الأسبوعي',
  peak: 'Peak|الذروة',
  kind: 'Type|النوع',
  originalId: 'Original|الأصل',
  NO: 'Unavailable|غير متاح',
  YES: 'Available|متاح',
  PREFER: 'Preferred|مفضل',
  AVOID: 'Avoid|تجنب',
  ONBOARD: 'Onboarding|التهيئة',
  OFFBOARD: 'Offboarding|إنهاء الإجراءات',
  DOCUMENT: 'Document|وثيقة',
  AGREEMENT: 'Agreement|اتفاق',
  ACCESS: 'Access review|مراجعة الوصول',
  HANDOFF: 'Handoff|تسليم',
  INCOMPLETE: 'Incomplete|غير مكتمل',
  NEW: 'New|جديد',
  RENEW: 'Renew|تجديد',
  STUDY: 'Learning|قيد التعلم',
  MISSING: 'Request missing details internally|طلب معلومات داخليا',
  REVIEW: 'Review|مراجعة',
  INTERVIEW: 'Interview|مقابلة',
  HIRED: 'Record human hire|تسجيل قرار تعيين بشري',
  CLOSED: 'Closed|مغلق',
  ERASE: 'Erase|محو',
  LEAVE: 'Leave|إجازة',
  CANCEL: 'Cancellation|إلغاء',
  DST: 'Clock change|تغيير الساعة',
  ZONE: 'Zone change|تغيير المنطقة',
  PAST: 'Already started|بدأت',
  DURATION: 'Duration or break|المدة أو الاستراحة',
  LOCKED: 'Locked|مغلق',
  EMPLOYMENT: 'Employment dates|تواريخ العمل',
  AWAY: 'Leave or absence|إجازة أو غياب',
  REST: 'Overlap or rest|تعارض أو راحة',
  UNAVAILABLE: 'No availability|لا توفر',
  LIMIT: 'Limit|الحد',
  SHORT: 'Insufficient eligible staff|نقص الموظفين المتاحين',
  CAPACITY: 'Proposal limit|حد المقترحات',
  OPEN_CLOCK: 'No clock-out|خروج غير مسجل',
  BREAK: 'Open break|استراحة مفتوحة',
  INVALID: 'Inconsistent|غير متسق',
  OVERLAP: 'Overlap|تداخل',
  DUPLICATE: 'Duplicate|مكرر',
  UNPLANNED: 'Unplanned|غير مخطط',
  LATE: 'Late start|بدء متأخر',
  EARLY: 'Early finish|انتهاء مبكر',
  EXTRA: 'Potential overtime|إضافي محتمل',
  PENDING: 'Pending|معلق',
  NO_IN: 'No clock-in|دخول غير مسجل',
  DRAFT: 'Draft|مسودة',
  CALCULATED: 'Calculated|محسوب',
  FINALIZED: 'Finalized|نهائي',
  APPROVED: 'Approved|معتمد',
};
const word = (t, k) => (Object.hasOwn(labels, k) ? t(...labels[k].split('|')) : k);
const limits = ['daily', 'weekly', 'regular', 'rest', 'break'];
export const terms = (f, a) => ({
  scope: a.kind,
  month: f.month,
  week: f.week,
  brief: !!f.brief,
  staff: !!f.staff,
  ...(a.kind === 'SCHEDULER' ? { limits: Object.fromEntries(limits.map((k) => [k, +f[k]])) } : {}),
});
export function PeopleMandate({ t, a }) {
  const p = a.policy.people;
  return (
    <fieldset>
      <legend>{t('Workforce mandate', 'تفويض الموارد البشرية')}</legend>
      <div className={s.fields}>
        <label>
          {t('Review month', 'شهر المراجعة')}
          <input type="month" name="month" defaultValue={p?.month} required />
        </label>
        <label>
          {t('First day of planning week', 'بداية أسبوع التخطيط')}
          <input type="date" name="week" defaultValue={p?.week} required />
        </label>
        {a.kind === 'SCHEDULER' &&
          limits.map((k) => (
            <label key={k}>
              {word(t, k)} · {t('minutes', 'دقائق')}
              <input type="number" name={k} required min={k === 'break' ? 0 : 1} defaultValue={p?.limits[k]} />
            </label>
          ))}
      </div>
      {['staff', ...(a.kind === 'RECRUITMENT' ? [] : ['brief'])].map((k) => (
        <label key={k}>
          <input type="checkbox" name={k} defaultChecked={p?.[k]} />{' '}
          {k === 'staff'
            ? t('Share with authorized staff', 'مشاركة مع المخولين')
            : t('Include totals in executive briefing', 'تضمين الإجماليات في الموجز التنفيذي')}
        </label>
      ))}
      <label>
        <input type="checkbox" required />{' '}
        {t('Authorize this service and its required sources', 'تفويض الخدمة والمصادر المطلوبة')}
      </label>
    </fieldset>
  );
}
function Facts({ t, row }) {
  return (
    <span style={{ display: 'block' }}>
      {Object.entries(row || {}).map(([k, v]) =>
        v != null && !['evidence', 'starts', 'ends', 'action'].includes(k) ? (
          <span key={k}>
            <b>{word(t, k)}</b>{' '}
            {typeof v === 'boolean' ? (
              v ? (
                t('Yes', 'نعم')
              ) : (
                t('No', 'لا')
              )
            ) : typeof v === 'object' ? (
              Array.isArray(v) ? (
                v.map((x, i) => (typeof x === 'string' ? word(t, x) + ' ' : <Facts key={i} row={x} t={t} />))
              ) : (
                <Facts row={v} t={t} />
              )
            ) : (
              <bdi>{word(t, String(v))}</bdi>
            )}{' '}
            ·{' '}
          </span>
        ) : null
      )}
    </span>
  );
}
export function PeopleReport({ r, t }) {
  return (
    <section>
      <h3>
        {t(...peopleRoles[r.source])} · {r.source === 'SCHEDULER' ? r.week : r.month}
      </h3>
      <Facts row={r.facts} t={t} />
      {r.periods && (
        <>
          <p>
            {t(
              'Draft coverage only. Sparse demand history can understate need.',
              'تغطية مسودة فقط. قد يقلل نقص البيانات تقدير الحاجة.'
            )}
          </p>
          <Facts row={r.advisor} t={t} />
          {!r.periods.length && t('No active targets', 'لا أهداف نشطة')}
          {r.periods.map((x) => (
            <Facts key={x.target} t={t} row={x} />
          ))}
        </>
      )}
      {r.rows.length > 0 && (
        <details>
          <summary>
            {t('Evidence', 'الأدلة')} · {r.rows.length} / 100
          </summary>
          {r.rows.map((x, i) => (
            <Facts row={x} t={t} key={i} />
          ))}
        </details>
      )}
    </section>
  );
}
export function PeopleDecision({
  x,
  t,
  send,
  label,
  words = peopleWords,
  action = 'PEOPLE_REVIEW',
  Evidence = Facts,
}) {
  const open = x.state === 'OPEN';
  const correction = x.type === 'TIME_REVIEW';
  return (
    <article className={s.decision}>
      <strong>
        {t(...words[x.type])} · {label(x.state)}
      </strong>
      <Evidence row={x.detail} t={t} />
      {x.reviewer && (
        <p>
          {x.reviewer} · {x.decided}
        </p>
      )}
      {x.note && <p>{x.note}</p>}
      {open && !x.readOnly ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)),
              decision = e.nativeEvent.submitter.value;
            const { note, ...input } = f;
            send({
              action,
              op: 'DECIDE',
              id: x.id,
              note,
              decision,
              ...(correction && decision === 'ACCEPTED' ? { correction: input } : {}),
            });
          }}
        >
          {correction && (
            <fieldset className={s.fields}>
              <legend>
                {t('Verified local times for independent approval', 'الأوقات المحلية المؤكدة لاعتماد مستقل')}
              </legend>
              {['start', 'end', 'minutes', 'reason'].map((k) => (
                <label key={k}>
                  {k === 'minutes' ? t('Break minutes', 'دقائق الاستراحة') : word(t, k)}
                  <input name={k} type={k === 'reason' ? 'text' : k === 'minutes' ? 'number' : 'time'} required />
                </label>
              ))}
            </fieldset>
          )}
          <label>
            {t('Review note · omit personal information', 'ملاحظة بدون معلومات شخصية')}
            <input name="note" maxLength={240} />
          </label>
          <button value="ACCEPTED" className={s.primary}>
            {['HR_CHECK', 'LEAVE_COVER', 'INTAKE_CHECK'].includes(x.type)
              ? t('Accept follow-up only', 'قبول المتابعة فقط')
              : t(...words[x.type])}
          </button>
          <button formNoValidate value="MODIFIED">
            {t('Record revised plan only', 'تسجيل خطة معدلة فقط')}
          </button>
          <button formNoValidate value="OBSOLETE">
            {t('Obsolete', 'غير صالح')}
          </button>
          <button formNoValidate value="REJECTED">
            {t('Reject', 'رفض')}
          </button>
        </form>
      ) : (
        !x.closed &&
        !x.readOnly &&
        ['ACCEPTED', 'MODIFIED'].includes(x.state) && (
          <button onClick={() => send({ action, op: 'CLOSE', id: x.id })}>
            {t('Close follow-up', 'إغلاق المتابعة')}
          </button>
        )
      )}
    </article>
  );
}
const forms = {
  TARGET: 'day templateId department position seats capacity undesirable',
  AVAILABLE: 'employeeId day templateId preference',
  CHECKLIST: 'employeeId item due done',
  COURSE: 'title position material repeat verify active',
  ENROL: 'employeeId course due',
  PROGRESS: 'assignment percent acknowledge',
  VERIFY: 'assignment',
  VACANCY: 'title criteria active',
  INTAKE: 'vacancyId days',
  UPDATE: 'id state day time',
  PURGE: '',
};
const options = {
  preference: ['YES', 'NO', 'PREFER', 'AVOID'],
  item: ['ONBOARD', 'OFFBOARD', 'DOCUMENT', 'AGREEMENT', 'ACCESS', 'HANDOFF'],
};
function Entry({ kind, t, data, send }) {
  const intake = ['INTAKE', 'UPDATE', 'PURGE'].includes(kind);
  const fields = (forms[kind] ? forms[kind].split(' ') : []).concat(
    ['INTAKE', 'PURGE', 'VERIFY'].includes(kind) ? [] : ['revision']
  );
  const checks = ['active', 'acknowledge', 'done', 'verify', 'undesirable'];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        for (const key of fields) if (checks.includes(key)) f[key] = !!f[key];
        if (kind === 'VERIFY') f.revision = 0;
        if (kind === 'UPDATE' && f.state !== 'INTERVIEW') {
          delete f.time;
          delete f.day;
        }
        send({
          action: 'PEOPLE',
          kind: intake ? 'INTAKE' : kind,
          ...(intake ? { op: kind === 'INTAKE' ? 'ADD' : kind } : {}),
          ...f,
        });
      }}
    >
      {intake && (
        <p>
          {t(
            'Use the generated reference only. No contact details, documents or messages.',
            'استخدم المرجع المولد فقط. لا بيانات اتصال أو وثائق أو رسائل.'
          )}
        </p>
      )}
      <div className={s.fields}>
        {fields.map((k) => {
          const list =
            k === 'state'
              ? ['MISSING', 'REVIEW', 'INTERVIEW', ...(data.owner ? ['HIRED'] : []), 'HANDOFF', 'CLOSED', 'ERASE']
              : k === 'item' && !data.owner
                ? options.item.filter((item) => !['DOCUMENT', 'AGREEMENT'].includes(item))
                : options[k];
          const type = ['day', 'due'].includes(k)
            ? 'date'
            : checks.includes(k)
              ? 'checkbox'
              : ['revision', 'days', 'repeat', 'percent', 'capacity', 'seats'].includes(k)
                ? 'number'
                : k === 'time'
                  ? 'time'
                  : 'text';
          return (
            <label key={k}>
              {word(t, k)}
              {list ? (
                <select name={k} required defaultValue="">
                  <option disabled value="">
                    —
                  </option>
                  {list.map((v) => (
                    <option key={v} value={v}>
                      {word(t, v)}
                    </option>
                  ))}
                </select>
              ) : k === 'templateId' ? (
                <select required name={k}>
                  {data.templates.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {v.start}–{v.end}
                    </option>
                  ))}
                </select>
              ) : ['criteria', 'material'].includes(k) ? (
                <textarea required rows={5} name={k} />
              ) : (
                <input
                  name={k}
                  type={type}
                  min={type === 'number' ? 0 : undefined}
                  required={type !== 'checkbox' && !(kind === 'UPDATE' && ['time', 'day'].includes(k))}
                  defaultValue={
                    k === 'revision' ? 0 : k === 'employeeId' && kind === 'AVAILABLE' ? data.me || '' : undefined
                  }
                  list={k === 'employeeId' ? 'people-staff' : undefined}
                />
              )}
            </label>
          );
        })}
      </div>
      <button className={s.primary}>{word(t, kind)}</button>
    </form>
  );
}
const states = {
  OPEN: ['Open', 'مفتوح'],
  ACCEPTED: ['Accepted', 'مقبول'],
  MODIFIED: ['Revised', 'معدل'],
  OBSOLETE: ['Obsolete', 'منتهي'],
  REJECTED: ['Rejected', 'مرفوض'],
};
export default function PeopleDesk({ slug }) {
  const ar = useLanguage() === 'ar',
    t = (e, a) => (ar ? a : e);
  const [page, setPage] = useState(0),
    [view, select] = useState(''),
    [data, set] = useState(null),
    [refresh, reload] = useState(0),
    [message, tell] = useState(''),
    [busy, wait] = useState(false);
  const url = '/api/restaurant-admin/workforce?restaurantSlug=' + encodeURIComponent(slug);
  useEffect(() => {
    if (!view) return;
    let alive = true;
    fetch(url + '&view=' + view + '&page=' + page, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const body = await res.json();
        if (alive) set(body.data);
      })
      .catch(() => {
        if (alive) {
          set(null);
          tell('error');
        }
      });
    return () => {
      alive = false;
    };
  }, [url, view, page, refresh]);
  function show(v, n = 0) {
    tell('');
    set(null);
    select(v);
    setPage(n);
    reload((x) => x + 1);
  }
  async function send(body) {
    wait(true);
    try {
      const result = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!result.ok) throw Error();
      show(view);
      tell('ok');
    } catch {
      set(null);
      tell('error');
    } finally {
      wait(false);
    }
  }
  const hr = data?.hr,
    owner = data?.owner,
    me = data?.me;
  const kinds = [
    ...(owner ? ['TARGET', 'COURSE', 'VACANCY'] : []),
    ...(me || data?.schedule ? ['AVAILABLE'] : []),
    ...(me ? ['PROGRESS'] : []),
    ...(hr ? ['CHECKLIST', 'ENROL', 'VERIFY', 'INTAKE', 'UPDATE', 'PURGE'] : []),
  ];
  return (
    <section data-people className={s.center} dir={ar ? 'rtl' : 'ltr'}>
      <h2>{t('Workforce administration', 'إدارة القوى العاملة')}</h2>
      <button aria-pressed={view === 'PEOPLE'} onClick={() => show('PEOPLE')}>
        {t('People & training', 'الموظفون والتدريب')}
      </button>
      <button aria-pressed={view === 'AGENTS'} onClick={() => show('AGENTS')}>
        {t('Shared reviews', 'المراجعات المشتركة')}
      </button>
      <p role="status">
        {message === 'ok'
          ? t('Saved', 'تم الحفظ')
          : message === 'error'
            ? t(
                'Check access, MFA, evidence and revision. Reload to retry.',
                'راجع الوصول والمصادقة والأدلة والإصدار وأعد التحميل.'
              )
            : null}
      </p>
      {data && (
        <fieldset disabled={busy}>
          {data.records && (
            <>
              <p>
                {data.zone} · {data.today} ·{' '}
                {t('Use the current revision to update a record.', 'استخدم الإصدار الحالي لتحديث السجل.')}
              </p>
              <datalist id="people-staff">
                {data.staff.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.number} · {e.position} · {e.department}
                  </option>
                ))}
              </datalist>
              {kinds.map((k) => (
                <details key={k}>
                  <summary>{word(t, k)}</summary>
                  <Entry {...{ kind: k, data, t, send }} />
                </details>
              ))}
              {data.materials.map((m) => (
                <article key={m.id}>
                  <h3>
                    {m.data.title} · v{m.revision}
                  </h3>
                  <bdi>{m.id}</bdi>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{m.data.material}</p>
                </article>
              ))}
              {hr &&
                data.candidates.map((c) => (
                  <article key={c.id} className={s.decision}>
                    <Facts t={t} row={{ id: c.id, vacancyId: c.vacancyId, state: c.state, revision: c.revision }} />
                    <p>
                      {c.interviewAt} · {t('Expires', 'ينتهي')} {c.retainUntil}
                    </p>
                  </article>
                ))}
              {data.records.map((v) => (
                <article key={v.id} className={s.decision}>
                  <strong>
                    {word(t, v.kind)} · v{v.revision}
                  </strong>{' '}
                  <bdi>{v.id}</bdi>
                  <Facts row={v.data} t={t} />
                </article>
              ))}
            </>
          )}
          {data.jobs?.length === 0 && <p>{t('No shared reports here.', 'لا تقارير مشتركة هنا.')}</p>}
          {data.jobs?.map((j) => (
            <article key={j.id}>
              <p>
                {j.finished} · v{j.revision} · {j.id}
              </p>
              <PeopleReport r={j.output} t={t} />
              {data.actions
                .filter((x) => x.taskId === j.id)
                .map((x) => (
                  <PeopleDecision key={x.id} {...{ x, t, send }} label={(k) => t(...states[k])} />
                ))}
            </article>
          ))}
          <button disabled={!page} onClick={() => show(view, page - 1)}>
            {t('Previous', 'السابق')}
          </button>
          <button onClick={() => show(view, page + 1)}>{t('Next', 'التالي')}</button>
        </fieldset>
      )}
    </section>
  );
}
