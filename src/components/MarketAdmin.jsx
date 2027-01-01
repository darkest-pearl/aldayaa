'use client';
import { useEffect, useState } from 'react';
import { useLanguage } from './Language';
import { roles } from './ServiceNames';
import { currencies } from '../lib/money';
import { AccessLedger, OfferDetail, labels } from './Marketplace';
import s from './Marketplace.module.css';

function Editor({ db, modules, prev, save, ar }) {
  const [family, setFamily] = useState(prev?.family || 'SERVICE');
  const t = (en, a) => (ar ? a : en),
    l = labels(ar);
  const d = prev?.data;
  const service = family === 'SERVICE',
    saas = family === 'SAAS';
  const keys = [
    'tasks',
    'monthly',
    'concurrent',
    'objectives',
    'children',
    'requests',
    'input',
    'output',
    'micros',
  ];
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (k) => f.get(k);
    const body = Object.fromEntries(f);
    delete body.member;
    delete body.module;
    for (const k of keys) delete body[k];
    save({
      ...body,
      action: 'OFFER',
      previous: prev?.id || null,
      family,
      mode:service?value('mode'):'NATIVE',
      kind: service ? prev?.kind || value('kind') : null,
      members: f.getAll('member'),
      modules: f.getAll('module'),
      ceiling: Number(value('ceiling') || 1),
      limits: Object.fromEntries(keys.map((k) => [k, Number(value(k))])),
    });
  }
  return (
    <form onSubmit={submit} className={s.editor}>
      <h3>
        {prev ? t('Next revision', 'نسخة جديدة') : t('Draft a service or package', 'إنشاء مسودة خدمة أو باقة')}
      </h3>
      <div className={s.grid}>
        <label>
          {t('Type', 'النوع')}
          <select value={family} disabled={!!prev} onChange={(e) => setFamily(e.target.value)}>
            {['SERVICE', 'SAAS', 'OPERATIONS', 'FINANCE', 'WORKFORCE', 'GUEST', 'COORDINATION', 'ENTERPRISE'].map(
              (k) => (
                <option key={k} value={k}>
                  {l(k)}
                </option>
              )
            )}
          </select>
        </label>
        {service && (
          <>
            <label>
              {t('Agent', 'الوكيل')}
              <select required disabled={!!prev} name="kind" defaultValue={prev?.kind || ''}>
                <option value="">—</option>
                {db.definitions.map((x) => (
                  <option key={x.kind} value={x.kind}>
                    {roles[x.kind][+ar]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Operating mode','وضع التشغيل')}
              <select name="mode" defaultValue={d?.connection?.mode||'NATIVE'}>
                <option value="NATIVE">{t('Native','داخلي')}</option>
                <option value="EXTERNAL">{t('External · level 1','خارجي · المستوى الأول')}</option>
                <option value="HYBRID">{t('Hybrid inventory · level 1','مخزون هجين · المستوى الأول')}</option>
              </select>
            </label>
            <label>
              {t('Level ceiling · 5 only for General Manager', 'حد الصلاحيات · ٥ للمدير العام فقط')}
              <input type="number" name="ceiling" min="1" max="5" required defaultValue={d?.ceiling} />
            </label>
          </>
        )}
        {Object.entries({
          en: 'English name',
          ar: 'الاسم بالعربية',
          termsEn: 'Support, renewal and cancellation',
          termsAr: 'الدعم والتجديد والإلغاء',
          limitationsEn: 'Limitations',
          limitationsAr: 'القيود',
        }).map(([k, v]) => (
          <label key={k}>
            {v}
            <input required name={k} dir="auto" defaultValue={d?.[k]} />
          </label>
        ))}
        <label>
          {t('Currency', 'العملة')}
          <select name="currency" defaultValue={d?.currency}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          {t('Interval', 'الدورة')}
          <select name="interval" defaultValue={d?.interval}>
            {['MONTHLY', 'ANNUAL'].map((k) => (
              <option key={k} value={k}>
                {l(k)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Synthetic setup', 'تأسيس تجريبي')}
          <input name="setup" inputMode="decimal" defaultValue={d?.setup} required />
        </label>
        <label>
          {t('Synthetic recurring', 'دوري تجريبي')}
          <input name="recurring" inputMode="decimal" defaultValue={d?.recurring} required />
        </label>
      </div>
      {!service && !saas && (
        <fieldset>
          <legend>
            {t('Published service revisions · same currency and interval', 'نسخ منشورة بنفس العملة والدورة')}
          </legend>
          {db.offers
            .filter((x) => x.kind)
            .map((o) => (
              <label key={o.id}>
                <input type="checkbox" name="member" value={o.id} defaultChecked={d?.members.includes(o.id)} />{' '}
                {ar ? o.data.ar : o.data.en} v{o.number} · {o.data.currency} · {l(o.data.interval)}
              </label>
            ))}
        </fieldset>
      )}
      {(saas || family === 'ENTERPRISE') && (
        <fieldset>
          <legend>
            {t(
              'Included modules · enter zero on matching quote rows',
              'الوحدات المشمولة · ضع صفراً في سطور العرض المقابلة'
            )}
          </legend>
          {modules.map((m) => (
            <label key={m.key}>
              <input type="checkbox" name="module" value={m.key} defaultChecked={d?.modules.includes(m.key)} />{' '}
              {m.label}
            </label>
          ))}
        </fieldset>
      )}
      {!saas && (
        <>
          <p>
            {t(
              'Use zero to disable a resource. Only General Manager can include interpretations. Package limits also apply across all members.',
              'القيمة صفر تمنع الاستخدام. التفسير للمدير العام فقط. حدود الباقة مشتركة بين الخدمات.'
            )}
          </p>
          <div className={s.grid}>
            {keys.map((k) => (
              <label key={k}>
                {l(k)}
                <input name={k} type="number" min="0" required defaultValue={d?.limits[k] ?? 0} />
              </label>
            ))}
          </div>
        </>
      )}
      <button className={s.primary}>{t('Save draft', 'حفظ المسودة')}</button>
    </form>
  );
}
export default function MarketAdmin({ modules, tenant }) {
  const ar = useLanguage() === 'ar',
    t = (e, a) => (ar ? a : e),
    l = labels(ar);
  const [view, set] = useState(null),
    [page, go] = useState(0),
    [n, refresh] = useState(0),
    [busy, lock] = useState(false),
    [msg, notice] = useState(''),
    [draft, edit] = useState(null);
  const url = '/api/platform/commercial';
  const restaurantId = tenant?.id || '';
  const key = url + '?market=1&restaurantId=' + encodeURIComponent(restaurantId) + '&page=' + page + '&n=' + n;
  const db = view?.key === key ? view.data : null;
  useEffect(() => {
    const c = new AbortController();
    fetch(key, { signal: c.signal, cache: 'no-store' })
      .then((r) => r.json())
      .then((r) => {
        if (!c.signal.aborted) set({ key, data: r.data, error: !r.success });
      })
      .catch(() => {
        if (!c.signal.aborted) set({ key, error: true });
      });
    return () => c.abort();
  }, [key]);
  async function save(body) {
    if (busy) return;
    lock(true);
    notice('');
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      edit(null);
      notice(t('Saved', 'تم الحفظ'));
      refresh((n) => n + 1);
    } catch {
      notice(
        t('Check the version, dependencies, limits and period.', 'تحقق من النسخة والمتطلبات والحدود والفترة.')
      );
    } finally {
      lock(false);
    }
  }
  const stats = {
    evaluations: t('Evaluation licenses', 'تراخيص التقييم'),
    dated: t('Current dated grants', 'المنح ضمن الفترة'),
    synthetic: t('Eligible simulations', 'المحاكاة المؤهلة'),
    stale: t('Stale tasks', 'المهام القديمة'),
    exceptions: t('Open billing reviews', 'مراجعات الفوترة'),
  };
  return (
    <details className={s.box} dir={ar ? 'rtl' : 'ltr'} data-market-admin="">
      <summary>{t('Agent services & packages', 'خدمات الوكلاء والباقات')}</summary>
      <p role="status">{msg || (!db ? (view?.error ? t('Unavailable', 'غير متاح') : '…') : '')}</p>
      {db && (
        <fieldset disabled={busy}>
          <p>
            {t(
              'Evaluation and local simulations only. Publication does not qualify a service for sale.',
              'للتقييم والمحاكاة المحلية فقط. النشر لا يعني التأهيل للبيع.'
            )}
          </p>
          <dl className={s.measures}>
            {Object.entries(stats).map(([k, v]) => (
              <div key={k}>
                <dt>{v}</dt>
                <dd>{db.stats[k]}</dd>
              </div>
            ))}
          </dl>
          {tenant && db.control ? (
            <>
              <h3>{tenant.name}</h3>
              <AccessLedger rows={db.passes} restrict={(v) => save({ ...v, restaurantId })} />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  save({
                    ...f,
                    action: 'PASS',
                    restaurantId,
                    startsAt: new Date(f.startsAt).toISOString(),
                    endsAt: new Date(f.endsAt).toISOString(),
                  });
                }}
              >
                <label>
                  {t('Service', 'الخدمة')}
                  <select required name="id">
                    {db.offers
                      .filter((x) => x.kind)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {ar ? o.data.ar : o.data.en} v{o.number}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {t('Grant', 'المنحة')}
                  <select name="source">
                    <option value="TRIAL">{l('TRIAL')}</option>
                    <option value="MANUAL">{l('MANUAL')}</option>
                  </select>
                </label>
                <label>
                  {t('Start (local)', 'البداية محلياً')}
                  <input type="datetime-local" required name="startsAt" />
                </label>
                <label>
                  {t('Exclusive end (local)', 'النهاية غير شاملة محلياً')}
                  <input type="datetime-local" required name="endsAt" />
                </label>
                <label>
                  {t('Approval reference', 'مرجع الموافقة')}
                  <input required name="reason" />
                </label>
                <button>{t('Authorize dated access', 'اعتماد صلاحية مؤقتة')}</button>
              </form>
            </>
          ) : (
            <>
              <button onClick={() => edit(draft ? null : {})}>
                {draft ? t('Close', 'إغلاق') : t('New draft', 'مسودة جديدة')}
              </button>
              {draft && (
                <Editor key={draft.id || 'new'} prev={draft.id ? draft : null} {...{ ar, db, modules, save }} />
              )}
              {db.revisions.map((o) => (
                <details key={o.id}>
                  <summary>
                    {ar ? o.data.ar : o.data.en} · v{o.number} · {l(o.state)}
                  </summary>
                  <p>
                    {l(o.family)} · {o.data.currency} {o.data.setup} + {o.data.recurring} · {l(o.data.interval)}
                  </p>
                  <OfferDetail o={o} ar={ar} />
                  <p>
                    {o.data.members
                      .map((id) => db.offers.find((m) => m.id === id)?.data[ar ? 'ar' : 'en'] || id)
                      .join(' · ')}
                  </p>
                  <button onClick={() => edit(o)}>{t('Revise', 'تعديل')}</button>
                  {db.control &&
                    (
                      {
                        DRAFT: ['REVIEWED', 'WITHDRAWN'],
                        REVIEWED: ['PUBLISHED', 'WITHDRAWN'],
                        PUBLISHED: ['SUSPENDED', 'WITHDRAWN'],
                        SUSPENDED: ['RETIRED'],
                        WITHDRAWN: ['RETIRED'],
                      }[o.state] || []
                    ).map((state) => (
                      <button key={state} onClick={() => save({ action: 'STATUS', state, id: o.id })}>
                        {l(state)}
                      </button>
                    ))}
                </details>
              ))}
              <button disabled={!page} onClick={() => go(page - 1)}>
                {t('Previous', 'السابق')}
              </button>
              <button disabled={db.revisions.length < 30} onClick={() => go(page + 1)}>
                {t('Next', 'التالي')}
              </button>
            </>
          )}
        </fieldset>
      )}
    </details>
  );
}
