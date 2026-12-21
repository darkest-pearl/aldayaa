import { minor, precision } from './money.js';

export function menuPriceLabel(value, currency) {
  try {
    minor(value, currency);
    return currency + ' ' + Number(value).toFixed(precision(currency));
  } catch {
    return 'Review price ' + currency + ' ' + value;
  }
}

export async function menuCurrency(tx, restaurantId) {
  const row = await tx.restaurantProfile.findUnique({ where: { restaurantId }, select: { currency: true } });
  return row?.currency;
}

export async function requireMenuPrice(tx, restaurantId, price) {
  if (price === undefined) return;
  const [row] = await tx.$queryRaw`SELECT currency FROM "RestaurantProfile" WHERE "restaurantId"=${restaurantId} FOR SHARE`;
  return {priceMinor:String(minor(price, row?.currency)),priceCurrency:row.currency};
}

export async function validateCurrencyChange(tx, restaurantId, next) {
  if (next === undefined) return;
  minor(0, next);
  const [row] = await tx.$queryRaw`SELECT currency FROM "RestaurantProfile" WHERE "restaurantId"=${restaurantId} FOR UPDATE`;
  if (row?.currency === next) return;
  let cursor;
  do {
    const items = await tx.menuItem.findMany({
      where: { restaurantId, ...(cursor ? { id: { gt: cursor } } : {}) },
      select: { id: true, price: true,priceCurrency:true }, orderBy: { id: 'asc' }, take: 100,
    });
    for (const item of items) {
      if(item.priceCurrency && item.priceCurrency!==next) throw Object.assign(Error('Explicit repricing required'),{status:409});
      try { minor(item.price, next); }
      catch { throw Object.assign(Error('Correct incompatible menu prices before changing currency'), { status: 409 }); }
    }
    cursor = items.length === 100 ? items.at(-1).id : null;
  } while (cursor);
}
