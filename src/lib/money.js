// Supported invoice and catalog currencies. Store commercial amounts as BigInt.
const digits = { AED: 2, USD: 2, EUR: 2, GBP: 2, SAR: 2, QAR: 2, EGP: 2, INR: 2, CAD: 2, AUD: 2, JPY: 0, KRW: 0, BHD: 3, KWD: 3, OMR: 3 };
export const currencies = Object.keys(digits);
export const precision = code => Object.hasOwn(digits, code) ? digits[code] : null;
function invalid() {
  throw Object.assign(new Error('Invalid currency, amount or minor-unit precision'), { status: 400 });
}
export function bounded(value) {
  if (value < 0n || value > 999999999999999n) invalid();
  return value;
}
export function minor(value, currency, positive = false) {
  const scale = precision(currency);
  if (scale === null || !['number', 'string'].includes(typeof value)) invalid();
  const text = String(value);
  if (text.length > 24 || !/^\d+(\.\d+)?$/.test(text)) invalid();
  const [whole, fraction = ''] = text.split('.');
  if (fraction.length > scale) invalid();
  const units = bounded(BigInt(whole + fraction.padEnd(scale, '0')));
  if (positive && !units) invalid();
  return units;
}
export function displayMinor(value, currency) {
  const scale = precision(currency);
  if (scale === null) invalid();
  const text = String(value).padStart(scale + 1, '0');
  return scale ? text.slice(0, -scale) + '.' + text.slice(-scale) : text;
}
// Legacy Float columns only. Check the text round trip before persisting.
export function legacyAmount(units, currency) {
  const amount = Number(displayMinor(bounded(units), currency));
  if (minor(amount, currency) !== units) invalid();
  return amount;
}
export function lineMinor(quantity, cost, currency) {
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(String(quantity)) || !(quantity > 0)) invalid();
  const [whole, fraction = ''] = String(quantity).split('.');
  const factor = BigInt(whole + fraction.padEnd(6, '0'));
  const product = factor * minor(cost, currency);
  if (product % 1000000n) invalid();
  return bounded(product / 1000000n);
}

export function formatAmount(value, code) {
  const digits = precision(code);
  if (digits === null) return (code || 'Currency unknown') + ' ' + String(value);
  return code + ' ' + new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value);
}

export function paymentTotals(invoices) {
  const totals = new Map();
  for (const invoice of invoices) {
    for (const payment of invoice.payments) {
      if (payment.status !== 'RECORDED') continue;
      const code = payment.currency;
      if (totals.get(code) === null) continue;
      try { totals.set(code, (totals.get(code) ?? 0n) + minor(payment.amount, code)); }
      catch { totals.set(code, null); }
    }
  }
  return [...totals].map(([code, value]) => value === null
    ? (code || 'Unknown currency') + ' requires review' : code + ' ' + displayMinor(value, code));
}

export function orderAmount(items, currency) {
  return legacyAmount(items.reduce((sum, item) => sum + lineMinor(item.quantity, item.price, currency), 0n), currency);
}
