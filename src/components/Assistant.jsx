'use client';
import { useEffect, useState, useRef } from 'react';
import { useLanguage } from './Language';
import { displayMinor } from '../lib/money';
import s from './Assistant.module.css';

async function api(url, body, signal) {
  const res = await fetch(url, {
    signal,
    cache: 'no-store',
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!res.ok) throw Error();
  return (await res.json()).data;
}
export default function Assistant({ slug, staff = false, currency, onAdd }) {
  const locale = useLanguage();
  const [lang, setLang] = useState(locale),
    [settings, setSettings] = useState(null);
  const [result, setResult] = useState(null),
    [message, setMessage] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const prior = useRef(),
    controller = useRef();
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  const notes = {
    NONE: '',
    MILD: t('Mild', 'قليل البهارات'),
    NO_SALT: t('No salt', 'بدون ملح'),
    SAUCE_SIDE: t('Sauce on the side', 'الصلصة جانباً'),
  };
  const base = '/api/restaurant-admin/',
    query = '?restaurantSlug=' + encodeURIComponent(slug);
  const url = staff ? base + 'assistant' + query : '/api/assistant';
  const fallback = t(
    staff ? 'Unavailable. Use your reporting screens.' : 'Unable to help. Order from the menu below or ask staff.',
    staff ? 'استخدم صفحات التقارير حالياً' : 'استخدم القائمة أدناه أو اسأل الموظفين'
  );
  useEffect(() => {
    const c = new AbortController();
    if (staff)
      api(url, null, c.signal)
        .then(setSettings)
        .catch(() => {});
    return () => {
      c.abort();
      controller.current?.abort();
    };
  }, [staff, url]);
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    const c = (controller.current = new AbortController());
    try {
      await fn(c.signal);
    } catch {
      prior.current = undefined;
      setNotice(fallback);
    } finally {
      setBusy(false);
    }
  }
  function ask(e) {
    e.preventDefault();
    const budget = new FormData(e.currentTarget).get('budget') || undefined;
    setResult(null);
    run(async (signal) => {
      const data = await api(
        url,
        {
          message,
          language: lang,
          previous: prior.current,
          ...(!staff && { restaurantSlug: slug, budget, currency }),
        },
        signal
      );
      prior.current = data.retention === 'SESSION' ? message.slice(0, 160) : undefined;
      setMessage('');
      setResult(data);
    });
  }
  function draft(row) {
    if (
      !confirm(
        t('Create an internal purchase draft for ', 'إنشاء مسودة شراء داخلية ') +
          row.name +
          ' · ' +
          row.suggested +
          ' ' +
          row.unit +
          '?'
      )
    )
      return;
    run(async (signal) => {
      await api(
        base + 'service' + query,
        {
          action: 'WORK',
          section: 'PROCUREMENT',
          input: { op: 'DRAFT', id: row.id, quantity: String(row.suggested) },
        },
        signal
      );
      setResult(null);
      setNotice(t('Draft created. Review in Procurement.', 'راجع المسودة في المشتريات'));
    });
  }
  const examples = staff
    ? {
        SALES: t('Average sales', 'المبيعات'),
        KITCHEN: t('Preparation time', 'التحضير'),
        BOOKINGS: t('Reservations', 'الحجوزات'),
        DEMAND: t('Demand forecast', 'التوقعات'),
        STOCK: t('Inventory', 'المخزون'),
        BUY: t('Reorder', 'الشراء'),
        WASTE: t('Waste', 'الهدر'),
        BOOKS: t('Profit', 'الربح'),
        LABOR: t('Labor costs', 'الأجور'),
      }
    : {
        MENU: t('Recommend a meal', 'اقترح وجبة'),
        CART: t('Order for 2, sauce on the side', 'اطلب ٢ صلصة جانباً'),
      };
  const policy = settings?.policy;
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const data = {
      enabled: form.has('enabled'),
      notes: form.has('notes'),
      languages: form.getAll('languages'),
      ...Object.fromEntries(['about', 'contact', 'priority', 'retention'].map((k) => [k, form.get(k)])),
    };
    run(async (signal) => {
      const { version } = await api(url, { version: settings.version, policy: data }, signal);
      setSettings({ ...settings, policy: data, version });
      prior.current = undefined;
      setResult(null);
      setNotice(t('Saved', 'تم الحفظ'));
    });
  }
  return (
    <section className={s.panel} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} data-assistant="">
      <header>
        <h2>{staff ? t('Restaurant assistant', 'مساعد المطعم') : t('Help me choose', 'ساعدني في الاختيار')}</h2>
        <button type="button" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
          {lang === 'ar' ? 'English' : 'العربية'}
        </button>
      </header>
      <p>
        {t(
          'AI may process keywords and public menu names externally. Leave out personal details. Only one prior question may be held here until you clear it or leave.',
          'قد تُعالج الكلمات وأسماء الأطباق المنشورة خارجياً. تجنب المعلومات الشخصية. قد نحفظ السؤال السابق هنا حتى المسح أو المغادرة.'
        )}
      </p>
      {!staff && (
        <p>
          <strong>
            {t(
              'Ingredients and allergens are unverified. Check with staff before ordering.',
              'المكونات ومسببات الحساسية غير مؤكدة. راجع الموظفين قبل الطلب.'
            )}
          </strong>
        </p>
      )}
      <div>
        {Object.entries(examples).map(
          ([k, v]) =>
            (!staff || settings?.tools.includes(k)) && (
              <button key={k} type="button" onClick={() => setMessage(v)}>
                {v}
              </button>
            )
        )}
      </div>
      <form onSubmit={ask}>
        <input
          required
          autoComplete="off"
          aria-label={t('Question', 'سؤال')}
          value={message}
          maxLength={420}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            staff
              ? t('Ask about your reports', 'اسأل عن التقارير')
              : t('Try “Add 2 grills without salt”', 'مثلاً أضف ٢ مشاوي بدون ملح')
          }
        />
        {!staff && (
          <input
            aria-label={t('Budget', 'الميزانية')}
            inputMode="decimal"
            name="budget"
            placeholder={t('Budget · ', 'الميزانية · ') + currency}
            maxLength={18}
          />
        )}
        <button disabled={busy} type="submit">
          {busy ? '…' : t('Ask', 'اسأل')}
        </button>
        <button
          type="button"
          onClick={() => {
            controller.current?.abort();
            setResult(null);
            setMessage('');
            prior.current = undefined;
            setNotice('');
          }}
        >
          {t('Clear', 'مسح')}
        </button>
      </form>
      <div role="status">{notice}</div>
      {!staff && (
        <details>
          <summary>{t('Digital waiter · optional suggestions', 'النادل الرقمي · اقتراحات اختيارية')}</summary>
          <p>
            {t(
              'Requires an active waiter service. You choose which items to add.',
              'يتطلب تفعيل خدمة النادل. اختر ما تريد إضافته.'
            )}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget));
              setResult(null);
              run(async (signal) =>
                setResult(
                  await api(
                    url,
                    {
                      restaurantSlug: slug,
                      op: 'WAITER',
                      quantity: +f.quantity,
                      preference: f.preference,
                      budget: f.limit || undefined,
                      language: lang,
                      currency,
                    },
                    signal
                  )
                )
              );
            }}
          >
            <label>
              {t('Selection', 'الاختيار')}
              <select name="preference">
                <option value="FEATURED">{t('Featured', 'مختارات')}</option>
                <option value="PRICE">{t('Lowest price', 'الأقل سعرا')}</option>
                <option value="DIETARY">{t('Dietary or allergy question', 'سؤال عن الغذاء أو الحساسية')}</option>
              </select>
            </label>
            <label>
              {t('Quantity per item', 'كمية كل صنف')}
              <input name="quantity" required type="number" min="1" max="12" defaultValue="1" />
            </label>
            <label>
              {t('Suggestion budget', 'ميزانية المقترحات')} {currency}
              <input name="limit" inputMode="decimal" />
            </label>
            <button disabled={busy}>{t('Suggest items', 'اقترح أصنافا')}</button>
          </form>
        </details>
      )}
      {result && (
        <article aria-live="polite">
          {result.synthetic && <small>{t('Synthetic test · no model call', 'اختبار محلي بلا نموذج')}</small>}
          {result.about && <p>{result.about}</p>}
          {result.tool === 'STAFF' && (
            <p>{t('Ask the team for help or narrow your question.', 'يرجى سؤال الفريق أو تحديد سؤالك.')}</p>
          )}
          {result.items?.map((item) => (
            <div key={item.id} className={s.dish}>
              <div>
                <strong>
                  {item.quantity} × {item.name}
                </strong>{' '}
                ·{' '}
                <bdi>
                  {currency} {item.lineTotal}
                </bdi>
                <p>{item.description}</p>
                {notes[item.note]}
              </div>
              <button
                type="button"
                onClick={() => {
                  onAdd({
                    id: item.id,
                    quantity: item.quantity,
                    name: item.name,
                    price: Number(displayMinor(item.amount, currency)),
                    preparationNotes: notes[item.note],
                  });
                  setResult({ ...result, items: result.items.filter((x) => x.id !== item.id) });
                  setNotice(
                    t(
                      'Added. Review quantities and notes in your cart before checkout.',
                      'تمت الإضافة. راجع الكميات والملاحظات في السلة قبل التأكيد.'
                    )
                  );
                }}
              >
                {t('Add to my cart', 'أضف إلى سلتي')}
              </button>
            </div>
          ))}
          {result.contact && (
            <p>
              {t('Contact staff', 'تواصل مع المطعم')} · <bdi>{result.contact}</bdi>
            </p>
          )}
          {result.rows && (
            <>
              <h3>
                {result.tool} · {result.scope} · {result.currency}
              </h3>
              <p>
                {result.source} ·{' '}
                {result.from
                  ? result.from + ' – ' + result.to + ' ' + result.zone
                  : result.days + t(' days', ' يوم')}{' '}
                · {result.asOf}
              </p>
              <p>
                {t('Money in minor units. For review only.', 'الأموال بأصغر وحدة نقدية. للمراجعة فقط.')}{' '}
                {result.partial && t('Partial evidence. Check source records.', 'بيانات جزئية. راجع السجلات.')}
              </p>
              {result.scope === 'ESTIMATE' && (
                <p>
                  {t(
                    'Compare the latest 14 days to the previous 14. Next week assumes a steady four-week average with at least 7 active days and 20 orders for demand. No seasonality adjustment. A dash means insufficient evidence. Reorder uses stocking thresholds and pending supplies.',
                    'آخر ١٤ يوماً مقابل السابقة. تقدير الأسبوع المقبل متوسط أربعة أسابيع بسبعة أيام نشطة و٢٠ طلباً على الأقل للطلب بلا تعديل موسمي. الشرطة تعني نقص البيانات. الشراء حسب الحدود والكميات المنتظرة.'
                  )}
                </p>
              )}
              {!result.rows.length && t('No eligible data', 'لا توجد بيانات متاحة')}
              {result.rows.map((r, i) => (
                <div className={s.dish} key={i}>
                  <dl>
                    {Object.entries(r)
                      .filter(([k]) => k !== 'id')
                      .map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{String(v ?? '—')}</dd>
                        </div>
                      ))}
                  </dl>
                  {result.tool === 'BUY' && r.suggested > 0 && (
                    <button disabled={busy} type="button" onClick={() => draft(r)}>
                      {t('Review draft', 'مراجعة المسودة')}
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </article>
      )}
      {policy && (
        <details>
          <summary>{t('Assistant settings', 'إعدادات المساعد')}</summary>
          <form onSubmit={save} key={settings.version}>
            {['enabled', 'notes'].map((k) => (
              <label key={k}>
                <input type="checkbox" defaultChecked={policy[k]} name={k} />
                {k === 'enabled' ? t('Enable', 'تفعيل') : t('Allow preparation requests', 'اقتراح ملاحظات التحضير')}
              </label>
            ))}
            {['ar', 'en'].map((k) => (
              <label key={k}>
                <input type="checkbox" defaultChecked={policy.languages.includes(k)} value={k} name="languages" />
                {k}
              </label>
            ))}
            <label>
              {t('Public information', 'معلومات عامة')}
              <textarea name="about" defaultValue={policy.about} maxLength={300} />
            </label>
            <label>
              {t('Staff contact', 'للتواصل')}
              <input name="contact" defaultValue={policy.contact} maxLength={100} />
            </label>
            <label>
              {t('Prioritize', 'الأولوية')}
              <select name="priority" defaultValue={policy.priority}>
                <option value="PRICE">{t('Lowest price', 'الأقل سعراً')}</option>
                <option value="FEATURED">{t('Featured', 'مميز')}</option>
              </select>
            </label>
            <label>
              {t('Context', 'السياق')}
              <select name="retention" defaultValue={policy.retention}>
                <option value="NONE">{t('None', 'بدون')}</option>
                <option value="SESSION">{t('Last question on this page', 'آخر سؤال في الصفحة')}</option>
              </select>
            </label>
            <button type="submit" disabled={busy}>
              {t('Save', 'حفظ')}
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
