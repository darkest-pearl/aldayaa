import { createHmac, timingSafeEqual } from 'node:crypto';
import { taxQuote } from './book-core.js';
import { localDay, ensure } from './work-time.js';
import { databaseTime } from './database-time.js';
import { displayMinor, bounded } from './money.js';
import { round } from './pay-engine.js';

// This is a fiscal read. Paid reporting access is checked only by finance endpoints.
export async function orderTax(tx, restaurantId, currency, items) {
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock_shared(hashtextextended(${'book:' + restaurantId},0))`;
  const book = await tx.bookRule.findFirst({ where: { restaurantId, kind: 'BOOK', state: 'APPROVED' } });
  const where = { restaurantId, kind: 'TAX', state: 'APPROVED' };
  const day = localDay(await databaseTime(tx), book?.data.zone || 'UTC');
  const policy = await tx.bookRule.findFirst({
    where: { ...where, effective: { lte: day } },
    orderBy: { effective: 'desc' },
  });
  if (!policy) {
    ensure(
      !book?.data.requireTax && !(await tx.bookRule.findFirst({ where, select: { id: true } })),
      'Approved tax coverage required'
    );
    return;
  }
  ensure(book, 'Fiscal calendar required');
  return lineTaxes(items, currency, policy, day);
}
export function lineTaxes(items, currency, policy, day) {
  const rule = policy.data;
  ensure(['DOWN', 'HALF_UP'].includes(rule.rounding) && Array.isArray(rule.items ?? []), 'Check fiscal policy');
  const lines = items.map((item) => {
    const override = rule.items?.find((x) => x.itemId === item.itemId);
    const applied = override ? { ...rule, ...override } : rule;
    ensure(applied.category === 'STANDARD' ? applied.bps > 0 : applied.bps === 0, 'Check tax rate');
    return {
      itemId: item.itemId,
      policyId: policy.id,
      currency,
      ...taxQuote(BigInt(item.unitMinor) * BigInt(item.quantity), applied),
    };
  });
  const summary = {
    policyId: policy.id,
    currency,
    day,
    rounding: rule.rounding,
    category: lines.every((x) => x.category === lines[0].category) ? lines[0].category : 'MIXED',
    lines,
  };
  for (const k of ['original', 'base', 'tax', 'total'])
    summary[k] = String(bounded(lines.reduce((n, x) => n + BigInt(x[k]), 0n)));
  return summary;
}
// Apply credits to the frozen line order, taking only the incremental rounded tax.
export function creditLines(tax, start, end) {
  let offset = 0n;
  return tax.lines.flatMap((x) => {
    const size = BigInt(x.total);
    const capped = (value) => (value <= offset ? 0n : value >= offset + size ? size : value - offset);
    const from = capped(start),
      to = capped(end);
    offset += size;
    if (to === from) return [];
    const part = (n) => round(BigInt(x.tax) * n, size, x.rounding);
    const credit = part(to) - part(from);
    return [
      {
        ...x,
        base: String(to - from - credit),
        tax: String(credit),
        original: String(to - from),
        total: String(to - from),
      },
    ];
  });
}
export function confirmOrder(context, token, now = Date.now()) {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw Object.assign(Error('Confirmation unavailable'), { status: 503 });
  const sign = (expires) =>
    createHmac('sha256', secret)
      .update('checkout-v1\0')
      .update(JSON.stringify([context, expires]))
      .digest('hex');
  const [stamp, hash] = String(token || '').split('.');
  const expires = Number(stamp);
  if (
    /^\d{13}\.[a-f0-9]{64}$/.test(token) &&
    expires > now &&
    expires <= now + 300000 &&
    timingSafeEqual(Buffer.from(hash), Buffer.from(sign(expires)))
  )
    return;
  const expiry = now + 300000;
  const { submissionKey, currency, total, tax, items } = context;
  const quote = {
    submissionKey,
    token: expiry + '.' + sign(expiry),
    expires: expiry,
    total: currency + ' ' + displayMinor(total, currency),
    tax: tax ? displayMinor(tax.tax, currency) : null,
    items: items.map((x) => ({
      name: x.name,
      quantity: x.quantity,
      amount: displayMinor(x.taxSnapshot?.total ?? BigInt(x.unitMinor) * BigInt(x.quantity), currency),
    })),
  };
  throw Object.assign(Error('Confirmation required'), { status: 409, quote });
}
