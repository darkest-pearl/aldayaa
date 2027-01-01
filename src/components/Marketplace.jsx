'use client';
import { useState } from 'react';
import { capability,recommendations } from '../lib/integration-registry';
import { roles } from './ServiceNames';
import { useLanguage } from './Language';
import s from './Marketplace.module.css';

const groups = ['', 'OPERATIONS', 'FINANCE', 'WORKFORCE', 'GUEST', 'COORDINATION'];
const terms = {
  SERVICE: 'Individual service|خدمة فردية',
  SAAS: 'Software only|البرمجيات فقط',
  OPERATIONS: 'Operations|التشغيل',
  FINANCE: 'Finance & administration|المالية والإدارة',
  WORKFORCE: 'Workforce & HR|الموارد البشرية',
  GUEST: 'Guest experience & revenue|تجربة العميل والإيرادات',
  COORDINATION: 'Coordination|التنسيق',
  ENTERPRISE: 'Enterprise|المؤسسات',
  tasks: 'Tasks per period|المهام للفترة',
  monthly: 'Monthly safety cap|الحد الشهري',
  concurrent: 'Open tasks|المهام المتزامنة',
  children: 'Delegated reviews|المراجعات المفوضة',
  objectives: 'Objectives|الأهداف',
  requests: 'Interpretations|طلبات التفسير',
  input: 'Input tokens|رموز الإدخال',
  output: 'Output tokens|رموز الإخراج',
  micros: 'Cost ceiling (micros)|حد التكلفة بالميكرو',
  MONTHLY: 'Monthly|شهري',
  ANNUAL: 'Annual|سنوي',
  TRIAL: 'Trial|تجربة',
  MANUAL: 'Manual|يدوي',
  SANDBOX: 'Simulation|محاكاة',
  PUBLISHED: 'Published for simulation|منشور للمحاكاة',
  DRAFT: 'Draft|مسودة',
  REVIEWED: 'Reviewed|تمت المراجعة',
  SUSPENDED: 'Suspended|معلق',
  WITHDRAWN: 'Withdrawn|مسحوب',
  RETIRED: 'Retired|متقاعد',
  REVOKED: 'Revoked|ملغى',
  ACTIVE: 'Active|نشط',
  EXPIRED: 'Expired|منتهي',
};
export const labels = (ar) => (key) => terms[key]?.split('|')[Number(ar)] || key;
function Mode({spec, ar}) {
 if(!spec)return <small>{ar?'وحدات النظام الداخلية':'Native software'}</small>;
 return <p>{spec.mode==='HYBRID'?(ar?'مطابقة المخزون الهجين':'Hybrid stock match'):(ar?'مستقل':'Standalone')} · {spec.domain} v{spec.version} · {spec.providers.join(' / ')} · {ar?'لقطة تجريبية كاملة خلال ساعة، للقراءة فقط بعد تصريح المالك':'Complete synthetic snapshot within one hour, read only with owner permission'}</p>
}
export function OfferDetail({ o, ar }) {
  const l = labels(ar),
    d = o.data;
  return (
    <div className={s.detail}>
      <b>
        {ar ? d.ar : d.en} · v{o.number}
      </b>
      <p>{ar ? d.limitationsAr : d.limitationsEn}</p>
      <p>{ar ? d.termsAr : d.termsEn}</p>
      {o.kind&&<Mode spec={d.connection} ar={ar}/>}
      {d.requires.length > 0 && (
        <p>
          {ar ? 'يتطلب' : 'Requires'} · <bdi>{d.requires.join(' · ')}</bdi>
        </p>
      )}
      {d.modules.length > 0 && (
        <p>
          {ar ? 'البرامج المشمولة' : 'Included software'} · <bdi>{d.modules.join(' · ')}</bdi>
        </p>
      )}
      {o.kind && (
        <p>
          {ar ? 'حد الصلاحية' : 'Authority ceiling'} · {d.ceiling} ·{' '}
          <bdi>{d.connection?recommendations[o.kind][+ar]:d.manifest.capabilities.join(' · ')}</bdi>
        </p>
      )}
      {o.family !== 'SAAS' && (
        <dl className={s.measures}>
          {Object.entries(d.limits).map(([k, v]) => (
            <div key={k}>
              <dt>{l(k)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
export function QuoteServices({ market }) {
  const ar = useLanguage() === 'ar';
  if (!market?.length) return null;
  return (
    <section dir={ar ? 'rtl' : 'ltr'} className={s.box}>
      <h3>{ar ? 'شروط الخدمات التجريبية' : 'Synthetic service terms'}</h3>
      <p>
        {ar
          ? 'تفعيل المالك مطلوب. لا معالجة خارجية ولا رسوم إضافية.'
          : 'Owner activation required. External reasoning and overage billing are disabled.'}
      </p>
      {market.map(({ offer, services }) => (
        <div key={offer.id}>
          <OfferDetail o={offer} ar={ar} />
          {!offer.kind && services.map((o) => <OfferDetail key={o.id} o={o} ar={ar} />)}
        </div>
      ))}
    </section>
  );
}
export function OfferChoices({ offers = [], pricing }) {
  const ar = useLanguage() === 'ar';
  const l = labels(ar);
  if (!offers.length && !pricing?.market?.length) return null;
  return (
    <fieldset className={s.box} dir={ar ? 'rtl' : 'ltr'}>
      <legend>{ar ? 'خدمات المحاكاة' : 'Simulation offers'}</legend>
      <p>
        {ar
          ? 'اختر الخدمات للفترة القادمة. إلغاء التحديد يزيل الخدمة من العرض الجديد.'
          : 'Select services for this term. Unchecked services are omitted from the new offer.'}
      </p>
      {offers.map((o) => (
        <details key={o.id}>
          <summary>
            <bdi>
              {ar ? o.data.ar : o.data.en} · v{o.number} · {l(o.data.interval)} · {o.data.currency}{' '}
              {o.data.recurring}
            </bdi>
          </summary>
          <label>
            <input
              type="checkbox"
              name="offer"
              value={o.id}
              defaultChecked={pricing?.market?.some((x) => x.offer.id === o.id)}
            />{' '}
            {ar ? 'إدراج' : 'Include'} · {o.code}
          </label>
          <OfferDetail o={o} ar={ar} />
          {o.data.members.map((i) => (
            <p key={i}>{offers.find((x) => x.id === i)?.data[ar ? 'ar' : 'en']}</p>
          ))}
        </details>
      ))}
    </fieldset>
  );
}
export function AccessLedger({ rows = [], bind, restrict, instances = [] }) {
  const ar = useLanguage() === 'ar',
    l = labels(ar),
    t = (en, a) => (ar ? a : en);
  if (!rows.length) return null;
  return (
    <div className={s.box} dir={t('ltr', 'rtl')} data-service-ledger="">
      <h3>{t('Service periods & usage', 'فترات الخدمات والاستهلاك')}</h3>
      {rows.map((p) => {
        const a = instances.find((i) => i.kind === p.kind);
        const left = (k) =>
          Math.max(0, Math.min(p.limits[k], p.shared[k]) - Number(k === 'micros' ? p.cost : p[k]));
        return (
          <details key={p.id}>
            <summary>
              {roles[p.kind][+ar]} · {l(p.source)} ·{' '}
              {p.live
                ? p.activated
                  ? t('Mandate enabled', 'التفويض مفعل')
                  : t('Inactive mandate', 'التفويض غير مفعل')
                : p.state === 'ACTIVE'
                  ? t('Outside term or blocked', 'خارج الفترة أو محظورة')
                  : l(p.state)}{' '}
              · {p.remaining} {t('tasks left', 'مهام متبقية')}
            </summary>
            <p>
              <bdi>
                {p.startsAt} → {p.endsAt}
              </bdi>
            </p>
            <p>
              {p.connection&&<span>{p.connection.mode} · {p.connection.domain} · </span>}{l(p.family)} ·{' '}
              <bdi>
                {p.code} v{p.edition}
              </bdi>{' '}
              · {t('Service revision', 'نسخة الخدمة')} {p.number}
            </p>
            <p>
              {t('Admissions', 'المهام المقبولة')} {p.tasks}/{p.limits.tasks} · {t('Package', 'الباقة')}{' '}
              {p.poolUsed}/{p.shared.tasks} · {l('monthly')} {p.monthly}/{p.limits.monthly} · {l('concurrent')}{' '}
              {p.pending}/{p.limits.concurrent}
            </p>
            <p>
              {l('children')} {p.children}/{p.limits.children} · {l('objectives')} {p.objectives}/
              {p.limits.objectives} · {t('Failed / cancelled', 'فشل / إلغاء')} {p.failed} / {p.cancelled}
            </p>
            {p.version === 5 && (
              <>
                <p>{t('Remaining this period', 'المتبقي للفترة')}</p>
                {['requests', 'input', 'output', 'micros'].map((k) => (
                  <p key={k}>
                    {l(k)} · {left(k)}
                  </p>
                ))}
                <p>
                  {t('Reserved / reported / uncertain', 'محجوز / مبلغ / غير مؤكد')} {p.reserved} / {p.reported} /{' '}
                  {p.uncertain}
                </p>
              </>
            )}
            <p>
              {t('Mean queue / processing', 'متوسط الانتظار / المعالجة')} {p.queueMs ?? '—'} / {p.latency ?? '—'} ms
            </p>
            {bind && p.live && !p.bound && a?.licensed && !a.passId && (
              <p>
                {t(
                  'Existing evaluation takes precedence. Ask the platform owner to release it before switching.',
                  'ترخيص التقييم الحالي له الأولوية. اطلب من مالك المنصة إلغاءه قبل التبديل.'
                )}
              </p>
            )}
            {bind && p.live && !p.bound && (!a?.licensed || a.passId) && (
              <button type="button" onClick={() => bind({ op: 'BIND', id: p.id, revision: a?.revision || 0 })}>
                {t('Select entitlement, then configure mandate', 'اختر الاستحقاق ثم اضبط التفويض')}
              </button>
            )}
            {restrict && p.state !== 'REVOKED' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  restrict({ action: 'RESTRICT', id: p.id, ...Object.fromEntries(new FormData(e.currentTarget)) });
                }}
              >
                <input
                  required
                  name="reason"
                  aria-label={t('Reason', 'السبب')}
                  placeholder={t('Reason', 'السبب')}
                />
                <select name="state" aria-label={t('Action', 'الإجراء')}>
                  {p.state === 'ACTIVE' && <option value="SUSPENDED">{l('SUSPENDED')}</option>}
                  <option value="REVOKED">{l('REVOKED')}</option>
                </select>
                <button>{t('Restrict this period', 'تقييد هذه الفترة')}</button>
              </form>
            )}
          </details>
        );
      })}
    </div>
  );
}
export default function Marketplace({ marketplace, passes, act, busy }) {
  const ar = useLanguage() === 'ar',
    l = labels(ar),
    t = (en, a) => (ar ? a : en);
  const [q, search] = useState(''),
    [group, choose] = useState(''),
    [list, update] = useState([]);
  if (!marketplace) return null;
  const { definitions, offers } = marketplace;
  const catalog = [
    ...definitions.flatMap((d) => {
      const variants = offers.filter((o) => o.kind === d.kind);
      return (variants.length ? variants : [null]).map((o) => ({
        key: o?.id || d.kind,
        name: roles[d.kind][+ar],
        intro: roles[d.kind][2 + +ar],
        group: d.version===6?'OPERATIONS':groups[d.version],
        d,
        o,
      }));
    }),
    ...offers
      .filter((o) => !o.kind)
      .map((o) => ({
        key: o.id,
        name: ar ? o.data.ar : o.data.en,
        intro: ar ? o.data.limitationsAr : o.data.limitationsEn,
        group: 'PACK',
        o,
      })),
  ];
  const visible = catalog.filter(
    (x) =>
      (!group || x.group === group) &&
      [
        x.name,
        x.intro,
        x.key,
        x.d?.kind,
        x.o?.data.en,
        x.o?.data.ar,
        ...(x.d?.requires || x.o.data.requires),
        ...(x.d?.capabilities || []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  const selected = catalog.filter((x) => list.includes(x.key));
  return (
    <section data-market="" className={s.box} dir={t('ltr', 'rtl')}>
      <div className={s.head}>
        <div>
          <small>{t('FIRST-PARTY SERVICES', 'خدمات المنصة')}</small>
          <h2>{t('Workforce marketplace', 'سوق القوى العاملة')}</h2>
        </div>
        <b>
          {definitions.length} {t('agents', 'وكيلاً')}
        </b>
      </div>
      <p>
        {t(
          'Evaluation and simulation only. Each service needs its software modules, owner activation and departmental approvals. External reasoning is disabled.',
          'للتقييم والمحاكاة فقط. تتطلب كل خدمة وحدات البرامج وتفعيل المالك وموافقات القسم. التفسير الخارجي معطل.'
        )}
      </p>
      <AccessLedger rows={passes} />
      <input
        type="search"
        value={q}
        onChange={(e) => search(e.target.value)}
        placeholder={t('Search agents, capabilities or software', 'ابحث عن وكيل أو مهمة أو برنامج')}
        aria-label={t('Search services', 'بحث الخدمات')}
      />
      <nav className={s.chips} aria-label={t('Departments', 'الأقسام')}>
        {[...groups, 'PACK'].map((k) => (
          <button key={k} aria-pressed={group === k} onClick={() => choose(k)}>
            {k === 'PACK' ? t('Packages', 'الباقات') : k ? l(k) : t('All', 'الكل')}
          </button>
        ))}
      </nav>
      {selected.length > 0 && (
        <section className={s.compare}>
          <h3>{t('Compare selection', 'مقارنة الاختيارات')}</h3>
          <div className={s.grid}>
            {selected.map(({ key, name, d, o }) => (
              <article key={key}>
                <b>{name}</b>
                {d&&<Mode spec={o?.data.connection} ar={ar}/>}<p>{(o?.data.requires || d.requires).join(' · ')}</p>
                <p>
                  {o
                    ? o.data.limits.tasks + ' ' + l('tasks')
                    : t('Allowance by evaluation license', 'الحصة حسب ترخيص التقييم')}
                </p>
                <button onClick={() => update(list.filter((k) => k !== key))}>{t('Remove', 'إزالة')}</button>
              </article>
            ))}
          </div>
          <button className={s.primary} disabled={busy} onClick={() => act({ action: 'shortlist', items: list })}>
            {t('Request a custom quotation', 'طلب عرض مخصص')}
          </button>
        </section>
      )}
      <p aria-live="polite">
        {visible.length} {t('results', 'نتائج')}
      </p>
      <div className={s.grid}>
        {visible.map(({ key, name, intro, d, group, o }) => (
          <article key={key} data-listing="">
            <small>{d ? l(group) + ' · v' + d.version : l(o.family) + ' · v' + o.number}</small>
            <h3>{name}</h3>
            {o && (
              <small>
                {l(o.data.interval)} · {o.data.currency} · v{o.number}
              </small>
            )}
            <p>{o?.data.connection?recommendations[d.kind][+ar]:intro}</p>
            {d&&<Mode spec={o?.data.connection} ar={ar}/>}
            {d&&capability[d.kind]&&!o?.data.connection&&<small>{t('Standalone evaluation supported','يدعم التقييم المستقل')} · {capability[d.kind]} {d.kind==='INVENTORY'&&t('and hybrid','وهجين')}</small>}
            <p className={s.badge}>{o ? l(o.state) : t('Available for evaluation', 'متاح للتقييم')}</p>
            <details>
              <summary>{t('Scope & requirements', 'النطاق والمتطلبات')}</summary>
              {d && !o?.data.connection && (
                <>
                  <p>
                    {t('Levels', 'المستويات')} {d.version === 5 ? '5' : o ? '1–' + o.data.ceiling : '1–4'}
                  </p>
                  <p>
                    <bdi>{d.capabilities.join(' · ')}</bdi>
                  </p>
                  <p>
                    {t('Requires', 'يتطلب')} · <bdi>{d.requires.join(' · ')}</bdi>
                  </p>
                </>
              )}
              {o && (
                <>
                  <p>
                    {l(o.data.interval)} · {o.data.currency} {o.data.recurring} + {o.data.setup}{' '}
                    {t('setup', 'تأسيس')}
                  </p>
                  <OfferDetail o={o} ar={ar} />
                  {o.data.members.map((i) => {
                    const member = offers.find((x) => x.id === i);
                    return (
                      member && (
                        <p key={i}>
                          {roles[member.kind][+ar]} v{member.number}
                        </p>
                      )
                    );
                  })}
                </>
              )}
            </details>
            <button
              aria-pressed={list.includes(key)}
              disabled={!list.includes(key) && list.length >= 4}
              onClick={() => update(list.includes(key) ? list.filter((k) => k !== key) : [...list, key])}
            >
              {list.includes(key) ? t('Selected', 'محدد') : t('Compare', 'مقارنة')}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
