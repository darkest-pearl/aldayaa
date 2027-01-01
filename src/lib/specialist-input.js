import { z } from 'zod';
import { currencies } from './money.js';
import { fields, recordTypes, specialists } from './specialist-contract.js';
export const id = z.string().regex(/^[A-Za-z0-9_!.-]{1,100}$/);
export const ref = z.string().regex(/^[A-Z0-9][A-Z0-9_-]{0,47}$/);
const qty = z.int().min(0).max(100000000),
  positive = qty.min(1);
const types = {
  ref,
  date: z.iso.date().regex(/^20/),
  currency: z.enum(currencies),
  qty,
  positive,
  days: positive.max(3660),
  hour: qty.max(23),
  end: positive.max(24),
  amount: qty,
  percent: positive.max(100),
  temperature: z.number().finite().min(-10000).max(10000),
};
function schema(type) {
  if (Array.isArray(type)) return z.enum(type);
  if (type.endsWith('?')) return types[type.slice(0, -1)].nullable();
  return types[type] || id;
}
const forms = Object.fromEntries(
  Object.entries(fields).map(([k, v]) => [
    k,
    z.strictObject(Object.fromEntries(Object.entries(v).map(([field, t]) => [field, schema(t)]))),
  ])
);
export const command = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('ASSIGN'),
    userId: id,
    kind: z.enum(specialists),
    revision: qty,
    enabled: z.boolean(),
  }),
  z.strictObject({
    op: z.literal('RECORD'),
    category: z.enum(Object.keys(recordTypes)),
    code: ref,
    revision: qty,
    data: z.unknown(),
  }),
  z.strictObject({ op: z.literal('REVIEW'), id, approve: z.boolean(), evidence: ref }),
  z.strictObject({
    op: z.literal('DECISION'),
    taskId: id,
    version: qty,
    finding: qty.max(59).optional(),
    outcome: z.enum(['ACCEPTED', 'REJECTED', 'CONFIRMED', 'DISMISSED', 'FOLLOWED']),
    responsible: id,
    evidence: ref,
  }),
]);
export function parseRecord(category, value, today) {
  const b = forms[category].parse(value);
  const require = (ok) => {
    if (!ok) throw Object.assign(Error('Review evidence dates, limits and references'), { status: 400 });
  };
  for (const k of ['checked', 'since', 'day', 'reviewed', 'completed', 'last']) if (b[k]) require(b[k] <= today);
  if (category === 'PREP')
    require(
      b.start < b.end &&
        b.minimumDays <= b.historyDays &&
        b.leadMinutes <= 1440 &&
        b.batchYield <= b.capacity &&
        b.historyDays <= 90
    );
  if (category === 'RULE')
    require(
      b.effective <= b.until &&
        (b.category === 'TEMPERATURE'
          ? b.minimumC !== null && b.maximumC !== null && b.minimumC <= b.maximumC
          : b.minimumC === null && b.maximumC === null)
    );
  if (category === 'YIELD') require(b.served <= b.prepared);
  if (category === 'DUTY') require(b.effective <= b.due);
  if (category === 'BILL') {
    require(
      b.from <= b.to && b.to <= today && b.hours <= (1 + (Date.parse(b.to) - Date.parse(b.from)) / 86400000) * 24
    );
    require((b.utility === 'ELECTRICITY') === (b.unit === 'KWH'));
    if (b.mode === 'ROLLOVER')
      require(
        b.maximum !== null &&
          b.opening !== null &&
          b.closing !== null &&
          b.opening > b.closing &&
          b.opening < b.maximum
      );
    else
      require(
        b.maximum === null &&
          (b.mode === 'RESET' || b.opening === null || b.closing === null || b.opening <= b.closing)
      );
  }
  return b;
}
