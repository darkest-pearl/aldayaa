'use client';
import { useState, useEffect } from 'react';
import { useLanguage } from './Language';
import { topics } from '../lib/manager-contract';
import { term } from './ManagerLabels';
import s from './AgentCenter.module.css';
import m from './Management.module.css';

export function useDesk(url, enabled = true) {
  const [data, save] = useState(null),
    [version, set] = useState(0),
    [message, tell] = useState(''),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch(url, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = (await r.json()).data;
        if (live) save({ url, result });
      })
      .catch(() => {
        if (live) {
          save(null);
          tell('error');
        }
      });
    return () => {
      live = false;
    };
  }, [enabled, url, version]);
  function refresh() {
    save(null);
    set((v) => v + 1);
  }
  async function send(body) {
    lock(true);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error();
      const result = (await response.json()).data;
      tell(result?.mode || 'saved');
      refresh();
      return true;
    } catch {
      tell('error');
      refresh();
      return false;
    } finally {
      lock(false);
    }
  }
  return { data: data?.url === url ? data.result : null, refresh, send, busy, message };
}
export function Feedback({ t, status }) {
  return (
    <p role="status">
      {status.busy
        ? t('Saving…', 'جار الحفظ')
        : status.message === 'error'
          ? t(
              'Check access, dates, limits and the current revision.',
              'تحقق من الصلاحية والتواريخ والحدود والإصدار الحالي.'
            )
          : status.message === 'DETERMINISTIC'
            ? t(
                'Reasoning unavailable. The deterministic review remains available.',
                'التفسير غير متاح. المراجعة المبنية على القواعد متاحة.'
              )
            : status.message
              ? t('Saved', 'تم الحفظ')
              : ''}
    </p>
  );
}
export default function GuideLibrary({ slug, manager = false, label }) {
  const ar = useLanguage() === 'ar',
    t = (en, a) => (ar ? a : en),
    w = (k) => term(t, k);
  const [open, show] = useState(false),
    [q, search] = useState(''),
    [page, go] = useState(0),
    [prior, revise] = useState(null);
  const url =
    '/api/restaurant-admin/' +
    (manager ? 'service?section=GUIDES' : 'agents?view=GUIDES') +
    '&restaurantSlug=' +
    encodeURIComponent(slug) +
    '&page=' +
    page +
    '&q=' +
    encodeURIComponent(q);
  const desk = useDesk(url, open),
    d = desk.data;
  const send = (b) => desk.send({ action: 'GUIDE', ...b });
  return (
    <section className={s.center + ' ' + m.desk} data-guides dir={ar ? 'rtl' : 'ltr'}>
      <button
        aria-expanded={open}
        onClick={() => {
          show(!open);
          desk.refresh();
        }}
      >
        {t('Procedure library', 'مكتبة الإجراءات')}
      </button>
      {open && (
        <fieldset disabled={desk.busy}>
          <Feedback t={t} status={desk} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              search(new FormData(e.currentTarget).get('q'));
              go(0);
              desk.refresh();
            }}
          >
            <label>
              {t('Search procedures or sources', 'ابحث في الإجراءات والمصادر')}
              <input name="q" maxLength={80} type="search" />
            </label>
            <button>{t('Search', 'بحث')}</button>
          </form>
          {d && (
            <>
              <details key={prior?.id || 'new'} open={!!prior}>
                <summary>{prior ? t('Revise procedure', 'تعديل الإجراء') : t('New draft', 'مسودة جديدة')}</summary>
                <p>
                  {t(
                    'Keep private records out of procedures. Text is reference material only.',
                    'لا تدرج السجلات الخاصة. النص مرجع فقط.'
                  )}
                </p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const values = Object.fromEntries(new FormData(e.currentTarget));
                    if (await send({ ...values, op: 'DRAFT', previous: prior?.id })) revise(null);
                  }}
                >
                  <div className={m.stack}>
                    <label>
                      {t('Title', 'العنوان')}
                      <input required name="title" defaultValue={prior?.title} maxLength={90} />
                    </label>
                    <label>
                      {t('Source', 'المصدر')}
                      <input required name="attribution" defaultValue={prior?.attribution} maxLength={140} />
                    </label>
                    {Object.entries({
                      topic: topics,
                      capability: d.capabilities,
                      classification: d.owner ? ['INTERNAL', 'MANAGEMENT'] : ['INTERNAL'],
                    }).map(([k, choices]) => (
                      <label key={k}>
                        {k === 'topic'
                          ? t('Topic', 'الموضوع')
                          : k === 'capability'
                            ? t('Service scope', 'نطاق الخدمة')
                            : t('Visibility', 'الرؤية')}
                        <select name={k} defaultValue={prior?.[k]}>
                          {choices
                            .filter((x) => !prior || k === 'topic' || x === prior[k])
                            .map((x) => (
                              <option key={x} value={x}>
                                {k === 'capability' && label ? label(x) : w(x)}
                              </option>
                            ))}
                        </select>
                      </label>
                    ))}
                    <label>
                      {t('Effective', 'ساري من')}
                      <input type="date" name="effective" required defaultValue={d.today} />
                    </label>
                    <label>
                      {t('Expires after', 'ينتهي بعد')}
                      <input type="date" required name="expiry" min={d.today} />
                    </label>
                  </div>
                  <label>
                    {t('Procedure text', 'نص الإجراء')}
                    <textarea required name="body" rows={4} defaultValue={prior?.body} maxLength={1800} />
                  </label>
                  <button>{t('Save draft', 'حفظ المسودة')}</button>
                  {prior && (
                    <button type="button" onClick={() => revise(null)}>
                      {t('Cancel', 'إلغاء')}
                    </button>
                  )}
                </form>
              </details>
              {d.rows.map((r) => (
                <article className={m.sheet} key={r.id}>
                  <strong>
                    {r.title} · v{r.version}
                  </strong>{' '}
                  <span className={m.status}>{w(r.state)}</span>
                  <p>
                    {label ? label(r.capability) : w(r.capability)} · {w(r.topic)} · {w(r.classification)} ·{' '}
                    {r.attribution}
                  </p>
                  <small>
                    {r.effective} — {r.expiry} {r.expiry < d.today && w('EXPIRED')}
                  </small>
                  <p className={m.copy} dir="auto">
                    {r.body}
                  </p>
                  <button onClick={() => revise(r)}>{t('New revision', 'إصدار جديد')}</button>
                  {(r.state === 'DRAFT'
                    ? ['REVIEW', ...(d.owner ? ['ARCHIVE'] : [])]
                    : !d.owner
                      ? []
                      : r.state === 'REVIEW'
                        ? ['APPROVE', 'WITHDRAW']
                        : r.state === 'APPROVED'
                          ? ['WITHDRAW', ...(r.expiry < d.today ? ['ARCHIVE'] : [])]
                          : r.state === 'WITHDRAWN'
                            ? ['ARCHIVE']
                            : []
                  ).map((op) => (
                    <button key={op} onClick={() => send({ op, id: r.id })}>
                      {w(op)}
                    </button>
                  ))}
                </article>
              ))}
              <button disabled={!page} onClick={() => go(page - 1)}>
                {t('Previous', 'السابق')}
              </button>
              <button disabled={!d.more} onClick={() => go(page + 1)}>
                {t('Next', 'التالي')}
              </button>
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
