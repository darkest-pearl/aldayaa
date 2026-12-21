'use client';
import { useState } from 'react';
import { useLanguage } from './Language';
import { precision } from '../lib/money';

export default function RepriceMenu({ slug, to, plan, change }) {
  const arabic = useLanguage() === 'ar';
  const [error, set] = useState(false);
  const [loading, wait] = useState(false);
  async function load() {
    wait(true);
    set(false);
    change(null);
    try {
      const response = await fetch(
        slug ? '/api/restaurant-admin/menu/items?restaurantSlug=' + encodeURIComponent(slug) : '/api/menu/items',
        { cache: 'no-store' }
      );
      const { data } = await response.json();
      if (!response.ok || data.currency === to) throw Error();
      change({
        from: data.currency,
        to,
        prices: data.items.map(({ id, name, updatedAt, price }) => ({ id, name, updatedAt, price, amount: '' })),
      });
    } catch {
      set(true);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="space-y-2 rounded-xl bg-amber-50 p-4 text-stone-900 md:col-span-2">
      <p>
        {arabic
          ? 'أدخل السعر الجديد لكل صنف قبل حفظ الملف. لا يتم تحويل العملات تلقائياً.'
          : 'Enter new prices for every dish before saving the profile. No automatic conversion.'}
      </p>
      <button
        type="button"
        className="rounded-xl border bg-white px-4 py-2"
        disabled={loading || precision(to) === null}
        onClick={load}
      >
        {arabic ? 'تحميل الأسعار' : 'Load prices'} · {to}
      </button>
      {error && <p role="alert">{arabic ? 'تحقق من صلاحية القائمة والعملة' : 'Check menu access and currency.'}</p>}
      {plan?.to === to &&
        plan.prices.map((p) => (
          <label key={p.id} className="flex flex-wrap items-center justify-between gap-2">
            {p.name} · {plan.from} {p.price}
            <input
              className="min-w-0 rounded-lg border bg-white p-2"
              required
              inputMode="decimal"
              placeholder={to}
              value={p.amount}
              onChange={(e) =>
                change({
                  ...plan,
                  prices: plan.prices.map((q) => (p.id === q.id ? { ...p, amount: e.target.value } : q)),
                })
              }
            />
          </label>
        ))}
    </section>
  );
}
export function pricePlan(plan, to) {
  if (plan?.to !== to) return undefined;
  return {
    from: plan.from,
    to,
    prices: plan.prices.map(({ id, amount, updatedAt }) => ({ id, amount, updatedAt })),
  };
}
