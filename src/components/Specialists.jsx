'use client';
import { useState } from 'react';
import { useLanguage } from './Language';
import { useDesk, Feedback } from './GuideLibrary';
import { recordTypes, fields, managerTypes, specialistRoles } from '../lib/specialist-contract';
import s from './AgentCenter.module.css';
import css from './Specialists.module.css';

const ar = {
  threshold: 'حد التحقيق',
  menuReady: 'توفر الصنف',
  stockConsistent: 'اتساق المخزون',
  batchLoad: 'الحصص المطلوبة',
  ADD: 'إضافة',
  REMOVE: 'إزالة',
  category: 'الفئة',
  manufacturer: 'مرجع المصنّع',
  manual: 'مرجع الدليل',
  last: 'آخر صيانة',
  interval: 'الفاصل بالأيام',
  warranty: 'نهاية الضمان',
  contract: 'نهاية العقد',
  equipment: 'المعدات',
  since: 'منذ',
  severity: 'الخطورة',
  fault: 'العطل',
  completed: 'الإنجاز',
  costMinor: 'التكلفة بالوحدات الصغرى',
  currency: 'العملة',
  qualified: 'مرجع المختص',
  release: 'مرجع إذن العودة',
  menu: 'الصنف',
  start: 'ساعة البداية',
  end: 'ساعة النهاية',
  batchYield: 'حصص الدفعة',
  portion: 'حجم الحصة',
  yieldPercent: 'المردود ٪',
  capacity: 'السعة بالحصص',
  leadMinutes: 'مدة الإعداد بالدقائق',
  sharePercent: 'حصة الطلب ٪',
  historyDays: 'أيام التحليل',
  minimumDays: 'أدنى عدد أيام بيع',
  day: 'اليوم',
  planned: 'المخطط',
  prepared: 'المحضّر',
  served: 'المقدّم',
  standardPortion: 'الحصة القياسية',
  actualPortion: 'الحصة الفعلية',
  item: 'المادة',
  lot: 'التشغيلة',
  expiry: 'الانتهاء',
  checked: 'تاريخ الفحص',
  policy: 'مرجع السياسة',
  procedure: 'مرجع الإجراء',
  effective: 'بدء السريان',
  until: 'حتى',
  everyDays: 'التكرار بالأيام',
  minimumC: 'أدنى حرارة °م',
  maximumC: 'أقصى حرارة °م',
  priority: 'الأولوية',
  rule: 'السياسة',
  outcome: 'النتيجة',
  readingC: 'الحرارة °م',
  trace: 'مرجع التتبع',
  check: 'الفحص',
  due: 'الاستحقاق',
  reminder: 'التذكير قبل أيام',
  responsible: 'رمز المسؤول',
  duty: 'الالتزام',
  reviewed: 'تاريخ المراجعة',
  validUntil: 'ساري حتى',
  result: 'النتيجة',
  utility: 'المرفق',
  meter: 'رمز العداد',
  invoice: 'مرجع الفاتورة',
  from: 'من',
  to: 'إلى',
  unit: 'الوحدة',
  opening: 'البداية',
  closing: 'النهاية',
  mode: 'نوع القراءة',
  maximum: 'حد الالتفاف',
  hours: 'ساعات التشغيل',
  tariffRef: 'مرجع التعرفة',
  rateMinor: 'سعر الوحدة الصغرى',
  expenseMinor: 'المصروف بالوحدة الصغرى',
  season: 'الموسم',
  alertPercent: 'حد التنبيه ٪',
  scenarioPercent: 'افتراض التخفيض ٪',
  cashMinor: 'الفرق النقدي بالوحدة الصغرى',
  stockMicros: 'الفرق بأجزاء المليون',
  repeat: 'التكرار',
  OVEN: 'فرن',
  COLD: 'تبريد',
  PREP: 'تحضير',
  WASH: 'تنظيف',
  OTHER: 'أخرى',
  STOP: 'توقف',
  REVIEW: 'مراجعة',
  TEMPERATURE: 'حرارة',
  CLEANING: 'تنظيف',
  STORAGE: 'تخزين',
  EXPIRY: 'صلاحية',
  TRACE: 'تتبّع',
  TRAINING: 'تدريب',
  INSPECTION: 'تفتيش',
  URGENT: 'عاجل',
  EXCEPTION: 'استثناء',
  RECORDED: 'مسجل',
  HOLD: 'إيقاف',
  LICENSE: 'ترخيص',
  PERMIT: 'تصريح',
  CERTIFICATE: 'شهادة',
  INSURANCE: 'تأمين',
  EQUIPMENT: 'معدات',
  STAFF_CERT: 'شهادات الموظفين',
  VERIFIED: 'تمت المراجعة',
  INCOMPLETE: 'غير مكتمل',
  ELECTRICITY: 'كهرباء',
  WATER: 'ماء',
  GAS: 'غاز',
  NORMAL: 'عادي',
  RESET: 'إعادة ضبط',
  ROLLOVER: 'التفاف',
  ref: 'المرجع',
  code: 'الرمز',
  days: 'أيام بيع',
  confirmedGuests: 'ضيوف مؤكدون',
  estimatedFromGuests: 'تقدير من الحجوزات',
  historical: 'متوسط تاريخي',
  suggested: 'حصص مقترحة',
  prepareAt: 'وقت التحضير',
  ingredients: 'المكونات',
  required: 'المطلوب',
  combined: 'الإجمالي',
  stock: 'المخزون',
  incoming: 'الوارد',
  shortage: 'العجز',
  equipmentReady: 'توفر المعدات',
  occurrences: 'التكرارات',
  measuredMicros: 'الكمية بأجزاء المليون',
  postedMinor: 'القيمة المرحلة بالوحدة الصغرى',
  expectedMicros: 'المتوقع بأجزاء المليون',
  consumedMicros: 'المستهلك بأجزاء المليون',
  varianceMicros: 'الفرق بأجزاء المليون',
  surplus: 'الفائض',
  yieldVariance: 'فرق المردود',
  portionVariance: 'فرق الحصة',
  accuracyPercent: 'الدقة ٪',
  serviceDue: 'استحقاق الصيانة',
  faults: 'الأعطال',
  downtimeDays: 'أيام التوقف',
  overdue: 'متأخر',
  missed: 'الفائت',
  reviewRecorded: 'سُجلت المراجعة',
  document: 'المستند',
  nextDue: 'الاستحقاق القادم',
  consumption: 'الاستهلاك',
  changePercent: 'التغير ٪',
  perHour: 'لكل ساعة',
  costDeltaMinor: 'فرق التكلفة بالوحدة الصغرى',
  assumedPercent: 'النسبة المفترضة',
  hypotheticalMinor: 'وفر افتراضي بالوحدة الصغرى',
  delta: 'الفرق',
  BLOCKED: 'متعذر',
  SHORTAGE: 'عجز',
  RECURRING: 'متكرر',
  MISSING: 'ناقص',
  CHECK: 'تحقق',
  OBSERVED: 'مرصود',
  VERIFY: 'تحقق',
  DUE: 'مستحق',
  EXPIRED: 'منتهي',
  UPCOMING: 'قادم',
  BASELINE: 'خط أساس',
  PENDING: 'بانتظار المراجعة',
  APPROVED: 'معتمد',
  ACCEPTED: 'مقبول',
  REJECTED: 'مرفوض',
  FOLLOWED: 'تمت المتابعة',
  CONFIRMED: 'مؤكد',
  DISMISSED: 'مستبعد',
  VARIANCE: 'تفاوت',
  WASTE: 'هدر',
  SPOILAGE: 'تلف',
  DAMAGE: 'ضرر',
  YIELD: 'مردود',
  COUNT: 'جرد',
  CASH: 'نقد',
  CONSUMPTION: 'استهلاك',
  CANCELLATION: 'إلغاء',
  REVERSAL: 'استرجاع',
  UNMATCHED: 'غير مطابق',
  INVOICE: 'فاتورة',
  RECEIVING: 'استلام',
};
const word = (k, t) =>
  t(k.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' '), Object.hasOwn(ar, k) ? ar[k] : k);
