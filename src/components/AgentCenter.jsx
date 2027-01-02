'use client';
import Evaluation from './Evaluation';
import {AccessLedger} from './Marketplace';
import {SpecialRegister,SpecialReport,endpoint} from './Specialists';
import PrivacyControls from './PrivacyControls';
import IntegrationCenter,{ConnectedReport} from './IntegrationCenter';
import Management, { Control } from './Management';
import GuideLibrary from './GuideLibrary';
import { useLanguage } from './Language';
import { useState, useEffect } from 'react';
import { currencies, displayMinor } from '../lib/money';
import s from './AgentCenter.module.css';

import {
  guestWords,
  GuestReport,
  GuestDecision,
  GuestMandate,
  Facts as GuestFacts,
} from './AgentGuest';
import { peopleWords, PeopleMandate, PeopleReport, PeopleDecision, terms } from './AgentPeople';
import { Mandate, FinanceReport, FinanceQueue, financeWords } from './AgentFinance';
export function Department({ slug }) {
  return <FinanceQueue slug={slug} Decision={Decision} />;
}
import { roles } from './ServiceNames';
const words = {
  5: ['Coordinate', 'تنسيق'],
  ...guestWords,
  ...peopleWords,
  ...financeWords,
  VERIFY: ['Verify the physical count', 'تحقق من الجرد الفعلي'],
  DRAFT: ['Review replenishment', 'راجع طلب التوريد'],
  FOLLOW: ['Follow up internally', 'تابع داخلياً'],
  COVER: ['Review availability and coverage', 'راجع التوفر والتغطية'],
  BRIEF: ['Review department conflicts and decisions', 'راجع التعارضات والقرارات'],
  NOTICE: ['Internal notice', 'تنبيه داخلي'],
  DONE: ['Completed', 'مكتمل'],
  STALE: ['Expired or access changed', 'انتهت الصلاحية أو تغير الوصول'],
  FAILED: ['Failed', 'فشل'],
  QUEUED: ['Queued', 'في الانتظار'],
  RUNNING: ['Running', 'قيد التنفيذ'],
  CANCELLED: ['Cancelled', 'ملغى'],
  ACCEPTED: ['Accepted', 'مقبول'],
  MODIFIED: ['Modified', 'معدل'],
  REJECTED: ['Rejected', 'مرفوض'],
  OPEN: ['For approval', 'للموافقة'],
  MANUAL: ['Manual', 'يدوي'],
  DAILY: ['Daily', 'يومي'],
  EVENT: ['Event', 'حدث'],
  1: ['Observe', 'مراقبة'],
  2: ['Advise', 'توصية'],
  3: ['Propose for approval', 'اقتراح للموافقة'],
  4: ['Also publish internal notices', 'نشر تنبيهات داخلية أيضاً'],
};
function Stats({ metrics: m = {}, t }) {
  return (
    <div className={s.stats}>
      {[
        [m.used, t('Tasks', 'المهام')],
        [m.done, t('Completed', 'مكتملة')],
        [m.waiting, t('In queue', 'بالانتظار')],
        [m.failed, t('Failed', 'فشلت')],
        [m.pending, t('Open decisions', 'قرارات معلقة')],
      ].map(([n, key]) => (
        <div key={key}>
          <strong>{n || 0}</strong>
          {key}
        </div>
      ))}
    </div>
  );
}
function Usage({ m = {}, t }) {
  return (
    <details>
      <summary>{t('Measured outcomes · UTC month', 'النتائج المقاسة · الشهر بالتوقيت العالمي')}</summary>
      <Stats metrics={m} t={t} />
      <p>
        {t(
          'Findings · duplicates prevented · mean queue ms',
          'الملاحظات · منع التكرار · متوسط الانتظار بالمللي ثانية'
        )}{' '}
        {m.findings ?? '—'} · {m.suppressed ?? '—'} · {m.waitMs ?? '—'}
      </p>
      <p>
        {t('Interventions · Accepted / modified / rejected', 'تدخلات · مقبولة / معدلة / مرفوضة')}{' '}
        {m.interventions || 0} · {m.accepted || 0} / {m.modified || 0} / {m.rejected || 0}
      </p>
      <p>
        {t('Retries · Additional runs with issues', 'إعادة المحاولة · تشغيلات إضافية بمشكلات')} {m.retries || 0} ·{' '}
        {m.recurrences || 0}
      </p>
      <p>
        {t('Mean runtime (ms) · Decision time (s)', 'متوسط التنفيذ بالمللي ثانية · وقت القرار بالثواني')}{' '}
        {m.latency ?? '—'} · {m.turnaround ?? '—'}
      </p>
      <p>{t('Deterministic · No model requests or spend', 'قواعد ثابتة · بلا طلبات نماذج أو إنفاق')}</p>
    </details>
  );
}
function Authority({ t, label, max = 4, value }) {
  return (
    <label>
      {t('Authority', 'الصلاحية')}
      <select name="level" defaultValue={value}>
        {[1, 2, 3, 4].slice(0, max).map((n) => (
          <option key={n} value={n}>
            {n} · {label(n)}
          </option>
        ))}
      </select>
    </label>
  );
}
function Terms({ data, t, offers, set }) {
  function change(i, key, v) {
    set(
      offers.map((o, j) =>
        i === j
          ? { ...o, [key]: v, ...(key === 'item' ? { unit: data.items.find((x) => x.id === v)?.unit } : {}) }
          : o
      )
    );
  }
  return (
    <details>
      <summary>
        {t('Owner-approved quotes', 'عروض معتمدة من المالك')} ({offers.length})
      </summary>
      {offers.map((o, i) => (
        <div key={i} className={s.fields}>
          {['item', 'supplier'].map((key) => (
            <label key={key}>
              {key === 'item' ? t('Item', 'صنف') : t('Supplier', 'المورد')}
              <select required value={o[key]} onChange={(e) => change(i, key, e.target.value)}>
                <option value="">—</option>
                {data[key + 's'].map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.name} {x.unit}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            {t('Currency', 'العملة')}
            <select value={o.currency} onChange={(e) => change(i, 'currency', e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {Object.entries({
            priceMinor: t('Unit price in minor units', 'سعر الوحدة بالفلس أو أصغر وحدة نقدية'),
            minimum: t('Minimum quantity', 'أقل كمية'),
            days: t('Lead days', 'أيام التوريد'),
            until: t('Valid through', 'صالح حتى'),
          }).map(([k, title]) => (
            <label key={k}>
              {title}
              <input
                required
                type={k === 'until' ? 'date' : 'text'}
                value={o[k]}
                onChange={(e) => change(i, k, k === 'days' ? Number(e.target.value) : e.target.value)}
              />
            </label>
          ))}
          <button type="button" onClick={() => set(offers.filter((_, j) => i !== j))}>
            {t('Remove', 'حذف')}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={offers.length >= 10}
        onClick={() =>
          set([
            ...offers,
            { item: '', supplier: '', unit: '', currency: 'AED', minimum: '1', priceMinor: '', days: 1, until: '' },
          ])
        }
      >
        {t('Add quote', 'إضافة عرض')}
      </button>
    </details>
  );
}
function Settings({ a, data, send, t, label }) {
  const [offers, set] = useState(a.policy.offers || []),
    p = a.policy;
  return (
    <details>
      <summary>
        {t('Mandate & schedule', 'المهام والجدول')} · v{a.revision}
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          send({
            op: 'POLICY',
            id: a.id,
            revision: a.revision,
            policy: {
              level: +f.level,
              zone: f.zone,
              daily: f.daily || null,
              events: !!f.events,
              instructions: f.instructions,
              delay: +(f.delay || 15),
              target: +(f.target || 0),
              peak: f.peak || '12:00',
              ...(a.version === 4
                ? {
                    guest: {
                      scope: a.kind,
                      staff: !!f.staff,
                      brief: !!f.brief,
                      from: f.from,
                      to: f.to,
                      currency: f.currency,
                    },
                  }
                : {}),
              ...(a.version === 3 ? { people: terms(f, a) } : {}),
              ...(a.version === 2
                ? {
                    finance: {
                      scope: f.scope,
                      currency: f.currency,
                      periodId: f.periodId,
                      targetMinor: f.targetMinor || null,
                      deadline: f.deadline || null,
                      staff: !!f.staff,
                      brief: !!f.brief,
                    },
                  }
                : {}),
              offers,
            },
          });
        }}
      >
        <div className={s.fields}>
          <Authority t={t} label={label} max={a.ceiling} value={p.level || 1} />
          <label>
            {t('Time zone (IANA)', 'المنطقة الزمنية')}
            <input name="zone" required dir="ltr" readOnly={a.version===6} defaultValue={a.version===6?data.specialistZone:(p.zone || 'Asia/Dubai')} />
          </label>
          <label>
            {t('Daily run · optional', 'تشغيل يومي اختياري')}
            <input type="time" name="daily" defaultValue={p.daily || ''} />
          </label>
          {['OPERATIONS', 'DIGITAL_WAITER'].includes(a.kind) && (
            <label>
              {t('Delay in minutes', 'دقائق التأخير')}
              <input required type="number" min="1" max="240" name="delay" defaultValue={p.delay || 15} />
            </label>
          )}
          {a.kind === 'WORKFORCE' && (
            <>
              <label>
                {t('Peak time', 'وقت الذروة')}
                <input required type="time" name="peak" defaultValue={p.peak || '12:00'} />
              </label>
              <label>
                {t('Required staff · 0 unknown', 'العدد المطلوب · صفر لغير المحدد')}
                <input name="target" type="number" min="0" max="100" defaultValue={p.target ?? 0} />
              </label>
            </>
          )}
        </div>
        <label>
          <input type="checkbox" name="events" defaultChecked={p.events} />{' '}
          {t('Run on new source events', 'التشغيل عند أحداث جديدة')}
        </label>
        <label>
          {t('Reviewer instructions · human reference only', 'تعليمات للمراجع البشري فقط')}
          <textarea maxLength={360} name="instructions" defaultValue={p.instructions} />
        </label>
        {a.version === 4 && <GuestMandate {...{ a, t }} />}
        {a.version === 3 && <PeopleMandate {...{ a, t }} />}
        {a.version === 2 && <Mandate {...{ a, t, data }} />}
        {a.kind === 'PROCUREMENT' && <Terms {...{ t, data, offers, set }} />}
        <p>
          {t(
            'A revision retires previous results and queued work. No payments, orders or staffing changes.',
            'التعديل ينهي صلاحية النتائج والمهام السابقة. لا دفع أو شراء أو تعديل للمناوبات.'
          )}
        </p>
        <button className={s.primary}>{t('Save and activate', 'حفظ وتفعيل')}</button>
      </form>
      {data.audit
        .filter((x) => x.principal === a.id && x.revision < a.revision)
        .map((x) => (
          <details key={x.id}>
            <summary>
              v{x.revision} · {x.createdAt.slice(0, 10)}
            </summary>
            <pre>{JSON.stringify(x.snapshot, null, 2)}</pre>
            <button onClick={() => send({ op: 'POLICY', id: a.id, revision: a.revision, policy: a.version===6?{...x.snapshot,scope:undefined}:x.snapshot })}>
              {t('Restore and activate', 'استعادة وتفعيل')}
            </button>
          </details>
        ))}
    </details>
  );
}

function Report({ r, t, label, slug }) {
  if (r.definition === 4) return <GuestReport {...{ r, t }} />;
  if (r.definition === 3) return <PeopleReport {...{ r, t }} />;
  if (r.definition === 2) return <FinanceReport {...{ r, t, slug }} />;
  const link = (k) => '/r/' + slug + '/admin/' + roles[k][4];
  return (
    <div className={s.report}>
      <p>
        <strong>
          {r.issues} {t('issues', 'ملاحظات')}
        </strong>{' '}
        · {label(r.level)} · {r.zone}
      </p>
      {r.recommendation && (
        <p>
          {t('Recommendation', 'التوصية')} · {label(r.recommendation)}
        </p>
      )}
      {r.source === 'EXECUTIVE' ? (
        <>
          <p>
            {r.decisions} {t('pending decisions', 'قرارات معلقة')} · {r.missing}{' '}
            {t('departments without current evidence', 'أقسام بلا أدلة حديثة')}
          </p>
          {r.guest?.map((x) => (
            <div key={x.id}>
              <strong>
                {label(x.kind)} · {x.from} – {x.to} · {x.currency}
              </strong>
              <p>
                {x.finished} · {t('Open reviews', 'مراجعات مفتوحة')} {x.decisions} · {t('Findings', 'ملاحظات')}{' '}
                {x.issues}
              </p>
              <GuestFacts t={t} row={x.facts} />
            </div>
          ))}
          {r.people?.map((x) => (
            <p key={x.id}>
              {label(x.kind)} · {x.kind === 'SCHEDULER' ? x.week : x.month} · {t('Findings', 'ملاحظات')} {x.issues}{' '}
              · {t('Reviews', 'مراجعات')} {x.decisions} {x.gaps != null && t('Uncovered ', 'بلا تغطية ') + x.gaps}{' '}
              {x.ready != null && (x.ready ? t('Ready', 'جاهز') : t('Check readiness', 'راجع الجاهزية'))}
            </p>
          ))}
          {!!r.finance?.length && (
            <section>
              <h3>{t('Finance department', 'قسم المالية')}</h3>
              {r.finance.map((x) => (
                <p key={x.id}>
                  <a href={link(x.kind)}>{label(x.kind)}</a> · {x.currency} {x.from} – {x.to} · {label(x.severity)}{' '}
                  · {x.issues} {t('findings', 'ملاحظات')} · {x.unposted} {t('unposted', 'غير مرحل')} · {x.decisions}{' '}
                  {t('pending', 'معلق')} · v{x.revision} · {x.finished} · #{x.id.slice(0, 8)}
                </p>
              ))}
            </section>
          )}
          {r.supplyConflict && (
            <p>
              {t(
                'Shortage alongside inbound stock. Verify delivery before ordering.',
                'نقص مع وجود توريد معلق. راجع التسليم قبل الطلب.'
              )}
            </p>
          )}
          {r.coverageConflict && (
            <p>
              {t(
                'Service delays and future staffing gaps coincide in these reports. Check both.',
                'تأخير في الخدمة وفجوات تغطية مستقبلية. راجع الأمرين.'
              )}
            </p>
          )}
          {r.rows.map((x) => (
            <p key={x.id}>
              <a href={link(x.kind)}>{label(x.kind)}</a> · {x.completed} {t('completed', 'مكتمل')} · {x.issues}{' '}
              {t('latest issues', 'آخر الملاحظات')} · {x.decisions} {t('pending', 'معلق')} · #{x.id.slice(0, 8)}
            </p>
          ))}
        </>
      ) : r.source === 'OPERATIONS' ? (
        <>
          <p>
            {t('Open / in kitchen / delayed / completed in 24h', 'مفتوحة / في المطبخ / متأخرة / مكتملة خلال يوم')} ·{' '}
            {r.open} / {r.kitchen} / {r.late} / {r.completed}
          </p>
          <p>
            {t('Pending reservations through tomorrow', 'حجوزات معلقة خلال يوم')} · {r.bookings}{' '}
            {r.reservations.join(' · ')}
          </p>
          {r.rows.map((x) => (
            <p key={x.id}>
              {x.reference} · {x.status} · {x.opened} UTC
            </p>
          ))}
        </>
      ) : r.source === 'WORKFORCE' ? (
        <>
          <p>
            {t('Peak target', 'احتياج الذروة')} {r.peak} · {r.target || t('Missing policy', 'سياسة غير محددة')}
          </p>
          <p>
            {t('Projected weekly orders from 28 days', 'الطلبات الأسبوعية المتوقعة من ٢٨ يوماً')} ({r.orders}) ·{' '}
            {r.forecast ?? t('Insufficient history', 'سجل غير كاف')}
          </p>
          {r.rows.map((x) => (
            <p key={x.day}>
              {x.day} · {x.scheduled} {t('scheduled', 'مجدول')} · {x.gap ?? '—'} {t('uncovered', 'نقص')}
            </p>
          ))}
          <p>
            {t(
              'Confirm availability, rest and hour limits in scheduling before assigning anyone.',
              'راجع التوفر والراحة وحدود الساعات قبل التكليف.'
            )}
          </p>
        </>
      ) : (
        <>
          <p>
            {t('Priority order · recorded balances only', 'حسب الأولوية · أرصدة مسجلة فقط')} · {r.rows.length} /{' '}
            {r.total}
          </p>
          {r.rows.map((x) => (
            <details key={x.id} open={x.priority === 1}>
              <summary>
                {x.name} · {x.stock} {x.unit} · {t('Reorder gap', 'نقص التوريد')} {x.gap}
              </summary>
              <p>
                {x.id} · {t('Threshold / pending / received / late', 'الحد / المعلق / المستلم / المتأخر')}{' '}
                {x.threshold ?? '—'} / {x.pending} / {x.received ?? '—'} / {x.late}
              </p>
              {x.review && <b>{t('Reconciliation needed', 'تحتاج إلى مطابقة')}</b>}{' '}
              {x.duplicate && <b>{t('Possible duplicate', 'احتمال تكرار')}</b>}
              {x.terms ? (
                <>
                  <p>
                    {t('Preferred supplier', 'المورد المفضل')} · {x.supplier || '—'}
                  </p>
                  {!x.terms.length && t('No current quotes', 'لا عروض سارية')}
                  {x.terms.map((o) => (
                    <p key={o.supplier}>
                      {o.name} · {displayMinor(o.priceMinor, o.currency)} {o.currency} · {o.days}{' '}
                      {t('days', 'أيام')} · {t('Minimum', 'الحد الأدنى')} {o.minimum} {o.meetsMinimum ? '✓' : '×'} ·{' '}
                      {t('Approval limit', 'حد الموافقة')} {o.withinLimit == null ? '—' : o.withinLimit ? '✓' : '×'}
                    </p>
                  ))}
                  <p>
                    {t('Recent recorded unit prices', 'آخر أسعار الوحدة المسجلة')} ·{' '}
                    {x.history
                      .map((h) => [h.day?.slice(0, 10), h.supplier, h.cost, h.currency, h.id].join(' '))
                      .join(' · ') || '—'}
                  </p>
                </>
              ) : (
                <>
                  <p>
                    {t('Waste / count differences / consumption days', 'الهدر / فروقات الجرد / أيام الاستهلاك')} ·{' '}
                    {x.waste ?? '—'} / {x.discrepancies ?? '—'} / {x.days ?? 0}
                  </p>
                  <p>
                    {t('Weekly projection · 28-day average', 'التوقع الأسبوعي · متوسط ٢٨ يوماً')} ·{' '}
                    {x.forecast ?? t('Insufficient history', 'سجل غير كاف')}{' '}
                    {x.spike && t('Consumption spike', 'ارتفاع الاستهلاك')}{' '}
                    {x.shortage && t('Potential shortage', 'نقص محتمل')}
                  </p>
                </>
              )}
            </details>
          ))}
        </>
      )}
      <a href={link(r.source)}>{t('Open source records', 'فتح السجلات الأصلية')}</a>
    </div>
  );
}
function Decision({ x, t, label, send }) {
  if (Object.hasOwn(guestWords, x.type)) return <GuestDecision {...{ x, t, send, label }} />;
  if (Object.hasOwn(peopleWords, x.type)) return <PeopleDecision {...{ x, t, label, send }} />;
  return (
    <div className={s.decision}>
      <strong>
        {label(x.type)} · {label(x.state)}
      </strong>{' '}
      {x.detail?.name} {x.detail?.gap} {x.detail?.unit} {x.detail?.supplier} {x.note}
      {x.detail?.action && (
        <p>
          {label(x.detail.reason)} · <bdi>{x.detail.id}</bdi> {x.detail.amount} {x.detail.candidate}
        </p>
      )}
      {x.reviewer && (
        <p>
          {t('Reviewed by', 'المراجع')} <bdi>{x.reviewer}</bdi> · {x.decided}
        </p>
      )}
      {x.readOnly ? null : x.state === 'OPEN' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send({
              op: 'DECIDE',
              id: x.id,
              note: e.target.elements.note.value,
              decision: e.nativeEvent.submitter.value,
            });
          }}
        >
          <input
            name="note"
            maxLength={240}
            aria-label={t('Decision note', 'ملاحظة القرار')}
            placeholder={t('Note required for changes', 'التعديل يتطلب ملاحظة')}
          />
          {x.detail && (
            <>
              <button value="ACCEPTED">
                {['MATCH', 'JOURNAL'].includes(x.type)
                  ? label(x.type)
                  : x.type === 'DRAFT'
                    ? t('Create purchase draft', 'إنشاء مسودة شراء')
                    : t('Accept follow-up', 'قبول المتابعة')}
              </button>
              <button value="MODIFIED">{t('Record revised plan only', 'تسجيل خطة معدلة فقط')}</button>
            </>
          )}
          {x.detail?.action && <button value="OBSOLETE">{t('Mark obsolete', 'تسجيل كغير صالح')}</button>}
          <button value="REJECTED">{t('Reject', 'رفض')}</button>
        </form>
      ) : (
        ['ACCEPTED', 'MODIFIED'].includes(x.state) &&
        (x.closed ? (
          t('Closed', 'مغلق')
        ) : (
          <button onClick={() => send({ op: 'CLOSE', id: x.id })}>{t('Close follow-up', 'إغلاق المتابعة')}</button>
        ))
      )}
    </div>
  );
}
function Owner({ data, t, label, send, slug, view, setView }) {
  const [selected, select] = useState('EXECUTIVE');
  const [search,changeSearch]=useState(''),[attention,setAttention]=useState(false);
  const match=k=>!search||[k,label(k)].join(' ').toLowerCase().includes(search.toLowerCase());
  const kindOf=j=>data.instances.find(i=>i.id===j.principal)?.kind;
  const pending=j=>data.actions.filter(x=>x.taskId===j.id&&x.state==='OPEN').length;
  const needs=j=>pending(j)||j.output?.issues||['FAILED','DEAD'].includes(j.state)||(j.state==='DONE'&&!j.output);
  const jobs=data.jobs.filter(j=>(!attention||needs(j))&&match(kindOf(j)));
  const departments=[...new Set(data.definitions.map(d=>d.version))].sort();
  const titles=[null,t('Operations','التشغيل'),t('Finance','المالية'),t('Workforce','الموظفون'),t('Customers','العملاء'),t('Management','الإدارة'),t('Specialists','المختصون')];
  const a = data.instances.find((x) => x.kind === selected);
  const connected=data.passes.find(p=>p.id===a?.passId)?.connection;
  const lang = t(0, 1),
    role = roles[selected];
  const m = data.metrics.find((x) => x.principal === a?.id);
  const total = Object.fromEntries(
    ['used', 'pending', 'done', 'failed', 'waiting'].map((k) => [
      k,
      data.metrics.reduce((n, x) => n + (x[k] || 0), 0),
    ])
  );
  const quota = data.controls.find((x) => x.scope !== '*')?.quota;
  return (
    <>
      <Stats metrics={total} t={t} />
      <section className={s.surface}>
        <h2>{t('Attention on this page','يحتاج متابعة في هذه الصفحة')}</h2>
        <div className={s.fields}>{departments.map(v=>{
          const team=data.instances.filter(i=>i.version===v);
          const reviews=data.jobs.filter(j=>team.some(i=>i.id===j.principal)&&needs(j));
          return <div key={v}><b>{titles[v]} · {reviews.length}</b><p>{team.filter(i=>i.allowed).length} / {data.definitions.filter(d=>d.version===v).length} {t('authorized','مصرح')}</p></div>
        })}</div>
        <label>{t('Find agent or report by service','البحث عن وكيل أو تقرير حسب الخدمة')}<input type="search" value={search} onChange={e=>changeSearch(e.target.value)}/></label>
        <label><input type="checkbox" checked={attention} onChange={e=>setAttention(e.target.checked)}/>{t('Only exceptions and reviews','الاستثناءات والمراجعات فقط')}</label>
        {' '}<a href="#evidence">{t('View evidence','عرض الأدلة')} · {jobs.length}</a>
      </section>
      <AccessLedger rows={data.passes} instances={data.instances} bind={send}/>
      <p>
        {t('Monthly tasks', 'مهام الشهر')} {total.used} / {quota ?? '—'} ·{' '}
        {t(
          'Worker required for queued jobs. Refresh for results.',
          'يتطلب التنفيذ تشغيل العامل. حدّث لعرض النتائج.'
        )}
      </p>
      <div className={s.layout}>
        <div className={s.rail}>
          {data.definitions
            .filter(d=>match(d.kind))
            .slice()
            .sort((x, y) => x.version - y.version)
            .map((d, index, list) => {
              const i = data.instances.find((x) => x.kind === d.kind);
              return (
                <div key={d.kind}>
                  {d.version===6&&list[index-1]?.version!==6&&<h3>{t('Specialists','المختصون')}</h3>}
                  {d.version === 4 && list[index - 1]?.version !== 4 && (
                    <h3>{t('Guests & revenue', 'الضيوف والإيرادات')}</h3>
                  )}
                  {d.version === 3 && list[index - 1]?.version !== 3 && (
                    <h3>{t('Workforce department', 'قسم القوى العاملة')}</h3>
                  )}
                  {d.version === 2 && list[index - 1]?.version !== 2 && (
                    <h3>{t('Finance department', 'قسم المالية')}</h3>
                  )}
                  <button aria-pressed={selected === d.kind} onClick={() => select(d.kind)}>
                    <span data-on={!!i?.allowed} />
                    {label(d.kind)}
                  </button>
                </div>
              );
            })}
        </div>
        <section className={s.surface}>
          <h2>{role[lang]}</h2>
          <p>{role[lang + 2]}</p>
          {!connected&&!data.standalone&&selected !== 'GENERAL_MANAGER' && (
            <a href={'/r/' + slug + '/admin/' + role[4]}>{t('Open manual workflow', 'فتح المسار اليدوي')}</a>
          )}
          {!data.standalone&&selected === 'GENERAL_MANAGER' && <GuideLibrary {...{ slug, label }} />}
          {!a?.licensed ? (
            <p>{t('Requires separate service access.', 'يتطلب تفعيل الخدمة بشكل مستقل.')}</p>
          ) : (
            <>
              <p>
                {a.allowed
                  ? t('Active', 'نشط')
                  : connected?t('Select a current snapshot in the Integration Center','اختر لقطة حديثة في مركز التكامل'): a.entitled
                    ? t('Paused or blocked', 'متوقف أو محظور')
                    : t('Missing required modules', 'وحدات مطلوبة غير متاحة')}{' '}
                · {m?.used || 0} / {a.quota} · {t('Up to level', 'حتى المستوى')} {a.ceiling}
              </p>
              {a.policy.level && (
                <p>
                  {label(a.policy.level)} · {a.policy.daily || label('MANUAL')} {a.policy.zone}{' '}
                  {a.policy.events && label('EVENT')} · {a.policy.instructions}
                </p>
              )}
              {a.allowed && a.version !== 5 && (
                <button
                  className={s.primary}
                  onClick={() => send({ op: 'RUN', id: a.id, revision: a.revision, key: crypto.randomUUID() })}
                >
                  {t('Run now', 'تشغيل الآن')}
                </button>
              )}
              {a.active && (
                <button onClick={() => send({ op: 'PAUSE', id: a.id, revision: a.revision })}>
                  {t('Pause', 'إيقاف مؤقت')}
                </button>
              )}
              {a.version === 5 && a.entitled && (
                <Management key={a.id} {...{ a, data, t, label, send, roles, slug }} />
              )}
              {!connected&&a.entitled && a.version !== 5 && (
                <Settings key={a.id + a.revision} {...{ a, data, send, label, t }} />
              )}
              <Usage m={m} t={t} />
            </>
          )}
        </section>
      </div>
      <div className={s.row}>
        <h2>{t('Activity', 'النشاط')}</h2>
        <button aria-pressed={view === 'open'} onClick={() => setView(view === 'open' ? 'history' : 'open')}>
          {view === 'open' ? t('All tasks', 'كل المهام') : t('Pending approvals', 'الموافقات المعلقة')}
        </button>
      </div>
      <div id="evidence"/>
      {!jobs.length && <p>{t('No tasks in this view.', 'لا توجد مهام في هذا العرض.')}</p>}
      {jobs.map((j) => (
        <article className={s.surface} key={j.id}>
          <div className={s.row}>
            <h3>
              {label(data.instances.find((i) => i.id === j.principal)?.kind)} · {label(j.state)}
            </h3>
            <small>
              {label(j.source)} · {new Date(j.createdAt).toLocaleString(t('en', 'ar'))} · #{j.id.slice(0, 8)}
            </small>
          </div>
          {['QUEUED', 'RUNNING'].includes(j.state) && (
            <button onClick={() => send({ op: 'CANCEL', id: j.id })}>{t('Cancel', 'إلغاء')}</button>
          )}
          {j.state === 'DONE' &&
            !j.output &&
            t(
              'Evidence unavailable after access or policy changes.',
              'الأدلة غير متاحة بعد تغير السياسة أو الصلاحيات.'
            )}
          {!!needs(j)&&<p>{t('Findings','ملاحظات')} {j.output?.issues??'—'} · {t('Pending reviews','مراجعات معلقة')} {pending(j)} · {({2:t('Finance reviewer','مراجع مالي'),3:t('Workforce reviewer','مراجع الموظفين'),4:t('Guest services','خدمة الضيوف'),6:t('Assigned specialist or owner','المختص المكلف أو المالك')})[data.instances.find(i=>i.id===j.principal)?.version]||t('Owner','المالك')}</p>}
          {j.output?.source==='SPECIALIST'?<SpecialReport {...{j,data,t,label,send}}/>:j.output?.source==='CONNECTED'?<ConnectedReport facts={j.output.facts} t={t}/>:j.output && <Report r={j.output} {...{ t, label, slug }} />}
          {data.actions
            .filter((x) => x.taskId === j.id&&x.type!=='SPECIAL')
            .map((x) => (
              <Decision key={x.id} {...{ x, send, t, label }} />
            ))}
        </article>
      ))}
    </>
  );
}

function Platform({ data, t, label, send }) {
  const [filter,change]=useState('');
  const tenants=data.tenants.filter(r=>[r.name,r.slug].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const g = data.controls.find((x) => x.scope === '*');
  return (
    <>
      <Evaluation evaluation={data.evaluation} {...{t,label,send}}/>
      <Control scope="*" data={data.management} {...{ send, t }} />
      <button onClick={() => send({ op: 'GLOBAL', paused: !g.paused, revision: g.revision })}>
        {g.paused ? t('Resume globally', 'استئناف الجميع') : t('Pause globally', 'إيقاف الجميع')}
      </button>
      <p>
        {t(
          'Evaluation access only. License changes require owner reactivation. Changing limits or pausing invalidates queued work.',
          'وصول للتقييم فقط. يلزم تفعيل المالك بعد تغيير الترخيص. تغيير الحدود أو الإيقاف يلغي المهام المنتظرة.'
        )}
      </p>
      <label>{t('Search restaurants on this page','بحث في مطاعم الصفحة')}<input type="search" value={filter} onChange={e=>change(e.target.value)}/></label>
      {!tenants.length&&<p>{t('No matching restaurants.','لا توجد مطاعم مطابقة.')}</p>}
      {tenants.map((r) => {
        const c = data.controls.find((x) => x.scope === r.id);
        const agents = data.instances.filter((x) => x.restaurantId === r.id);
        const used = data.metrics
          .filter((x) => agents.some((a) => a.id === x.principal))
          .reduce((v, m) => v + m.used, 0);
        return (
          <details key={r.id} className={s.surface}>
            <summary>
              {r.name} · {r.slug} · {r.status} · {used} / {c?.quota ?? '—'}
            </summary>
            <form
              className={s.fields}
              key={c?.revision}
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.target.elements;
                send({
                  op: 'TENANT',
                  restaurantId: r.id,
                  revision: c?.revision || 0,
                  quota: +f.quota.value,
                  paused: f.paused.checked,
                });
              }}
            >
              <label>
                {t('Tenant tasks / month', 'مهام المطعم شهرياً')}
                <input name="quota" type="number" min="0" max="50000" required defaultValue={c?.quota ?? 250} />
              </label>
              <label>
                <input name="paused" type="checkbox" defaultChecked={c?.paused} /> {t('Paused', 'متوقف')}
              </label>
              <button>{t('Update restaurant', 'تحديث المطعم')}</button>
            </form>
            <Control scope={r.id} data={data.management} {...{ send, t }} />
            {data.definitions.map((d) => {
              const a = agents.find((x) => x.kind === d.kind);
              return (
                <details key={d.kind}>
                  <summary>
                    {label(d.kind)} · v{d.version} ·{' '}
                    {a?.active
                      ? t('Active', 'نشط')
                      : a?.licensed
                        ? t('Paused', 'متوقف')
                        : t('Unassigned', 'غير معين')}
                  </summary>
                  <p>
                    {d.department} · {d.capabilities.join(' / ')} · {t('Policy', 'السياسة')} {a?.revision ?? '—'}
                  </p>
                  <p>{d.requires.join(' + ')}</p>
                  {a?.passId && <p>{t('Dated entitlement. Restrict access in Packages before clearing this binding.', 'استحقاق مؤقت. قيد الوصول في الباقات قبل إزالة الربط.')}</p>}
                  <form
                    className={s.fields}
                    key={a?.revision}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = e.target.elements;
                      send({
                        op: 'LICENSE',
                        restaurantId: r.id,
                        kind: d.kind,
                        licensed: f.licensed.checked,
                        revision: a?.revision || 0,
                        quota: +f.quota.value,
                        ceiling: +f.level.value,
                      });
                    }}
                  >
                    <label>
                      <input type="checkbox" name="licensed" disabled={!!a?.passId} defaultChecked={!a?.passId && a?.licensed} />{' '}
                      {t('Evaluation access', 'وصول للتقييم')}
                    </label>
                    <label>
                      {t('Tasks / month', 'المهام شهرياً')}
                      <input
                        name="quota"
                        type="number"
                        min="0"
                        max="10000"
                        required
                        defaultValue={a?.quota ?? 50}
                      />
                    </label>
                    {d.version === 5 ? (
                      <label>
                        {label(5)}
                        <input name="level" readOnly value="5" />
                      </label>
                    ) : (
                      <Authority {...{ label, t }} value={a?.ceiling || 1} />
                    )}
                    <button>{a?.passId ? t('Clear inactive binding','إزالة الربط غير النشط') : t('Save access', 'حفظ الوصول')}</button>
                  </form>
                  <Usage t={t} m={data.metrics.find((x) => x.principal === a?.id)} />
                  {data.failures
                    .filter((x) => x.principal === a?.id)
                    .map((x, i) => (
                      <p key={i}>
                        {label(x.state)} · {x.finished} · {x.failure} × {x.attempts}
                      </p>
                    ))}
                </details>
              );
            })}
          </details>
        );
      })}
      <details>
        <summary>{t('Recent access audit', 'سجل الوصول الأخير')}</summary>
        {data.audit.map((x) => (
          <p key={x.id}>
            {x.createdAt} · {x.scope} · {x.operation} v{x.revision} · {x.actor}
          </p>
        ))}
      </details>
    </>
  );
}

