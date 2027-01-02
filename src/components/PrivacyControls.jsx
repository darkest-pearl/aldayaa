'use client';
import { useState } from 'react';
import s from './AgentCenter.module.css';

const arabic = {
  TASK: 'التقارير والأدلة',
  FEED: 'المزامنة',
  APPLICANT: 'المتقدمون',
  GUEST: 'الضيوف',
  GUIDE: 'المعرفة',
  NOTICE: 'الإشعارات',
  DOCUMENT: 'الوثائق',
  USAGE: 'الاستخدام',
  AUDIT: 'التدقيق',
  EMPLOYEE: 'الموظفون',
  FINANCE: 'المحاسبة',
  CONTRACT: 'العقود',
  BOUNDARY: 'ضوابط المنصة',
  POLICY: 'السياسة',
  HOLD: 'حفظ',
  RELEASE: 'رفع الحفظ',
  REQUEST: 'طلب',
  REVIEW: 'مراجعة',
  ASSESS: 'تقييم',
  EXECUTE: 'تنفيذ',
  LEGAL: 'قانوني',
  INVESTIGATION: 'تحقيق',
  ACCESS: 'وصول',
  EXPORT: 'تصدير',
  DELETE: 'حذف',
  PRESERVE: 'احتفاظ',
  DENY: 'رفض',
  REFER: 'إحالة',
  TEST_ONLY: 'اختبار فقط',
  TEST_DELETED: 'حذف تجريبي',
  HELD: 'محفوظ',
};
export default function PrivacyControls({ data: d, send, t, platform }) {
  const [category, select] = useState('APPLICANT');
  const name = (k) => t(k?.replaceAll('_', ' '), arabic[k] || k);
  const by = (x) => x.category === category;
  const boundary = d.policies.find((x) => by(x) && x.kind === 'BOUNDARY'),
    policy = d.policies.find((x) => by(x) && x.kind === 'POLICY');
  const valid = policy && policy.data.boundary === boundary?.id;
  const act = (op, fields) => send({ action: 'GOVERN', category, op, ...fields });
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      effective = f.get('effective');
    if (platform)
      act('BOUNDARY', {
        min: +f.get('min'),
        max: +f.get('max'),
        effective,
        test: f.has('test'),
        version: boundary?.data.version || 0,
      });
    else
      act('POLICY', { boundary: boundary.id, days: +f.get('days'), effective, version: policy?.data.version || 0 });
  }
  return (
    <details id="privacy" className={s.surface}>
      <summary>
        {t('Data retention and requests', 'الاحتفاظ بالبيانات والطلبات')} · {d.open.length}
      </summary>
      <p>
        {t(
          'Requests require human review. No evidence is erased by a request.',
          'تتطلب الطلبات مراجعة بشرية. لا يحذف الطلب أي دليل.'
        )}
      </p>
      <label>
        {t('Category', 'الفئة')}
        <select value={category} onChange={(e) => select(e.target.value)}>
          {d.categories.map((k) => (
            <option value={k} key={k}>
              {name(k)}
            </option>
          ))}
        </select>
      </label>
      <p>
        {boundary ? (
          <>
            v{boundary.data.version} · {boundary.data.min}–{boundary.data.max} {t('days', 'يوم')} ·{' '}
            {boundary.data.effective}
          </>
        ) : (
          t('Awaiting platform policy', 'بانتظار سياسة المنصة')
        )}
      </p>
      {!platform && (
        <p>
          {valid ? (
            <>
              v{policy.data.version} · {policy.data.days} {t('days from', 'يوم من')} {policy.data.effective}
            </>
          ) : (
            t('No matching policy', 'لا توجد سياسة مطابقة')
          )}
        </p>
      )}
      {(platform || boundary) && (
        <form key={category} onSubmit={submit} className={s.fields}>
          {platform ? (
            <>
              <label>
                {t('Minimum days', 'أقل عدد أيام')}
                <input type="number" required name="min" min="1" />
              </label>
              <label>
                {t('Maximum days', 'أقصى عدد أيام')}
                <input type="number" required name="max" min="1" />
              </label>
              {d.synthetic && category === 'APPLICANT' && (
                <label>
                  <input name="test" type="checkbox" />
                  {t('Allow synthetic deletion tests', 'السماح باختبار الحذف')}
                </label>
              )}
            </>
          ) : (
            <label>
              {t('Retention days', 'أيام الحفظ')}
              <input name="days" type="number" min={boundary.data.min} max={boundary.data.max} required />
            </label>
          )}
          <label>
            {t('Effective from', 'ساري من')}
            <input type="date" required name="effective" />
          </label>
          <button>{t('Approve revision', 'اعتماد الإصدار')}</button>
        </form>
      )}
      {!platform && (
        <>
          {valid && (
            <button onClick={() => act('ASSESS', { policy: policy.id })}>{t('Dry run', 'تقييم دون تنفيذ')}</button>
          )}
          <p>{name('HOLD')}</p>
          {['LEGAL', 'INVESTIGATION'].map((reason) => (
            <button key={reason} onClick={() => act('HOLD', { reason })}>
              {name(reason)}
            </button>
          ))}
          <p>{name('REQUEST')}</p>
          {['ACCESS', 'EXPORT', 'DELETE'].map((type) => (
            <button key={type} onClick={() => act('REQUEST', { type })}>
              {name(type)}
            </button>
          ))}
          {d.open.filter(by).map((x) => (
            <article key={x.id}>
              <b>
                {name(x.data.type || x.data.reason)} · {x.id.slice(-8)}
              </b>{' '}
              {x.kind === 'HOLD' ? (
                <button onClick={() => act('RELEASE', { id: x.id })}>{name('RELEASE')}</button>
              ) : (
                ['PRESERVE', 'REFER', 'DENY'].map((result) => (
                  <button key={result} onClick={() => act('REVIEW', { id: x.id, result })}>
                    {name(result)}
                  </button>
                ))
              )}
            </article>
          ))}
        </>
      )}
      <h3>{t('Recent decisions', 'القرارات الأخيرة')}</h3>
      {d.history.filter(by).map((x) => (
        <p key={x.id}>
          {new Date(x.createdAt).toLocaleString(t('en', 'ar'))} · {name(x.kind)} · {x.data.version || x.data.count}{' '}
          {name(x.data.status || x.data.result || x.data.reason || x.data.type || '')}
          {x.data.status === 'TEST_ONLY' && x.data.count > 0 && d.synthetic && (
            <button
              onClick={() => {
                if (window.confirm(t('Delete this assessed synthetic batch?', 'حذف الدفعة التجريبية المقيّمة؟')))
                  act('EXECUTE', { assessment: x.id });
              }}
            >
              {t('Delete test batch', 'حذف الدفعة التجريبية')}
            </button>
          )}
        </p>
      ))}
    </details>
  );
}
