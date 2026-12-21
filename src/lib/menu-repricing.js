import { z } from 'zod';
import { legacyAmount, minor } from './money';
import { effectiveModules } from './entitlements';
import { blocked } from './module-policy';
export const repricingSchema = z
  .strictObject({
    from: z.string().max(8),
    to: z.string().length(3),
    prices: z
      .array(
        z.strictObject({
          id: z.string().min(1).max(160),
          updatedAt: z.iso.datetime(),
          amount: z.string().min(1).max(24),
        })
      )
      .max(5000),
  })
  .optional();

function stale() {
  throw Object.assign(Error('Load the current menu and enter every new price before changing currency.'), {
    status: 409,
  });
}
// The profile update and the price list must commit together. Menu writes share-lock this profile.
export async function validateCurrencyChange(tx, restaurantId, next, plan) {
  if (next === undefined) {
    if (plan) stale();
    return;
  }
  minor(0, next);
  const [row] =
    await tx.$queryRaw`SELECT currency FROM "RestaurantProfile" WHERE "restaurantId"=${restaurantId} FOR UPDATE`;
  if (row?.currency === next) {
    if (plan) stale();
    return;
  }
  const items =
    await tx.$queryRaw`SELECT id,"updatedAt" FROM "MenuItem" WHERE "restaurantId"=${restaurantId} ORDER BY id FOR UPDATE`;
  if (!items.length && !plan) return;
  if (!plan || plan.from !== row?.currency || plan.to !== next || plan.prices.length !== items.length) stale();
  if (!(await effectiveModules(tx, restaurantId)).has('MENU')) throw blocked();
  const entries = new Map(plan.prices.map((p) => [p.id, p]));
  const prices = items.map(({ id, updatedAt }) => {
    const p = entries.get(id);
    if (!p || updatedAt.toISOString() !== p.updatedAt) stale();
    const exact = minor(p.amount, next);
    return { id, units: String(exact), amount: legacyAmount(exact, next) };
  });
  const changed =
    await tx.$executeRaw`UPDATE "MenuItem" i SET "priceCurrency"=${next},"priceMinor"=p.units,price=p.amount,"updatedAt"=clock_timestamp()
 FROM jsonb_to_recordset(${JSON.stringify(prices)}::jsonb) AS p(id text, units numeric,amount double precision)
 WHERE i."restaurantId"=${restaurantId} AND i.id=p.id`;
  if (changed !== items.length) stale();
}
