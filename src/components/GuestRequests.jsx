'use client';
import { useState } from 'react';
export default function GuestRequests({ slug, t }) {
  const [mode, set] = useState('CASE'),
    [result, tell] = useState(''),
    [terms, offer] = useState(null),
    [busy, wait] = useState(false);
  const options = {
    CASE: {
      INQUIRY: ['Inquiry', 'استفسار'],
      DELAY: ['Delay', 'تأخير'],
      WRONG_ORDER: ['Incorrect order', 'طلب غير صحيح'],
      INCOMPLETE: ['Incomplete service', 'خدمة ناقصة'],
      REFUND: ['Request refund review', 'طلب مراجعة استرداد'],
      RECOVERY: ['Service recovery', 'معالجة الخدمة'],
      FOOD_SAFETY: ['Food safety', 'سلامة الغذاء'],
      INJURY: ['Injury', 'إصابة'],
      EMERGENCY: ['Emergency', 'طوارئ'],
      MISCONDUCT: ['Serious misconduct', 'سوء سلوك خطير'],
    },
    FEEDBACK: {
      SERVICE: ['Service', 'الخدمة'],
      PRAISE: ['Praise', 'إشادة'],
      QUALITY: ['Quality', 'الجودة'],
      VALUE: ['Value', 'القيمة'],
      TIMING: ['Timing', 'التوقيت'],
    },
  };
  return (
    <details className="my-4">
      <summary>
        {t('Guest support, feedback & evaluation loyalty', 'دعم الضيوف والملاحظات والولاء التجريبي')}
      </summary>
      <p>
        {t(
          'For urgent concerns alert the person in charge immediately. This form is not monitored in real time. Omit personal details.',
          'للحالات العاجلة أبلغ المسؤول فورا. لا تتم مراقبة النموذج لحظيا. تجنب التفاصيل الشخصية.'
        )}
      </p>
      <form
        className="grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            { reference, phone, kind, ...fields } = Object.fromEntries(new FormData(form));
          const request =
            mode === 'JOIN'
              ? terms
                ? { op: 'JOIN', program: terms.program, confirm: true }
                : { op: 'TERMS' }
              : { op: mode, ...fields };
          wait(true);
          try {
            const res = await fetch('/api/notification-preferences', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ restaurantSlug: slug, reference, phone, kind, request }),
            });
            if (!res.ok) throw Error();
            const data = (await res.json()).data;
            if (data.program) {
              offer(data);
              tell('');
              return;
            }
            tell(
              data.urgent
                ? t(
                    'Escalated internally. Please alert staff directly.',
                    'تم التصعيد داخليا. أبلغ الموظفين مباشرة.'
                  )
                : t(
                    'Recorded for internal use. No payment or reward issued.',
                    'تم التسجيل الداخلي فقط بلا دفعة أو مكافأة.'
                  )
            );
            form.reset();
            offer(null);
          } catch {
            offer(null);
            tell(t('Check details and service availability.', 'تحقق من التفاصيل وتوفر الخدمة.'));
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          {t('Purpose', 'الغرض')}
          <select
            disabled={busy}
            value={mode}
            onChange={(e) => {
              set(e.target.value);
              offer(null);
              tell('');
            }}
          >
            <option value="CASE">{t('Support', 'الدعم')}</option>
            <option value="FEEDBACK">{t('Feedback', 'ملاحظات')}</option>
            <option value="JOIN">{t('Review synthetic loyalty terms', 'مراجعة شروط الولاء التجريبي')}</option>
            <option value="EXIT">{t('Withdraw loyalty participation', 'الانسحاب من الولاء')}</option>
          </select>
        </label>
        <fieldset disabled={busy} onChange={() => offer(null)} className="grid gap-2">
          <label>
            {t('Source', 'المصدر')}
            <select key={mode} name="kind">
              <option value="ORDER">{t('Order', 'طلب')}</option>
              {options[mode] && <option value="RESERVATION">{t('Reservation', 'حجز')}</option>}
            </select>
          </label>
          <label>
            {t('Original reference', 'المرجع الأصلي')}
            <input required name="reference" autoComplete="off" />
          </label>
          <label>
            {t('Original phone', 'الهاتف الأصلي')}
            <input required type="tel" name="phone" autoComplete="off" />
          </label>
        </fieldset>
        {options[mode] && (
          <label>
            {t('Topic', 'الموضوع')}
            <select key={mode} name="topic">
              {Object.entries(options[mode]).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(...v)}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === 'FEEDBACK' && (
          <label>
            {t('Comment', 'تعليق')}
            <textarea required name="text" maxLength={300} />
          </label>
        )}
        {terms && (
          <label>
            <input type="checkbox" required />{' '}
            {t(
              'I opt in for this order only. One evaluation point per item, no cash or redemption. Eligibility threshold',
              'أوافق لهذا الطلب فقط. نقطة تجريبية لكل وحدة بلا قيمة نقدية أو استبدال. حد الأهلية'
            )}{' '}
            {terms.threshold} · v{terms.version}
          </label>
        )}
        <button className="bg-emerald-900 p-2 text-white" disabled={busy}>
          {terms ? t('Confirm participation', 'تأكيد المشاركة') : t('Continue', 'متابعة')}
        </button>
      </form>
      <p role="status">{result}</p>
    </details>
  );
}