const title = (k, t) => t(...recordTypes[k].slice(1));
const endpoint = (slug) =>
  '/api/restaurant-admin/service?section=SPECIALISTS&restaurantSlug=' + encodeURIComponent(slug);
function Evidence({ row, t }) {
  return (
    <dl className={css.grid}>
      {Object.entries(row).map(([k, v]) => (
        <div key={k}>
          <dt>{word(k, t)}</dt>
          <dd>
            {Array.isArray(v) ? (
              v.map((x, i) => <Evidence key={i} row={x} t={t} />)
            ) : v == null ? (
              '—'
            ) : typeof v === 'boolean' ? (
              v ? (
                t('Yes', 'نعم')
              ) : (
                t('No', 'لا')
              )
            ) : (
              <bdi>
                {['priority', 'category', 'severity', 'utility', 'result', 'outcome', 'mode'].includes(k)
                  ? word(String(v), t)
                  : String(v)}
              </bdi>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Reference({ t, name = 'evidence', value }) {
  return (
    <label>
      {name === 'code' ? t('Record code', 'رمز السجل') : t('Review evidence reference', 'مرجع دليل المراجعة')}
      <input
        required
        name={name}
        pattern="[A-Z0-9][A-Z0-9_\-]{0,47}"
        dir="ltr"
        defaultValue={value}
        readOnly={!!value}
      />
    </label>
  );
}
function Editor({ data, t, category, entry, send }) {
  const spec = fields[category];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const values = Object.fromEntries(
          Object.entries(spec).map(([k, type]) => {
            const v = f.get(k);
            return [
              k,
              v === ''
                ? null
                : Array.isArray(type) ||
                    ['ref', 'currency', 'date', 'menu', 'item'].includes(type) ||
                    Object.hasOwn(recordTypes, type)
                  ? v
                  : Number(v),
            ];
          })
        );
        send({ op: 'RECORD', category, code: f.get('code'), revision: entry?.revision || 0, data: values });
      }}
    >
      <Reference name="code" t={t} value={entry?.code || (category === 'LIMITS' ? 'LOSS' : undefined)} />
      <div className={css.grid}>
        {Object.entries(spec).map(([k, type]) => {
          const choices = Array.isArray(type)
            ? type.map((id) => ({ id, name: word(id, t) }))
            : data[type] ||
              (Object.hasOwn(recordTypes, type) ? data.links.filter((x) => x.category === type) : null);
          const props = { name: k, defaultValue: entry?.data?.[k] ?? '', required: !String(type).endsWith('?') };
          return (
            <label key={k}>
              {word(k, t)} {props.required ? '*' : ''}
              {choices ? (
                <select {...props}>
                  <option value="">—</option>
                  {choices.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name || x.code}
                    </option>
                  ))}
                </select>
              ) : ['ref', 'currency'].includes(type) ? (
                <input {...props} maxLength={type === 'currency' ? 3 : 48} dir="ltr" />
              ) : (
                <input
                  {...props}
                  type={type === 'date' ? 'date' : 'number'}
                  step={type === 'temperature?' ? 'any' : undefined}
                />
              )}
            </label>
          );
        })}
      </div>
      <button className={s.primary}>{t('Record evidence', 'تسجيل الدليل')}</button>
    </form>
  );
}
function Register({ slug, t }) {
  const [page, turn] = useState(0),
    [edit, set] = useState(null);
  const status = useDesk(endpoint(slug) + '&page=' + page),
    { data } = status;
  async function send(body) {
    if (await status.send({ action: 'SPECIALIST', ...body })) {
      set(null);
      turn(0);
    }
  }
  if (!data) return <Feedback t={t} status={status} />;
  const kinds = Object.keys(fields).filter(
    (k) =>
      data.allowed.includes(recordTypes[k][0]) &&
      (data.owner ? !['SERVICE', 'CORRECT'].includes(k) : managerTypes.includes(k))
  );
  const category = edit?.category || kinds[0];
  return (
    <fieldset disabled={status.busy}>
      <Feedback t={t} status={status} />
      <p>
        {data.today} · {data.zone} ·{' '}
        {t(
          'Use internal codes A–Z, 0–9, _ and -. Keep credentials and personal data out. Use minor currency units, whole portions and local dates.',
          'استخدم رموزاً داخلية A–Z و0–9 و_ و- دون بيانات شخصية أو كلمات سر. استخدم وحدات نقدية صغرى وحصصاً كاملة وتواريخ محلية.'
        )}
      </p>
      <strong>
        {t(
          'Escalate faults and safety exceptions immediately to qualified staff. Reviews never lift holds.',
          'صعّد الأعطال واستثناءات السلامة فوراً للمختصين. المراجعة لا ترفع الإيقاف.'
        )}
      </strong>
      {data.owner && (
        <details>
          <summary>{t('Manager assignments', 'تكليفات المديرين')}</summary>
          <p>
            {t(
              'Allows assignment for follow-up. Maintenance and safety also allow register access, observations and completion submissions for independent review.',
              'يتيح التكليف بالمتابعة. تتيح الصيانة والسلامة أيضاً الاطلاع والتسجيل ورفع الإنجاز لمراجعة مستقلة.'
            )}
          </p>
          {data.users
            .filter((u) => u.role === 'MANAGER')
            .map((u) => (
              <details key={u.id}>
                <summary>{u.name}</summary>
                {data.allowed.map((kind) => {
                  const g = data.grants.find((x) => x.kind === kind && x.userId === u.id);
                  return (
                    <button
                      key={kind}
                      aria-pressed={!!g?.enabled}
                      onClick={() =>
                        send({ op: 'ASSIGN', userId: u.id, kind, enabled: !g?.enabled, revision: g?.revision || 0 })
                      }
                    >
                      {t(...specialistRoles[kind])} · {g?.enabled ? t('Revoke', 'إلغاء') : t('Assign', 'تكليف')}
                    </button>
                  );
                })}
              </details>
            ))}
        </details>
      )}
      {category ? (
        <>
          <label>
            {t('Record type', 'نوع السجل')}
            <select value={category} onChange={(e) => set({ category: e.target.value })}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {title(k, t)}
                </option>
              ))}
            </select>
          </label>
          {edit?.id && <button onClick={() => set(null)}>{t('Cancel revision', 'إلغاء التعديل')}</button>}
          <Editor {...{ t, category, data, send, entry: edit }} key={edit?.id || category} />
        </>
      ) : (
        <p>{t('No assigned register', 'لا سجل مكلّف به')}</p>
      )}
      <h3>{t('Evidence history', 'سجل الأدلة')}</h3>
      {data.entries.map((x) => (
        <details key={x.id}>
          <summary>
            {x.code} · {title(x.category, t)} · v{x.revision} · {word(x.state, t)}
          </summary>
          <small>
            <bdi>
              {x.id} · {x.createdAt}
            </bdi>
          </small>
          <Evidence row={x.data} t={t} />
          {data.owner &&
            (x.state === 'PENDING' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send({
                    op: 'REVIEW',
                    id: x.id,
                    approve: e.nativeEvent.submitter.value === 'yes',
                    evidence: new FormData(e.currentTarget).get('evidence'),
                  });
                }}
              >
                <Reference t={t} />
                <button value="yes">{t('Approve record', 'اعتماد السجل')}</button>
                <button value="no">{t('Reject', 'رفض')}</button>
              </form>
            ) : (
              !['EQUIPMENT', 'FAULT', 'SERVICE', 'CORRECT', 'CHECK'].includes(x.category) && (
                <button onClick={() => set(x)}>{t('Draft revision', 'تعديل')}</button>
              )
            ))}
        </details>
      ))}
      <button disabled={!page} onClick={() => turn(page - 1)}>
        {t('Previous', 'السابق')}
      </button>
      <button disabled={data.entries.length < 50} onClick={() => turn(page + 1)}>
        {t('Next', 'التالي')}
      </button>
    </fieldset>
  );
}
export function SpecialRegister({ slug }) {
  const [open, toggle] = useState(false),
    ar = useLanguage() === 'ar',
    t = (a, b) => (ar ? b : a);
  return (
    <details
      className={s.center}
      dir={ar ? 'rtl' : 'ltr'}
      data-register=""
      onToggle={(e) => {
        if (e.target === e.currentTarget) toggle(e.currentTarget.open);
      }}
    >
      <summary>{t('Specialist registers & approvals', 'سجلات المختصين والاعتمادات')}</summary>
      {open && <Register {...{ slug, t }} />}
    </details>
  );
}
const guidance = {
  PRODUCTION: [
    'Draft for tomorrow. Check stock and capacity before adopting. Estimated portions use the larger of historical demand and guest share.',
    'مسودة الغد. تحقق من المخزون والسعة قبل الاعتماد. التقدير هو الأكبر بين الطلب التاريخي وحصة الحجوزات.',
  ],
  WASTE: [
    'Verify lots physically. Isolate questionable stock. Compare surplus with recorded waste before reducing batches or revising purchases.',
    'تحقق فعلياً من التشغيلات واعزل المخزون المشكوك فيه. قارن الفائض بالهدر المسجل قبل تخفيض الدفعات أو تعديل المشتريات.',
  ],
  MAINTENANCE: [
    'Internal service request. Refer faults to qualified staff. Require documented release before return.',
    'طلب صيانة داخلي. أحِل الأعطال للمختصين واشترط إذن عودة موثقاً.',
  ],
  SAFETY: [
    'Escalate exceptions to a qualified person immediately. Keep holds in place. No safety clearance.',
    'صعّد الاستثناءات فوراً لمختص وأبقِ الإيقاف سارياً. ليست موافقة سلامة.',
  ],
  COMPLIANCE: [
    'Check owner-entered deadlines and renew evidence with a qualified reviewer. No legal certification.',
    'راجع المواعيد المسجلة من المالك وجدّد الأدلة مع مختص. لا تمثل اعتماداً قانونياً.',
  ],
  ENERGY: [
    'Verify invoices and compare operating hours. Scenarios assume a fixed unit rate. Savings are hypothetical.',
    'تحقق من الفواتير وقارن ساعات التشغيل. الوفر افتراضي بسعر وحدة ثابت.',
  ],
  LOSS: [
    'Reconcile each reference with original records and request an independent recount. Patterns alone establish no incident or personal responsibility.',
    'طابق كل مرجع مع الأصل واطلب جرداً مستقلاً. التكرار وحده لا يثبت حادثاً أو مسؤولية فردية.',
  ],
};
export function SpecialReport({ j, data, t, send, label }) {
  const r = j.output,
    history = data.reviews.filter((x) => x.taskId === j.id),
    last = history[0],
    proposal = data.actions.find((x) => x.taskId === j.id && x.type === 'SPECIAL');
  const remaining = r.rows
    .map((row, index) => ({ ...row, index }))
    .filter((x) => !history.some((h) => h.finding === x.index));
  const investigate = r.kind === 'LOSS' && history.some((x) => x.outcome === 'ACCEPTED');
  const options = investigate
    ? remaining.length
      ? ['CONFIRMED', 'DISMISSED']
      : []
    : last?.outcome === 'ACCEPTED'
      ? ['FOLLOWED']
      : proposal?.state === 'OPEN'
        ? [
            'REJECTED',
            ...(r.kind === 'PRODUCTION' && r.rows.some((x) => x.priority !== 'REVIEW') ? [] : ['ACCEPTED']),
          ]
        : [];
  return (
    <section data-special={r.kind}>
      <strong>
        {label(r.kind)} · {r.from} – {r.to} · {r.zone}
      </strong>
      <p>{t(...guidance[r.kind])}</p>
      {!last && (
        <p>
          {proposal?.state === 'OPEN'
            ? t('Owner decision required', 'قرار المالك مطلوب')
            : t('Observation only', 'للاطلاع فقط')}
        </p>
      )}
      {r.kind === 'LOSS' && (
        <p>
          {t('Unresolved', 'دون حسم')} {remaining.length} · {t('Confirmed by reviewer', 'أكده المراجع')}{' '}
          {history.filter((x) => x.outcome === 'CONFIRMED').length}
        </p>
      )}
      <div className={r.urgent ? css.alert : undefined}>
        {t('Urgent', 'عاجل')} {r.urgent} · {t('Review', 'مراجعة')} {r.issues} / {r.total}
        {r.incomplete && (
          <strong>
            {' '}
            ·{' '}
            {t(
              'Incomplete evidence or more than 60 results. Review source records.',
              'أدلة ناقصة أو أكثر من 60 نتيجة. راجع السجلات.'
            )}
          </strong>
        )}
      </div>
      {history.map((x) => (
        <p key={x.id}>
          {x.finding != null && (
            <bdi>
              #{x.finding + 1} · {r.rows[x.finding]?.ref} ·{' '}
            </bdi>
          )}
          {word(x.outcome, t)} · {data.reviewers.find((u) => u.id === x.responsible)?.name || '—'} · {x.evidence}
        </p>
      ))}
      {r.rows.map((row, i) => (
        <details key={i} open={row.priority === 'URGENT' || r.kind === 'PRODUCTION'}>
          <summary>
            #{i + 1} · {word(row.priority, t)} ·{' '}
            <bdi>{['LOSS', 'WASTE'].includes(r.kind) ? word(row.code, t) : row.code}</bdi> · {row.ref}
          </summary>
          <Evidence row={row} t={t} />
        </details>
      ))}
      {options.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send({
              action: 'SPECIALIST',
              op: 'DECISION',
              taskId: j.id,
              version: last?.version || 0,
              ...Object.fromEntries(new FormData(e.currentTarget)),
              ...(investigate && { finding: Number(e.currentTarget.elements.finding.value) }),
            });
          }}
        >
          <div className={css.grid}>
            {investigate && (
              <label>
                {t('Discrepancy', 'الفرق')}
                <select name="finding" required>
                  <option value="">—</option>
                  {remaining.map((x) => (
                    <option key={x.index} value={x.index}>
                      #{x.index + 1} · {word(x.code, t)} · {x.ref}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t('Human decision', 'قرار بشري')}
              <select required name="outcome">
                <option value="">—</option>
                {options.map((k) => (
                  <option key={k} value={k}>
                    {word(k, t)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Responsible', 'المسؤول')}
              <select required name="responsible" defaultValue={last?.responsible || ''}>
                <option value="">—</option>
                {data.reviewers
                  .filter(
                    (u) =>
                      u.role === 'OWNER' || data.assignments.some((x) => x.kind === r.kind && x.userId === u.id)
                  )
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
            <Reference t={t} />
          </div>
          <button className={s.primary}>{t('Record review', 'تسجيل المراجعة')}</button>
        </form>
      )}
      <button
        onClick={(e) => {
          const sheet = e.currentTarget.parentElement,
            closed = [...sheet.querySelectorAll('details:not([open])')];
          sheet.classList.add(css.print);
          closed.forEach((x) => (x.open = true));
          try {
            window.print();
          } finally {
            closed.forEach((x) => (x.open = false));
            sheet.classList.remove(css.print);
          }
        }}
      >
        {t('Print sheet', 'طباعة الورقة')}
      </button>
    </section>
  );
}
export { endpoint };
