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
