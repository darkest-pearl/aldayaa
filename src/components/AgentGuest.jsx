'use client';
import { useState, useEffect } from 'react';
import { useLanguage } from './Language';
import { PeopleDecision } from './AgentPeople';
import { currencies } from '../lib/money';
import s from './AgentCenter.module.css';

export const guestRoles = {
  RECEPTION: [
    'Reception & reservations',
    'الاستقبال والحجوزات',
    'Review waitlist opportunities and check live booking capacity.',
    'مراجعة فرص الانتظار والتحقق من سعة الحجز.',
    'service',
  ],
  DIGITAL_WAITER: [
    'Digital waiter',
    'النادل الرقمي',
    'Assist with optional menu suggestions and delayed tickets.',
    'مساعدة الضيوف باقتراحات اختيارية ومتابعة التأخير.',
    'service',
  ],
  GUEST_SUPPORT: [
    'Guest support',
    'دعم الضيوف',
    'Triage service cases and escalate urgent concerns.',
    'فرز الحالات وتصعيد البلاغات العاجلة.',
    'service',
  ],
  MARKETING: [
    'Marketing manager',
    'مدير التسويق',
    'Compare demand windows and prepare internal campaigns.',
    'مقارنة فترات الطلب وإعداد حملات داخلية.',
    'service',
  ],
  REPUTATION: [
    'Reputation manager',
    'مدير السمعة',
    'Review explicit feedback categories and draft replies.',
    'مراجعة فئات الملاحظات وصياغة الردود.',
    'service',
  ],
  LOYALTY: [
    'Loyalty manager',
    'مدير الولاء',
    'Review synthetic activity with no redeemable rewards.',
    'مراجعة نشاط تجريبي بلا مكافآت قابلة للاستبدال.',
    'service',
  ],
  CATERING: [
    'Catering & events',
    'الضيافة والفعاليات',
    'Check resources and prepare nonbinding estimates.',
    'فحص الموارد وإعداد تقديرات غير ملزمة.',
    'service',
  ],
  MENU_ANALYST: [
    'Menu contribution',
    'مساهمة الأصناف',
    'Compare sales and verified ingredient costs.',
    'مقارنة المبيعات وتكاليف المكونات الموثقة.',
    'service',
  ],
};
export const guestWords = {
  SLOT_REVIEW: ['Check and draft slot', 'تحقق وأعد مسودة الموعد'],
  TABLE_HANDOFF: ['Create staff follow-up', 'إنشاء متابعة للفريق'],
  CASE_REPLY: ['Draft case reply', 'صياغة رد للحالة'],
  FEEDBACK_REPLY: ['Draft feedback reply', 'صياغة رد للملاحظة'],
  CAMPAIGN_DRAFT: ['Create campaign draft', 'إنشاء مسودة الحملة'],
  POINT_REVIEW: ['Record eligibility review only', 'تسجيل مراجعة الأهلية فقط'],
  EVENT_ESTIMATE: ['Prepare estimate', 'إعداد تقدير'],
  MENU_NOTE: ['Record menu recommendation', 'تسجيل توصية للقائمة'],
};
const templates = {
  THANKS: [
    'Thank you for your feedback. Our team can review the details with you privately.',
    'شكرا لملاحظاتكم. يمكن لفريقنا مراجعة التفاصيل معكم على انفراد.',
  ],
  URGENT: [
    'Please alert the person in charge immediately. This inbox is not an emergency service.',
    'يرجى إبلاغ المسؤول فورا. هذا الصندوق ليس خدمة طوارئ.',
  ],
  DISCOVERY: [
    'Explore our menu and choose something new for your next visit.',
    'استكشف قائمتنا واختر صنفا جديدا لزيارتك المقبلة.',
  ],
  QUIET_HOURS: [
    'Planning a visit? Ask our team about quieter dining times.',
    'تخطط لزيارة؟ اسأل فريقنا عن الأوقات الأكثر هدوءا.',
  ],
  RETURN: [
    'We would love to welcome you back. Take a look at our current menu.',
    'نسعد بزيارتكم مجددا. اطلعوا على قائمتنا الحالية.',
  ],
};
const dict = {
  WAIT: 'Waitlist|قائمة الانتظار',
  CASE: 'Support case|حالة دعم',
  FEEDBACK: 'Feedback|ملاحظات',
  PLAN: 'Approve campaign plan|اعتماد خطة الحملة',
  PROGRAM: 'Activate evaluation rules|تفعيل قواعد التجربة',
  EVENT: 'Catering inquiry|طلب ضيافة',
  SLOT: 'Proposed slot|موعد مقترح',
  RESPONSE: 'Internal reply|رد داخلي',
  CAMPAIGN: 'Campaign|حملة',
  ESTIMATE: 'Preliminary estimate|تقدير أولي',
  NOTE: 'Menu recommendation|توصية قائمة',
  HANDOFF: 'Staff follow-up|متابعة الفريق',
  id: 'Reference|المرجع',
  record: 'Source|المصدر',
  orderVersion: 'Order revision|إصدار الطلب',
  bookingVersion: 'Reservation revision|إصدار الحجز',
  date: 'Date|التاريخ',
  time: 'Time|الوقت',
  guests: 'Guests|الضيوف',
  request: 'Request|الطلب',
  topic: 'Topic|الموضوع',
  text: 'Feedback text|نص الملاحظة',
  synthetic: 'Synthetic|تجريبي',
  verified: 'Linked source verified|المصدر موثق',
  linked: 'Case|الحالة',
  from: 'From|من',
  to: 'Through|حتى',
  currency: 'Currency|العملة',
  budget: 'Approved budget|الميزانية المعتمدة',
  objective: 'Objective|الهدف',
  audience: 'Audience language|لغة الجمهور',
  threshold: 'Points threshold|حد النقاط',
  item: 'Dish|الصنف',
  quantity: 'Portions|الحصص',
  staff: 'Staff required|الفريق المطلوب',
  prep: 'Prep minutes|دقائق التحضير',
  service: 'Service|الخدمة',
  equipment: 'Equipment|المعدات',
  logistics: 'Logistics|النقل',
  capacity: 'Booking check|فحص الحجز',
  instant: 'UTC|التوقيت العالمي',
  duration: 'Minutes|الدقائق',
  price: 'Menu amount|سعر القائمة',
  stock: 'Stock|المخزون',
  scheduled: 'Scheduled|المجدول',
  staffShort: 'Staff shortage|نقص طاقم',
  tax: 'Tax|الضريبة',
  total: 'Menu total|إجمالي القائمة',
  taxDay: 'Tax date|تاريخ الضريبة',
  extras: 'Additional costs|تكاليف إضافية',
  version: 'Version|الإصدار',
  revision: 'Revision|المراجعة',
  state: 'Status|الحالة',
  status: 'Order status|حالة الطلب',
  reason: 'Review|مراجعة',
  pending: 'Pending|معلق',
  confirmed: 'Confirmed|مؤكد',
  noShows: 'No-shows|عدم الحضور',
  cancelled: 'Cancelled|ملغى',
  upcoming: 'Upcoming|قادم',
  conflicts: 'Capacity exceptions|تعارضات السعة',
  queue: 'For review|للمراجعة',
  open: 'Open|مفتوح',
  delayed: 'Delayed|متأخر',
  seated: 'Table service|خدمة طاولة',
  preparing: 'Preparing|قيد التحضير',
  ready: 'Ready|جاهز',
  followUps: 'Follow-ups|متابعات',
  urgent: 'Urgent|عاجل',
  closed: 'Closed|مغلق',
  reviewSeconds: 'Mean closure seconds|متوسط ثواني الإغلاق',
  recorded: 'Recorded|مسجل',
  recurring: 'Recurring categories|فئات متكررة',
  currentUnits: 'Units|الوحدات',
  previousUnits: 'Previous units|وحدات سابقة',
  declines: 'Declining windows|فترات التراجع',
  weakest: 'Largest decline category|فئة أكبر تراجع',
  hour: 'Hour|الساعة',
  drafts: 'Drafts|مسودات',
  activities: 'Activities|أنشطة',
  eligible: 'Eligible|مؤهل',
  categoryUnits: 'Category units|وحدات الفئة',
  priorCategoryUnits: 'Prior category units|وحدات الفئة السابقة',
  approved: 'Approved campaigns|الحملات المعتمدة',
  estimates: 'Estimates|التقديرات',
  incomplete: 'Incomplete estimates|التقديرات غير المكتملة',
  volume: 'Units sold|الوحدات المباعة',
  previous: 'Prior units|وحدات سابقة',
  category: 'Category|الفئة',
  sales: 'Listed sales|مبيعات القائمة',
  cost: 'Ingredient cost|تكلفة المكونات',
  contribution: 'Ingredient contribution|مساهمة المكونات',
  missing: 'Unsupported lines|بنود غير موثقة',
  supported: 'Verified lines|بنود موثقة',
  categories: 'Categories|الفئات',
  rising: 'Rising ingredient prices|ارتفاع أسعار المكونات',
  waste: 'Waste movements|حركات الهدر',
  simulated: 'Simulated only|محاكاة فقط',
  suppressed: 'Suppressed|مستبعد',
  duplicates: 'Cooldown skips|فترة الانتظار',
  CHECK: 'Check resources|تحقق من الموارد',
  APPROVE: 'Approve simulation|اعتماد المحاكاة',
  SIMULATE: 'Simulate locally|محاكاة محلية',
  ESCALATE: 'Escalate|تصعيد',
  ASSIGN: 'Assign to me|إسناد إلي',
  CLOSE: 'Close|إغلاق',
  ERASE: 'Erase with related drafts|محو مع المسودات المرتبطة',
  LINK: 'Link verified case|ربط الحالة الموثقة',
  BOOK: 'Booking|حجز',
  RESCHEDULE: 'Reschedule|تغيير الموعد',
  ONSITE: 'On site|في الموقع',
  PICKUP: 'Pickup|استلام',
  OFFSITE: 'Off site|خارج الموقع',
  NEEDED: 'Needed|مطلوب',
  READY: 'Ready|جاهز',
  CLOSED: 'Closed|مغلق',
  ACTIVE: 'Active|نشط',
  OPEN: 'Open|مفتوح',
  ASSIGNED: 'Assigned|مسند',
  ESCALATED: 'Escalated|مُصعّد',
  DRAFT: 'Draft|مسودة',
  APPROVED: 'Approved|معتمد',
  SIMULATED: 'Simulated|تجريبي',
  RETIRED: 'Retired|متوقف',
  LINKED: 'Linked|مرتبط',
  REJECTED: 'Rejected|مرفوض',
  MODIFIED: 'Revised|معدل',
  ACCEPTED: 'Accepted|مقبول',
  OBSOLETE: 'Obsolete|منتهي',
  IN_PROGRESS: 'Preparing|قيد التحضير',
  NEW: 'New|جديد',
  PENDING: 'Pending|معلق',
  INQUIRY: 'Inquiry|استفسار',
  DELAY: 'Delay|تأخير',
  WRONG_ORDER: 'Incorrect order|طلب غير صحيح',
  INCOMPLETE: 'Incomplete|ناقص',
  REFUND: 'Refund request|طلب استرداد',
  RECOVERY: 'Service recovery|معالجة الخدمة',
  FOOD_SAFETY: 'Food safety|سلامة الغذاء',
  INJURY: 'Injury|إصابة',
  EMERGENCY: 'Emergency|طوارئ',
  MISCONDUCT: 'Serious misconduct|سوء سلوك خطير',
  PRAISE: 'Praise|إشادة',
  TIMING: 'Timing|التوقيت',
  SERVICE: 'Service|الخدمة',
  QUALITY: 'Quality|الجودة',
  VALUE: 'Value|القيمة',
  DISCOVERY: 'Menu discovery|استكشاف القائمة',
  QUIET_HOURS: 'Quiet hours|أوقات هادئة',
  RETURN: 'Return visits|تكرار الزيارة',
  CHECKED: 'Checked now|تم التحقق الآن',
  CONFLICT: 'Unavailable or conflict|غير متاح أو تعارض',
  UNKNOWN: 'Unknown|غير معلوم',
  UNPRICED: 'Not priced|غير مسعر',
  SHORT: 'Shortage|نقص',
  COST_GAP: 'Verify valuation|راجع التقييم',
  PORTION: 'Review price or portion|راجع السعر أو الحصة',
  VISIBILITY: 'Consider featuring|راجع الإبراز',
  TREND: 'Review demand|راجع الطلب',
  MONITOR: 'Monitor|راقب',
  COLLECT: 'Follow up|متابعة',
};
const word = (t, k) => (Object.hasOwn(dict, k) ? t(...dict[k].split('|')) : k);
const forms = {
  WAIT: 'request date time guests',
  CASE: 'topic',
  FEEDBACK: 'topic synthetic text',
  PLAN: 'objective audience from to budget currency',
  PROGRAM: 'threshold',
  EVENT: 'date time guests item quantity staff prep service equipment logistics',
};
const choices = {
  request: ['BOOK', 'RESCHEDULE'],
  CASE: [
    'INQUIRY',
    'DELAY',
    'INCOMPLETE',
    'WRONG_ORDER',
    'REFUND',
    'RECOVERY',
    'FOOD_SAFETY',
    'INJURY',
    'EMERGENCY',
    'MISCONDUCT',
  ],
  FEEDBACK: ['PRAISE', 'TIMING', 'SERVICE', 'QUALITY', 'VALUE'],
  objective: ['DISCOVERY', 'QUIET_HOURS', 'RETURN'],
  audience: ['en', 'ar'],
  currency: currencies,
  service: ['ONSITE', 'PICKUP', 'OFFSITE'],
  equipment: ['NEEDED', 'READY'],
  logistics: ['NEEDED', 'READY'],
};
function Fields({ names, t, kind, data, p = {} }) {
  return (
    <div className={s.fields}>
      {names.split(' ').map((k) => {
        const list = choices[k === 'topic' ? kind : k];
        return (
          <label key={k}>
            {word(t, k)}
            {list ? (
              <select name={k} defaultValue={p[k]}>
                {list.map((v) => (
                  <option key={v} value={v}>
                    {word(t, v)}
                  </option>
                ))}
              </select>
            ) : k === 'item' ? (
              <select name={k} required>
                {data.menu.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            ) : k === 'text' ? (
              <textarea required name={k} maxLength={300} />
            ) : k === 'synthetic' ? (
              <input type="checkbox" name={k} disabled={!data.local} defaultChecked={data.local} />
            ) : (
              <input
                type={
                  ['date', 'from', 'to'].includes(k)
                    ? 'date'
                    : k === 'time'
                      ? 'time'
                      : k === 'budget'
                        ? 'text'
                        : 'number'
                }
                required
                name={k}
                defaultValue={p[k]}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
export function GuestMandate({ a, t }) {
  const p = a.policy.guest;
  return (
    <fieldset>
      <legend>{t('Guest and revenue mandate', 'تفويض الضيوف والإيرادات')}</legend>
      <Fields names="from to currency" t={t} p={p} />
      {['RECEPTION', 'DIGITAL_WAITER', 'GUEST_SUPPORT', 'REPUTATION'].includes(a.kind) && (
        <label>
          <input type="checkbox" name="staff" defaultChecked={p?.staff} />{' '}
          {t('Share with authorized staff', 'المشاركة مع الفريق المخول')}
        </label>
      )}
      <label>
        <input type="checkbox" name="brief" defaultChecked={p?.brief} />{' '}
        {t('Share totals with executive briefing', 'عرض الإجماليات في الملخص التنفيذي')}
      </label>
      <label>
        <input type="checkbox" required /> {t('Approve service scope and sources', 'اعتماد نطاق الخدمة والمصادر')}
      </label>
    </fieldset>
  );
}
export function Facts({ t, row }) {
  if (!row) return null;
  return (
    <div>
      {Object.entries(row).map(
        ([k, v]) =>
          v != null &&
          !['record', 'template', 'action'].includes(k) && (
            <span key={k}>
              <b>{word(t, k)}</b>{' '}
              <bdi>
                {typeof v === 'boolean'
                  ? v
                    ? t('Yes', 'نعم')
                    : t('No', 'لا')
                  : k === 'text'
                    ? v
                    : word(t, String(v))}
              </bdi>{' '}
              ·{' '}
            </span>
          )
      )}
      {templates[row.template]?.map((x, i) => (
        <p key={x} lang={i ? 'ar' : 'en'} dir={i ? 'rtl' : 'ltr'}>
          {x}
        </p>
      ))}
    </div>
  );
}
export function GuestReport({ r, t }) {
  return (
    <section>
      <h3>{t(...guestRoles[r.source])}</h3>
      <p>
        {r.from} – {r.to} · {r.currency} · {r.zone}
      </p>
      {r.source === 'MENU_ANALYST' && (
        <p>
          {t(
            'Minor units. Ingredient contribution excludes overhead. Missing costs withhold the estimate.',
            'وحدات نقدية صغرى. المساهمة تستثني المصاريف العامة. تحجب التقديرات عند نقص التكاليف.'
          )}
        </p>
      )}
      {r.source === 'RECEPTION' && (
        <p>
          {t('No slot held. Check capacity again before booking.', 'لم يتم تثبيت الموعد. تحقق من السعة قبل الحجز.')}
        </p>
      )}
      <Facts row={r.facts} t={t} />
      <details>
        <summary>
          {t('Evidence', 'الأدلة')} · {r.rows.length}
        </summary>
        {r.rows.map((row, i) => (
          <Facts key={i} row={row} t={t} />
        ))}
      </details>
    </section>
  );
}
export function GuestDecision(props) {
  return <PeopleDecision {...props} action="GUEST_REVIEW" words={guestWords} Evidence={Facts} />;
}
function Card({ t, row, data, send }) {
  const { id, revision, kind, state } = row;
  const b = { id, revision, action: 'GUEST' };
  const live = !['CLOSED', 'RETIRED', 'SIMULATED'].includes(state);
  const actions = [
    ...(live && kind === 'CASE' ? ['ASSIGN', 'ESCALATE'] : []),
    ...(live && ['WAIT', 'EVENT'].includes(kind) ? ['CHECK'] : []),
    ...(kind === 'CAMPAIGN' && state === 'DRAFT' ? ['APPROVE'] : []),
    ...(kind === 'CAMPAIGN' && state === 'APPROVED' && data.local ? ['SIMULATE'] : []),
    ...(live ? ['CLOSE'] : []),
  ];
  return (
    <article className={s.decision}>
      <strong>
        {word(t, kind)} · {word(t, state)} · v{revision}
      </strong>
      <p>
        <bdi>{row.id}</bdi> · {t('Expires', 'ينتهي')} {row.expiresAt.slice(0, 10)}
      </p>
      {(row.orderId || row.reservationId || row.parentId) && (
        <p>
          {t('Related', 'مرتبط')} <bdi>{row.orderId || row.reservationId || row.parentId}</bdi>
        </p>
      )}
      {row.assignedId && (
        <p>
          {t('Assigned to', 'مسند إلى')} {row.assignedId}
        </p>
      )}
      <Facts t={t} row={row.data} />
      {actions.map((op) => (
        <button key={op} onClick={() => send({ ...b, op })}>
          {word(t, op)}
        </button>
      ))}
      {kind === 'FEEDBACK' && row.data.verified && state === 'OPEN' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send({ ...b, op: 'LINK', caseId: e.currentTarget.elements.caseId.value });
          }}
        >
          <label>
            {t('Case reference', 'مرجع الحالة')}
            <input name="caseId" required />
          </label>
          <button>{word(t, 'LINK')}</button>
        </form>
      )}
      <details>
        <summary>{t('Recent history', 'السجل الحديث')}</summary>
        {data.history
          .filter((x) => x.workId === id)
          .map((x) => (
            <p key={x.id}>
              {x.createdAt} · {word(t, x.state)} · {x.actorId}
            </p>
          ))}
        {data.owner && (
          <button
            onClick={() => {
              if (window.confirm(word(t, 'ERASE') + '?')) send({ ...b, op: 'ERASE' });
            }}
          >
            {word(t, 'ERASE')}
          </button>
        )}
      </details>
    </article>
  );
}
export default function GuestDesk({ slug }) {
  const ar = useLanguage() === 'ar',
    t = (en, a) => (ar ? a : en);
  const [page, paginate] = useState(0),
    [data, save] = useState(null),
    [view, select] = useState(''),
    [refresh, reload] = useState(0),
    [message, tell] = useState(''),
    [busy, wait] = useState(false),
    [check, show] = useState(null);
  const url = '/api/restaurant-admin/service?restaurantSlug=' + encodeURIComponent(slug) + '&section=GUEST';
  useEffect(() => {
    if (!view) return;
    let alive = true;
    fetch(url + '&view=' + view + '&page=' + page, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const body = await res.json();
        if (alive) save(body.data);
      })
      .catch(() => {
        if (alive) {
          save(null);
          tell('error');
        }
      });
    return () => {
      alive = false;
    };
  }, [url, page, view, refresh]);
  function open(v, n = 0) {
    tell('');
    show(null);
    save(null);
    select(v);
    paginate(n);
    reload((i) => i + 1);
  }
  async function send(body) {
    wait(true);
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      const result = (await r.json()).data;
      open(view, page);
      tell('ok');
      if (['CHECK', 'SIMULATE'].includes(body.op)) show(result);
    } catch {
      tell('error');
      save(null);
      show(null);
    } finally {
      wait(false);
    }
  }
  return (
    <section data-guest className={s.center} dir={ar ? 'rtl' : 'ltr'}>
      <h2>{t('Guests & revenue', 'الضيوف والإيرادات')}</h2>
      <p>
        {t(
          'Internal work only. Estimates exclude unpriced services. No messages, credits or bookings are issued.',
          'للاستخدام الداخلي. التقديرات تستثني الخدمات غير المسعرة. لا إرسال أو أرصدة أو حجوزات.'
        )}
      </p>
      <button aria-pressed={view === 'WORK'} onClick={() => open('WORK')}>
        {t('Guest desk', 'مكتب الضيوف')}
      </button>
      <button aria-pressed={view === 'AGENTS'} onClick={() => open('AGENTS')}>
        {t('Revenue reviews', 'مراجعات الإيرادات')}
      </button>
      <p aria-live="polite">
        {message === 'ok'
          ? t('Complete', 'تم')
          : message === 'error'
            ? t(
                'Check authority, current capacity and record version. Reload the desk.',
                'تحقق من الصلاحيات والسعة والإصدار وأعد التحميل.'
              )
            : null}
      </p>
      <Facts row={check} t={t} />
      {data && (
        <fieldset disabled={busy}>
          {data.kinds && (
            <>
              {data.urgent > 0 && (
                <strong role="alert">
                  {t('Escalated cases requiring immediate human attention', 'حالات مصعدة تتطلب تدخلا بشريا فوريا')}{' '}
                  · {data.urgent}
                </strong>
              )}
              <p>
                {t(
                  'Omit identities, contacts and sensitive details. Use objective categories.',
                  'تجنب المعلومات الشخصية والحساسة واستخدم فئات موضوعية.'
                )}
              </p>
              {Object.keys(forms)
                .filter((k) => data.kinds.includes(k) && (k !== 'PROGRAM' || data.local))
                .map((kind) => (
                  <details key={kind}>
                    <summary>{word(t, kind)}</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fields = Object.fromEntries(new FormData(e.currentTarget));
                        if (kind === 'FEEDBACK') fields.synthetic = !!fields.synthetic;
                        send({ action: 'GUEST', op: 'CREATE', kind, ...fields });
                      }}
                    >
                      <Fields {...{ kind, data, t }} names={forms[kind]} />
                      <button className={s.primary}>{word(t, kind)}</button>
                    </form>
                  </details>
                ))}
              {data.owner && (
                <button onClick={() => send({ action: 'GUEST', op: 'PURGE' })}>
                  {t('Purge expired records', 'محو السجلات المنتهية')}
                </button>
              )}
              {data.records.map((row) => (
                <Card key={row.id} {...{ t, row, data, send }} />
              ))}
            </>
          )}
          {data.jobs?.length === 0 && <p>{t('No shared reports here.', 'لا توجد تقارير مشتركة.')}</p>}
          {data.jobs?.map((j) => (
            <article key={j.id}>
              <p>
                {j.finished} · v{j.revision} · {j.id}
              </p>
              <GuestReport r={j.output} t={t} />
              {data.actions
                .filter((x) => x.taskId === j.id)
                .map((x) => (
                  <GuestDecision key={x.id} {...{ x, t, send }} label={(k) => word(t, k)} />
                ))}
            </article>
          ))}
          <button disabled={!page} onClick={() => open(view, page - 1)}>
            {t('Previous', 'السابق')}
          </button>
          <button onClick={() => open(view, page + 1)}>{t('Next', 'التالي')}</button>
        </fieldset>
      )}
    </section>
  );
}
