import { minor, bounded, precision } from './money.js';
import { round } from './pay-engine.js';
import { ensure } from './work-time.js';
export const chart = [
  ['100', 'Cash safe', 'ASSET', 'الخزنة'],
  ['101', 'Drawer', 'ASSET', 'الصندوق'],
  ['102', 'Bank', 'ASSET', 'البنك'],
  ['103', 'Terminal clearing', 'ASSET', 'تسوية الجهاز'],
  ['110', 'Customers', 'ASSET', 'العملاء'],
  ['111', 'Staff recovery', 'ASSET', 'استرداد موظفين'],
  ['120', 'Stock', 'ASSET', 'المخزون'],
  ['130', 'Approved input tax', 'ASSET', 'ضريبة مدخلات معتمدة'],
  ['131', 'Input tax pending', 'ASSET', 'ضريبة قيد المراجعة'],
  ['200', 'Suppliers', 'LIABILITY', 'الموردون'],
  ['201', 'Receipts awaiting invoice', 'LIABILITY', 'استلام دون فاتورة'],
  ['202', 'Accrued expenses', 'LIABILITY', 'مصروفات مستحقة'],
  ['203', 'Due to customers', 'LIABILITY', 'مستحق للعملاء'],
  ['210', 'Payroll due', 'LIABILITY', 'رواتب مستحقة'],
  ['211', 'Deductions', 'LIABILITY', 'استقطاعات'],
  ['220', 'Output tax', 'LIABILITY', 'ضريبة المخرجات'],
  ['300', 'Opening equity', 'EQUITY', 'حقوق افتتاحية'],
  ['301', 'Movement clearing', 'EQUITY', 'تسوية الحركات'],
  ['400', 'Sales', 'REVENUE', 'المبيعات'],
  ['401', 'Returns', 'REVENUE', 'مردودات'],
  ['500', 'Ingredient usage', 'COST', 'مكونات'],
  ['501', 'Wastage', 'COST', 'هدر'],
  ['502', 'Purchase variance', 'COST', 'فرق المشتريات'],
  ['600', 'Basic compensation', 'EXPENSE', 'أجر أساسي'],
  ['601', 'Allowances', 'EXPENSE', 'بدلات'],
  ['602', 'Overtime', 'EXPENSE', 'إضافي'],
  ['603', 'Bonuses and adjustments', 'EXPENSE', 'مكافآت وتسويات'],
  ['610', 'Rent', 'EXPENSE', 'إيجار'],
  ['611', 'Utilities', 'EXPENSE', 'مرافق'],
  ['612', 'Maintenance', 'EXPENSE', 'صيانة'],
  ['613', 'Transport', 'EXPENSE', 'نقل'],
  ['614', 'Other expenses', 'EXPENSE', 'مصروفات أخرى'],
  ['620', 'Terminal fees', 'EXPENSE', 'رسوم الجهاز'],
  ['621', 'Drawer variance', 'EXPENSE', 'فرق الصندوق'],
  ['622', 'Settlement difference', 'EXPENSE', 'فرق التسوية'],
];
export const payKinds = ['PAY', 'PAY_SETTLED', 'OFF', 'OFF_SETTLED'];
export function taxQuote(price, rule) {
  const { category, treatment, bps, rounding } = rule;
  ensure(
    ['STANDARD', 'EXEMPT', 'ZERO'].includes(category) &&
      Number.isInteger(bps) &&
      bps >= 0 &&
      bps <= 10000 &&
      (category === 'STANDARD' || bps === 0)
  );
  const inclusive = treatment === 'INCLUSIVE';
  ensure(inclusive || treatment === 'EXCLUSIVE');
  const tax = round(price * BigInt(bps), BigInt(inclusive ? 10000 + bps : 10000), rounding);
  const base = price - (inclusive ? tax : 0n);
  return {
    original: String(price),
    base: String(base),
    tax: String(tax),
    total: String(bounded(base + tax)),
    category,
    treatment,
    bps,
    rounding,
  };
}
export function posting(lines, currency) {
  ensure(precision(currency) !== null, 'Currency required');
  const result = lines
    .filter(([, amount]) => BigInt(amount) !== 0n)
    .map(([code, value]) => {
      const amount = BigInt(value);
      return {
        code,
        debit: String(amount > 0n ? bounded(amount) : 0n),
        credit: String(amount < 0n ? bounded(-amount) : 0n),
      };
    });
  ensure(
    new Set(result.map((x) => x.code)).size >= 2 &&
      result.reduce((a, l) => a + BigInt(l.debit) - BigInt(l.credit), 0n) === 0n,
    'Unbalanced'
  );
  return result;
}
export function valuation(data, previous, opening, unit, rounding, restored) {
  ensure(data.before != null && data.after != null && data.quantity != null, 'Missing stock evidence');
  const before = BigInt(data.before),
    after = BigInt(data.after),
    quantity = BigInt(data.quantity);
  ensure(
    quantity > 0n && before >= 0n && after >= 0n && (before + quantity === after || before - quantity === after),
    'Stock mismatch'
  );
  ensure(
    previous ? BigInt(String(previous.after)) === before : before === 0n || opening != null,
    'Opening value required'
  );
  const prior = previous ? BigInt(String(previous.value)) : before === 0n ? 0n : BigInt(opening);
  ensure(prior >= 0n);
  const add = after > before;
  if (add) ensure(unit != null || restored != null, 'Unit cost required');
  const change = add
    ? (restored ?? round(quantity * BigInt(unit), 1000000n, rounding))
    : -round(prior * quantity, before, rounding);
  return {
    before: String(before),
    after: String(after),
    prior: String(prior),
    change: String(change),
    value: String(bounded(prior + change)),
  };
}
export function csvCells(rows) {
  const escape = (x) => {
    const s = String(x ?? '').replace(/[\r\n\t]/g, ' ');
    return '"' + (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  };
  return rows.map((r) => r.map(escape).join(',')).join('\r\n');
}
export const columns = ['currency', 'day', 'reference', 'amount', 'description'];
export function statement(text, mapping) {
  ensure(text.length <= 65536 && !/[\x00-\x09\x0b\x0c\x0e-\x1f]/u.test(text), 'Check CSV');
  const lines = text
    .replace(/^\ufeff/, '')
    .trimEnd()
    .split(/\r?\n/);
  ensure(
    lines.length >= 2 && lines.length <= 101 && mapping.length === 5 && new Set(mapping).size === 5,
    'Check CSV'
  );
  const split = (line) => {
    const cells = [];
    const re = /(?:^|,)("(?:[^"]|"")*"|[^",\r\n]*)(?=,|$)/gy;
    let pos = 0;
    while (pos < line.length) {
      const m = re.exec(line);
      ensure(m && re.lastIndex > pos && cells.length < 32, 'Check CSV');
      cells.push(m[1].replace(/^"|"$/g, '').replaceAll('""', '"').trim());
      pos = re.lastIndex;
    }
    return cells;
  };
  const head = split(lines[0]);
  ensure(
    mapping.every((i) => Number.isInteger(i) && i >= 0 && i < head.length),
    'Check CSV'
  );
  return lines.slice(1).map((line) => {
    const cells = split(line);
    ensure(cells.length === head.length, 'Check CSV');
    const [currency, day, reference, raw, description] = mapping.map((i) => cells[i]);
    ensure(
      /^-?\d+(\.\d+)?$/.test(raw) &&
        reference.length > 0 &&
        reference.length <= 100 &&
        description.length <= 180 &&
        ![reference, description].some((s) => /^[=+\-@＝＋－＠]/u.test(s)),
      'Check CSV'
    );
    const amount = minor(raw.replace(/^-/, ''), currency, true) * (raw.startsWith('-') ? -1n : 1n);
    return { currency, day, reference, description, amount: String(amount) };
  });
}
export function ratio(n, d, scale = 10000n) {
  return d > 0n ? String((n * scale) / d) : null;
}
