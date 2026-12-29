'use client';
import GuestRequests from './GuestRequests';
import { useState } from 'react';
import { useLanguage } from './Language';
export default function NoticePreferences({ slug }) {
  const [result, set] = useState('');
  const ar = useLanguage() === 'ar',
    l = (a, b) => (ar ? b : a);
  async function save(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)),
      { kind, reference, phone, ...choice } = data;
    try {
      const r = await fetch('/api/notification-preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantSlug: slug,
          kind,
          reference,
          phone,
          preference: { ...choice, enabled: choice.enabled === 'yes' },
        }),
      });
      if (!r.ok) throw Error();
      set(l('Preference saved', 'تم حفظ التفضيل'));
    } catch {
      set(l('Check reference and contact details', 'تحقق من المرجع وبيانات الاتصال'));
    }
  }
  return (
    <details className="mx-auto w-full max-w-2xl px-5 py-4">
      <summary className="cursor-pointer underline">
        {l('Manage notice preferences', 'إدارة تفضيلات الإشعارات')}
      </summary>
      <p className="my-3">
        {l(
          'Choose one channel per purpose or withdraw consent. Local simulation only. Delivery and marketing are disabled.',
          'اختر قناة لكل غرض أو اسحب موافقتك. المحاكاة المحلية فقط متاحة. الإرسال والتسويق معطلان.'
        )}
      </p>
      <form className="grid gap-3 [&>*]:min-w-0 [&>*]:rounded-lg [&>*]:border [&>*]:p-3" onSubmit={save}>
        <select name="kind" aria-label={l('Type', 'النوع')}>
          <option value="ORDER">{l('Order', 'طلب')}</option>
          <option value="RESERVATION">{l('Reservation', 'حجز')}</option>
        </select>
        <input name="reference" placeholder={l('Reference', 'المرجع')} required />
        <input name="phone" placeholder={l('Original phone', 'رقم الهاتف الأصلي')} required />
        <select name="purpose" aria-label={l('Purpose', 'الغرض')}>
          <option value="TRANSACTIONAL">{l('Service updates', 'تحديثات الخدمة')}</option>
          <option value="MARKETING">{l('Marketing', 'التسويق')}</option>
        </select>
        <select name="channel" aria-label={l('Channel', 'القناة')}>
          <option value="LOCAL">{l('Local simulation', 'محاكاة محلية')}</option>
          <option>EMAIL</option>
          <option>SMS</option>
          <option>WHATSAPP</option>
        </select>
        <input
          name="recipient"
          placeholder={l('Optional new phone (+country) or email', 'هاتف جديد مع رمز الدولة أو بريد إلكتروني')}
        />
        <select name="locale" defaultValue={ar ? 'ar' : 'en'} aria-label={l('Language', 'اللغة')}>
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
        <select name="enabled" aria-label={l('Consent', 'الموافقة')}>
          <option value="no">{l('Withdraw consent', 'سحب الموافقة')}</option>
          <option value="yes">
            {l('I consent to this purpose and channel', 'أوافق على هذا الغرض وهذه القناة')}
          </option>
        </select>
        <button className="bg-emerald-900 text-white">{l('Save', 'حفظ')}</button>
      </form>
      <p role="status">{result}</p>
      <GuestRequests slug={slug} t={l}/>
    </details>
  );
}
