'use client';
import {taxResponse} from '../../../../../lib/confirm-tax';
import { Workbench, Pager } from './Workbench';
import { submission } from '../../../../../lib/submission';
import { useEffect, useState } from 'react';
import { useLanguage } from '../../../../../components/Language';
import { displayMinor } from '../../../../../lib/money';
import { canTransitionOrderStatus } from '../../../../../lib/order-status';

const ar = {
  collections: 'صافي التحصيل بالوحدات الصغرى',
  method: 'الطريقة',
  net: 'الصافي',
  DRAWER: 'تسوية الصندوق',
  STOCK: 'مراقبة المخزون',
  PROCUREMENT: 'المشتريات',
  NOTICES: 'الإشعارات',
  BULLETIN: 'النشر والتواصل',
  'Check inputs': 'راجع المدخلات',
  'Check open shift and currency': 'تحقق من الوردية والعملة',
  'Exceeds collection': 'تجاوز المبلغ المحصل',
  'Invalid purchase transition': 'راجع مرحلة طلب الشراء',
  'Excess receipt': 'كمية زائدة',
  'Check delivery': 'تحقق من الكميات وسبب التلف',
  'Reason required': 'السبب مطلوب',
  'Already decided': 'تم اتخاذ القرار',
  'Resolve requests first': 'راجع طلبات التصحيح أولاً',
  'Check line precision': 'راجع دقة التكلفة والكمية',
  'Refresh suggestion': 'حدث الاقتراح',
  'Shift closed': 'الوردية مغلقة',
  'Exceeds consumption': 'تجاوزت الكمية المستهلكة',
  'Insufficient stock': 'مخزون غير كافٍ',
  'Invalid currency, amount or minor-unit precision': 'راجع العملة والمبلغ وعدد الكسور',
  Forbidden: 'غير مصرح',

  TABLES: '\u0627\u0644\u0637\u0627\u0648\u0644\u0627\u062a',
  WAITER: 'النادل',
  KITCHEN: 'المطبخ',
  CASHIER: 'الصندوق',
  MENU: 'القائمة',
  INVENTORY: 'المخزون',
  RESERVATIONS: 'الحجوزات',
  REPORTS: 'التقارير',
  NEW: 'جديد',
  ACCEPTED: 'قبول',
  IN_PROGRESS: 'بدء التحضير',
  READY: 'جاهز',
  COMPLETED: 'تم التقديم',
  CANCELLED: 'إلغاء',
  CUSTOMER: 'العميل',
  DELIVERY: 'توصيل',
  PICKUP: 'استلام',
  CASH: 'نقداً',
  EXTERNAL_TERMINAL: 'جهاز دفع خارجي',
  CORRECTION: 'طلب تصحيح',
  VOID: 'طلب إبطال',
  MODIFY: 'طلب تعديل',
  CANCEL: 'إلغاء',
  'Stock shortage': 'نقص في المخزون',
  'Check inputs': 'تحقق من البيانات',
  'Refresh this ticket': 'حدّث الطلب',
  'Finish and settle open tickets first': 'أكمل الطلبات وسدد الرصيد أولاً',
  Recorded: 'تم التسجيل',
  'No active tickets': 'لا توجد طلبات',
  Table: 'الطاولة',
  Available: 'متاحة',
  Occupied: 'مشغولة',
  'Close session': 'إنهاء الجلسة',
  'Preparation notes': 'ملاحظات التحضير',
  'Send to kitchen': 'إرسال إلى المطبخ',
  'Order notes': 'ملاحظات الطلب',
  Outstanding: 'المتبقي',
  Collected: 'المحصل',
  Total: 'المجموع',
  'Record collection': 'تسجيل التحصيل',
  Refresh: 'تحديث',
  'Override shortage': 'تجاوز النقص',
  'Low stock': 'مخزون منخفض',
  'Automatic consumption': 'خصم تلقائي',
  'Return stock': 'إرجاع المخزون',
  'Available now': 'متاح الآن',
  'Sold out': 'نفد',
  'Pause 1 hour': 'إيقاف لمدة ساعة',
  Reason: 'السبب',
  Save: 'حفظ',
  'Find reference': 'رقم الطلب',
  'Last 30 days': 'آخر ٣٠ يوماً',
  'Booking rules': 'قواعد الحجز',
  timeZone: 'المنطقة الزمنية',
  bookingMinutes: 'مدة الحجز بالدقائق',
  bookingLead: 'مهلة الحجز بالدقائق',
  bookingCapacity: 'عدد المقاعد',
  'Blocked periods': 'أوقات الحظر',
  Add: 'إضافة',
  'Simulate notices': 'محاكاة الإشعارات',
  'Exceeds balance': 'المبلغ يتجاوز الرصيد',
  'Check stock': 'راجع المخزون',
  'Assigned to me': 'طاولتي',
  Assigned: 'مخصصة',
  Service: 'الخدمة',
  'Unable to load': 'تعذر التحميل',
  Minutes: 'دقائق',
  'Kitchen tickets': 'طلبات المطبخ',
  'Manual collections only': 'تحصيل يدوي فقط',
  'Review historical orders': 'مراجعة الطلبات السابقة',
  'Review menu prices': 'مراجعة أسعار القائمة',
  tickets: 'الطلبات',
  inventory: 'المخزون',
  events: 'الأحداث',
  bookings: 'الحجوزات',
  source: 'المصدر',
  status: 'الحالة',
  currency: 'العملة',
  salesMinor: 'المبيعات بالوحدات الصغرى',
  legacy: 'قديمة',
  prepSeconds: 'ثواني التحضير',
  count: 'العدد',
  kind: 'النوع',
  name: 'الاسم',
  unit: 'الوحدة',
  quantity: 'الكمية',
  guests: 'الضيوف',
  seatMinutes: 'دقائق إشغال المقاعد',
  type: 'النوع',
  Unassigned: 'بلا نادل',
};
const en = {
  collections: 'Net collections in minor units',
  DRAWER: 'Reconciliation',
  STOCK: 'Stock control',
  PROCUREMENT: 'Purchasing',
  NOTICES: 'Communications',
  BULLETIN: 'Publishing',

  TABLES: 'Tables',
  WAITER: 'Waiter',
  KITCHEN: 'Kitchen',
  CASHIER: 'Cashier',
  MENU: 'Availability',
  INVENTORY: 'Stock',
  RESERVATIONS: 'Bookings',
  REPORTS: 'Reports',
  ACCEPTED: 'Accepted',
  IN_PROGRESS: 'Preparing',
  READY: 'Ready',
  COMPLETED: 'Served',
  CANCELLED: 'Cancel',
  NEW: 'New',
  CASH: 'Cash',
  EXTERNAL_TERMINAL: 'External terminal',
  VOID: 'Request void',
  CORRECTION: 'Request correction',
  MODIFY: 'Request change',
  CANCEL: 'Cancel',
  timeZone: 'Time zone',
  bookingMinutes: 'Duration (min)',
  bookingCapacity: 'Seats',
  bookingLead: 'Lead time (min)',
  salesMinor: 'Sales (minor units)',
  prepSeconds: 'Mean prep (s)',
};
const btn = 'rounded-xl bg-emerald-900 px-4 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-40';
const field = 'min-w-0 max-w-full rounded-xl border border-stone-300 bg-white p-3 text-base';
const panel = 'rounded-2xl border border-stone-200 bg-white p-4 shadow-sm space-y-3';
function Reports({ d, t }) {
  return (
    <div className="space-y-4">
      <h2>{t('Last 30 days')}</h2>
      {['tickets', 'collections', 'events', 'inventory', 'bookings'].map((k) => (
        <section className={panel + ' overflow-x-auto'} key={k}>
          <h3 className="text-xl capitalize">{t(k)}</h3>
          <table className="w-full text-start">
            <thead>
              <tr>
                {Object.keys(d[k][0] || {}).map((h) => (
                  <th className="p-2 text-start" key={h}>
                    {t(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d[k].map((row, i) => (
                <tr key={i} className="border-t">
                  {Object.entries(row).map(([key, v]) => (
                    <td key={key} className="p-2">
                      {t(String(v ?? '—'))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p>
        {t('Review historical orders')} · {d.historical} / {t('Review menu prices')} · {d.menuReview}
      </p>
    </div>
  );
}
function Schedule({ policy, t, save }) {
  const [blocks, set] = useState(policy.bookingBlocks);
  return (
    <form
      className={panel}
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        for (const k in data) if (k !== 'timeZone') data[k] = Number(data[k]);
        save({ action: 'SCHEDULE', policy: { ...data, bookingBlocks: blocks } });
      }}
    >
      <h2 className="text-xl">{t('Booking rules')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {['timeZone', 'bookingMinutes', 'bookingLead', 'bookingCapacity'].map((key) => (
          <label className="grid" key={key}>
            {t(key)}
            <input
              className={field}
              name={key}
              required
              type={key === 'timeZone' ? 'text' : 'number'}
              defaultValue={policy[key]}
            />
          </label>
        ))}
      </div>
      <h3>{t('Blocked periods')}</h3>
      {blocks.map((block, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          {['date', 'start', 'end'].map((k) => (
            <input
              key={k}
              aria-label={k}
              className={field}
              type={k === 'date' ? 'date' : 'text'}
              required
              value={block[k]}
              onChange={(e) => set(blocks.map((b, j) => (i === j ? { ...b, [k]: e.target.value } : b)))}
            />
          ))}
          <button type="button" onClick={() => set(blocks.filter((b) => b !== block))}>
            ×
          </button>
        </div>
      ))}
      <button
        className="p-3"
        type="button"
        onClick={() => set([...blocks, { date: '', start: '00:00', end: '24:00' }])}
      >
        {t('Add')}
      </button>
      <button className={btn}>{t('Save')}</button>
    </form>
  );
}
export default function Board({ slug, sections }) {
  const lang = useLanguage(),
    t = (k) => (lang === 'ar' ? ar[k] : en[k]) || k;
  const [section, select] = useState(sections[0]),
    [refresh, reload] = useState(0),
    [d, set] = useState(null),
    [filter, find] = useState(''),
    [message, say] = useState(''),
    [busy, wait] = useState(false),
    [tableId, choose] = useState(''),
    [cart, update] = useState({}),
    [notes, note] = useState(''),
    [now, tick] = useState(0);
  const [pages, page] = useState({});
  const arabic = lang === 'ar';
  const pager = (k, more, q, label) => (
    <Pager
      key={section + k}
      ar={arabic}
      more={more}
      page={pages[k]}
      query={pages[q]}
      label={label}
      change={(v) => {
        page({ ...pages, [k]: v });
        if (k === 'tables') choose('');
      }}
      search={
        q
          ? (v) => {
              page({ ...pages, [k]: 0, [q]: v });
              if (k === 'tables') choose('');
            }
          : null
      }
    />
  );

  const url = '/api/restaurant-admin/service?restaurantSlug=' + encodeURIComponent(slug);
  useEffect(() => {
    let live = true,
      running = false,
      loaded = false;
    async function load() {
      if (!live || running || document.hidden) return;
      running = true;
      try {
        const poll = loaded && ['WAITER', 'CASHIER'].includes(section);
        const r = await fetch(
          url +
            '&' +
            new URLSearchParams({ ...pages, section, reference: filter, tableId, poll: poll ? '1' : '0' }),
          {
            cache: 'no-store',
          }
        );
        const j = await r.json();
        if (!r.ok) throw Error();
        if (live) {
          loaded = true;
          if (tableId && j.data.tables && !j.data.tables.some((t) => t.id === tableId)) choose('');
          set((prev) =>
            poll && prev
              ? {
                  ...j.data,
                  menu: prev.menu,
                  moreMenu: prev.moreMenu,
                }
              : j.data
          );
          tick(Date.now());
        }
      } catch {
        if (live) {
          loaded = false;
          set(null);
          say('Unable to load');
        }
      } finally {
        running = false;
      }
    }
    load();
    document.addEventListener('visibilitychange', load);
    const timer = ['KITCHEN', 'WAITER', 'CASHIER'].includes(section) ? setInterval(load, 20000) : null;
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [section, url, refresh, filter, pages, tableId]);
  async function save(body) {
    if (busy) return;
    if (body.reason === null) return;
    wait(true);
    say('');
    try {
      let intent;
      const work =
        body.action === 'WORK' &&
        ['OPEN', 'IN', 'OUT', 'RECEIVE', 'COUNT', 'ADD', 'REMOVE', 'WASTE', 'SPOILAGE', 'DAMAGE', 'REUSE'].includes(
          body.input.op
        );
      if (work || ['PLACE', 'COLLECT', 'VOID', 'CORRECTION'].includes(body.action)) {
        intent = await submission(url, JSON.stringify(body));
        (work ? body.input : body).submissionKey = intent.key;
      }
      const result = await taxResponse(acceptedTax=>
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({...body,acceptedTax}),
        })
      );
      if (!result.success) {
        say(arabic && !ar[result.error] ? 'Check inputs' : result.error);
        return;
      }
      intent?.done();
      if (body.action === 'PLACE') {
        update({});
        note('');
      }
      say(result.data.reference || (body.action === 'SIMULATE' ? JSON.stringify(result.data) : 'Recorded'));
    } catch {
      say('Unable to load');
    } finally {
      wait(false);
      reload((x) => x + 1);
    }
  }
  const why = () => window.prompt(t('Reason'));
  const waiter = section === 'WAITER',
    cash = section === 'CASHIER';
  const table = d?.tables?.find((r) => r.id === tableId);
  const items = Object.values(cart).filter((i) => i.quantity > 0);
  const change = (id, value) => update({ ...cart, [id]: { id, quantity: 0, ...cart[id], ...value } });
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-6 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">{t('Service')}</h1>
        <button className="p-3 underline" onClick={() => reload((x) => x + 1)}>
          {t('Refresh')}
        </button>
      </div>
      <nav className="flex flex-wrap gap-2">
        {sections.map((k) => (
          <button
            key={k}
            disabled={busy}
            className={section === k ? btn : 'rounded-xl border bg-white px-4 py-3'}
            onClick={() => {
              select(k);
              page({});
              choose('');
              set(null);
              find('');
              update({});
              note('');
              say('');
              reload((x) => x + 1);
            }}
          >
            {t(k)}
          </button>
        ))}
      </nav>
      {message && (
        <p role="status" className="sticky top-2 z-10 rounded-xl bg-amber-100 p-3 text-amber-950">
          {t(message)}
        </p>
      )}
      {d && (
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          {d.manager && ['CASHIER', 'RESERVATIONS'].includes(section) && (
            <button className="underline" onClick={() => save({ action: 'SIMULATE' })}>
              {t('Simulate notices')}
            </button>
          )}
          {d.items && pager('page', d.more, 'q', arabic ? 'اسم الصنف' : 'Item name')}
          {['NOTICES', 'DRAWER'].includes(section) && pager('page', d.more)}
          <Workbench
            section={section}
            d={d}
            save={save}
            ar={arabic}
            slug={slug}
            pager={pager('requests', d.moreRequests)}
          />
          {d.tables && pager('tables', d.moreTables, 'table', arabic ? 'بحث الطاولات' : 'Find table')}
          {d.tables && (
            <div className={panel}>
              <label className="grid gap-1">
                {t('Table')}
                <select
                  className={field}
                  value={tableId}
                  onChange={(e) => {
                    choose(e.target.value);
                    page({ ...pages, page: 0 });
                  }}
                >
                  <option value="">—</option>
                  {d.tables.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} · {t(r.session ? 'Occupied' : 'Available')}{' '}
                      {r.session
                        ? t(r.assigned === 'mine' ? 'Assigned to me' : r.assigned ? 'Assigned' : 'Unassigned')
                        : ''}
                    </option>
                  ))}
                </select>
              </label>
              {table?.session && (d.manager || table.assigned === 'mine') && (
                <button
                  className={btn}
                  onClick={() => save({ action: 'CLOSE', id: table.id, session: table.session })}
                >
                  {t('Close session')}
                </button>
              )}
            </div>
          )}
          {d.menu && pager('dishes', d.moreMenu, 'dish', arabic ? 'بحث الأطباق' : 'Find dish')}
          {d.menu && (
            <div className={panel}>
              <div className="grid max-h-96 gap-3 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
                {d.menu.map((m) => (
                  <div key={m.id} className="space-y-2 rounded-xl bg-stone-100 p-3">
                    <strong>{m.name}</strong>
                    {section === 'MENU' ? (
                      <>
                        <p>
                          {t(
                            !m.isAvailable
                              ? 'Sold out'
                              : m.unavailableUntil && new Date(m.unavailableUntil) > new Date()
                                ? 'Pause 1 hour'
                                : 'Available now'
                          )}{' '}
                          {d.warnings?.some((w) => w.menuItemId === m.id) && t('Check stock')}
                        </p>
                        {['Available now', 'Sold out', 'Pause 1 hour'].map((label, i) => (
                          <button
                            key={i}
                            className="me-3 py-2 underline"
                            onClick={() =>
                              save({
                                action: 'AVAILABILITY',
                                id: m.id,
                                available: i !== 1,
                                until: i === 2 ? new Date(Date.now() + 3600000).toISOString() : null,
                                reason: why(),
                              })
                            }
                          >
                            {t(label)}
                          </button>
                        ))}
                      </>
                    ) : (
                      <div>
                        <div className="flex items-center gap-4">
                          <button
                            className={btn}
                            onClick={() => change(m.id, { quantity: Math.max(0, (cart[m.id]?.quantity || 0) - 1) })}
                          >
                            −
                          </button>
                          {cart[m.id]?.quantity || 0}
                          <button
                            aria-label={'+ ' + m.name}
                            className={btn}
                            onClick={() =>
                              change(m.id, { quantity: Math.min(99, (cart[m.id]?.quantity || 0) + 1) })
                            }
                          >
                            +
                          </button>
                        </div>
                        {!!cart[m.id]?.quantity && (
                          <input
                            className={field + ' mt-2 w-full'}
                            placeholder={t('Preparation notes')}
                            value={cart[m.id]?.preparationNotes || ''}
                            onChange={(e) => change(m.id, { preparationNotes: e.target.value })}
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {(cash || waiter) && (
                <div className="flex flex-wrap gap-3">
                  <input
                    className={field + ' grow'}
                    value={notes}
                    placeholder={t('Order notes')}
                    onChange={(e) => note(e.target.value)}
                  />
                  <button
                    className={btn}
                    disabled={!items.length || (waiter && !table?.isActive)}
                    onClick={() =>
                      save({ action: 'PLACE', source: section, ...(waiter && { tableId }), notes, items })
                    }
                  >
                    {t('Send to kitchen')} · {items.reduce((a, i) => a + i.quantity, 0)}
                  </button>
                </div>
              )}
            </div>
          )}
          {d.orders && (
            <>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  page({ ...pages, page: 0 });
                  find(e.currentTarget.refcode.value.trim());
                  reload((x) => x + 1);
                }}
              >
                <input className={field} name="refcode" placeholder={t('Find reference')} />
                <button className={btn}>{t('Find reference')}</button>
              </form>
              {pager('page', d.more)}
              {cash && d.reconcile && (
                <p>{d.open || (arabic ? 'افتح وردية في تسوية الصندوق' : 'Open a shift in Reconciliation')}</p>
              )}
              {!d.orders.length && <p>{t('No active tickets')}</p>}
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {d.orders
                  .filter((o) => !waiter || !tableId || tableId === o.tableId)
                  .map((o) => (
                    <article className={panel} key={o.id}>
                      <header className="flex flex-wrap justify-between gap-2">
                        <strong>{o.reference}</strong>
                        <span className="rounded-md bg-amber-100 px-2">{t(o.status)}</span>
                      </header>
                      <p>
                        {o.tableLabel || t(o.deliveryType)} · {t(o.orderSource)} ·{' '}
                        {Math.max(0, Math.floor((now - Date.parse(o.startedAt || o.createdAt)) / 60000))}{' '}
                        {t('Minutes')}
                      </p>
                      {o.items?.map((i, k) => (
                        <p key={k} className="border-t pt-2 text-lg">
                          {i.quantity} × {i.name} <em className="block text-sm">{i.preparationNotes}</em>
                        </p>
                      ))}
                      <p>{o.notes}</p>
                      {d.requests
                        ?.filter((r) => r.orderId === o.id)
                        .map((r, k) => (
                          <p className="bg-amber-50 p-2" key={k}>
                            {t(r.kind)} · {r.reason}
                          </p>
                        ))}
                      <div className="flex flex-wrap gap-2">
                        {section === 'KITCHEN' &&
                          ['ACCEPTED', 'IN_PROGRESS', 'READY', 'COMPLETED', 'CANCELLED']
                            .filter((s) => canTransitionOrderStatus(o.status, s, !o.legacy))
                            .map((status) => (
                              <button
                                key={status}
                                className={btn}
                                onClick={() =>
                                  save({
                                    action: 'MOVE',
                                    id: o.id,
                                    version: o.version,
                                    status,
                                    ...(status === 'CANCELLED' && { reason: why() }),
                                  })
                                }
                              >
                                {t(status)}
                              </button>
                            ))}
                        {section === 'KITCHEN' && d.manager && d.recipes && o.status === 'ACCEPTED' && (
                          <button
                            className="underline"
                            onClick={() =>
                              save({
                                action: 'MOVE',
                                id: o.id,
                                version: o.version,
                                status: 'IN_PROGRESS',
                                reason: why(),
                              })
                            }
                          >
                            {t('Override shortage')}
                          </button>
                        )}
                        {waiter &&
                          o.canChange &&
                          ['NEW', 'ACCEPTED'].includes(o.status) &&
                          ['MODIFY', 'CANCEL'].map((action) => (
                            <button
                              key={action}
                              className={btn}
                              onClick={() =>
                                save({
                                  action,
                                  id: o.id,
                                  reason: why(),
                                  ...(action === 'CANCEL' && { version: o.version }),
                                })
                              }
                            >
                              {t(action)}
                            </button>
                          ))}
                        {cash && (
                          <>
                            <p className="w-full">
                              {t('Total')} {o.currency} {displayMinor(o.totalMinor, o.currency)} · {t('Collected')}{' '}
                              {displayMinor(o.collected, o.currency)}
                            </p>
                            <strong>
                              {t('Outstanding')} {displayMinor(o.outstanding, o.currency)}
                            </strong>
                            {o.outstanding !== '0' && (
                              <form
                                className="grid w-full gap-2"
                                key={o.outstanding}
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  save({
                                    action: 'COLLECT',
                                    id: o.id,
                                    currency: o.currency,
                                    ...Object.fromEntries(new FormData(e.currentTarget)),
                                  });
                                }}
                              >
                                <input
                                  className={field}
                                  name="amount"
                                  inputMode="decimal"
                                  required
                                  defaultValue={displayMinor(o.outstanding, o.currency)}
                                />
                                <select name="method" className={field}>
                                  {['CASH', 'EXTERNAL_TERMINAL'].map((k) => (
                                    <option key={k} value={k}>
                                      {t(k)}
                                    </option>
                                  ))}
                                </select>
                                <button className={btn}>{t('Record collection')}</button>
                              </form>
                            )}
                            {o.entries.map((c) => (
                              <div key={c.id} className="w-full border-t pt-2">
                                <p>
                                  {t(c.method)} · {displayMinor(c.net, o.currency)} · {c.id}
                                </p>
                                {['CORRECTION', 'VOID'].map((action) => (
                                  <button
                                    key={action}
                                    className="p-2 underline"
                                    onClick={() =>
                                      save({
                                        action,
                                        id: o.id,
                                        originalId: c.id,
                                        ...(action === 'CORRECTION' && {
                                          amount: window.prompt(arabic ? 'مبلغ التخفيض' : 'Amount to reverse'),
                                        }),
                                        reason: why(),
                                      })
                                    }
                                  >
                                    {t(action)}
                                  </button>
                                ))}
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    </article>
                  ))}
              </div>
            </>
          )}
          {d.policy && d.manager && <Schedule policy={d.policy} t={t} save={save} />}
          {section === 'RESERVATIONS' && (
            <a className="block underline" href={'/r/' + slug + '/admin/reservations'}>
              {t('RESERVATIONS')}
            </a>
          )}
          {d.low && (
            <div className={panel}>
              {d.manager && d.recipes && (
                <label>
                  <input
                    type="checkbox"
                    checked={d.automaticConsumption}
                    onChange={(e) => save({ action: 'AUTOMATE', enabled: e.target.checked })}
                  />{' '}
                  {t('Automatic consumption')}
                </label>
              )}
              <h2>{t('Low stock')}</h2>
              {d.low.map((i, k) => (
                <p key={k}>
                  {i.name} · {i.currentStock} / {i.reorderLevel} {i.unit}
                </p>
              ))}
              {d.returns.map((o) => (
                <button
                  key={o.id}
                  className={btn}
                  onClick={() => save({ action: 'RETURN', id: o.id, reason: why() })}
                >
                  {t('Return stock')} · {o.reference} · {o.id}
                </button>
              ))}
            </div>
          )}
          {d.tickets && <Reports d={d} t={t} />}
        </fieldset>
      )}
    </div>
  );
}