export default function AgentCenter({ slug }) {
  const lang = useLanguage(),
    ar = lang === 'ar',
    t = (en, arabic) => (ar ? arabic : en),
    label = (k) => (words[k] || roles[k])?.[ar ? 1 : 0] || k;
  const [page, setPage] = useState(0),
    [view, switchView] = useState('history'),
    [refresh, update] = useState(0);
  const [data, save] = useState(null),
    [busy, wait] = useState(true),
    [notice, tell] = useState('');
  const url =
    (slug
      ? '/api/restaurant-admin/agents?restaurantSlug=' + encodeURIComponent(slug) + '&'
      : '/api/platform/agents?evaluation=1&') +
    'page=' +
    page +
    '&view=' +
    view;
  useEffect(() => {
    let current = true;
    fetch(url, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const body = await res.json();
        if (current) save(body.data);
      })
      .catch(() => {
        if (current) {
          save(null);
          tell('error');
        }
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, [url, refresh]);
  function reload(n = page) {
    wait(true);
    tell('');
    setPage(n);
    update((v) => v + 1);
  }
  async function send(body) {
    wait(true);
    try {
      const res = await fetch(body.action==='SPECIALIST'?endpoint(slug):url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      tell(res.ok ? 'saved' : 'error');
    } catch {
      tell('error');
    }
    update((v) => v + 1);
  }
  return (
    <div className={s.center} dir={ar ? 'rtl' : 'ltr'} lang={lang} data-agents="">
      <div className={s.top}>
        <div>
          <small>
            {slug || 'aldayaa'} / {t('Operations', 'العمليات')}
          </small>
          <h1>{slug ? t('Digital workforce', 'القوى العاملة الرقمية') : t('Agent operations', 'إدارة الوكلاء')}</h1>
        </div>
        <button disabled={busy} onClick={() => reload()}>
          {t('Refresh', 'تحديث')}
        </button>
      </div>
      <div role="status" className={s.message}>
        {busy
          ? t('Updating…', 'جارٍ التحديث…')
          : notice === 'saved'
            ? t('Saved', 'تم الحفظ')
            : notice
              ? t(
                  'Unavailable. Check input, permissions, limits or changed records.',
                  'تعذر التنفيذ. راجع المدخلات والصلاحيات والحدود وتحديثات السجل.'
                )
              : ''}
        {data?.controls.some((c) => c.paused) && slug && t(' Service paused', ' الخدمة متوقفة')}
      </div>
      <fieldset disabled={busy}>
        {data?.governance&&<a href="#privacy">{t('Privacy','الخصوصية')} · {data.governance.open.length} </a>}
        {data?.integrations&&<a href="#integrations">{t('Integration Center','مركز التكامل')}</a>}
        {data &&
          (slug ? (
            <Owner
              {...{ data, slug, t, label, send, view }}
              setView={(v) => {
                switchView(v);
                reload(0);
              }}
            />
          ) : (
            <Platform {...{ data, t, label, send }} />
          ))}
        {slug&&data&&!data.standalone&&<SpecialRegister slug={slug}/>}
        {data?.governance&&<PrivacyControls data={data.governance} platform={!slug} {...{t,send}}/>}
        {data && <IntegrationCenter {...{data,send,t,label}}/>}
        {data && (
          <div className={s.row}>
            <button disabled={!page} onClick={() => reload(page - 1)}>
              {t('Previous', 'السابق')}
            </button>
            {page + 1}
            <button
              disabled={(view === 'open' ? data.actions : data.jobs || data.tenants).length < (slug ? 20 : 10)}
              onClick={() => reload(page + 1)}
            >
              {t('Next', 'التالي')}
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}
