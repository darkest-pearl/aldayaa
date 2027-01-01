import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { domains } from './integration-registry.js';
import { displayMinor } from './money.js';

const n = z.int().min(0).max(100000000);
const unit = z.enum(['g', 'kg', 'each']);
const ref = z.string().regex(/^REF-[0-9]{3}$/);
const common = { externalId: z.string().regex(/^SKU-[0-9]{3}$/), revision: z.int().positive() };
const shapes = {
  STOCK: { balance: n, minimum: n, received: n, issued: n, unit },
  BUY: { supplier: ref, pending: n, due: n, unit },
  SALES: { product: ref, orders: n, delayed: n, sold: n, cost: n, gross: n },
  TABLES: { booked: n, capacity: n, waiting: n },
  COVER: { available: n, needed: n },
  BOOK: { assets: n, liabilities: n, approved: z.literal(true) },
};
const pageSize = 16;
function check(ok) {
  if (!ok) throw Error('Invalid fixture');
}
const slot = (i) => String(i + 1).padStart(3, '0');
const tag = (key, body) => createHmac('sha256', key).update(body).digest();
export function signed(key, event) {
  const body = JSON.stringify(event);
  return { body, signature: tag(key, body) };
}
// Each incremental event attests a complete, fixed universe for one business day.
// Every fourth record changes. The rest carry forward from the last complete snapshot.
const indices = (j) => Array.from({ length: j.size }, (_, i) => i).filter((i) => !j.base || i % 4 === 0);
export function mockPage(key, j, feed) {
  const ids = indices(j);
  const rows = ids.slice(j.cursor, j.cursor + pageSize).map((i) => {
    const rev = j.sequence,
      ref = 'REF-' + slot(i);
    const stock = i === 0 && j.scenario === 'CONFLICT' ? 7 : 5;
    const sample = {
      STOCK: { balance: stock, minimum: 6, received: 2, issued: 1, unit: 'kg' },
      BUY: { supplier: ref, pending: i % 2, due: i % 2, unit: 'each' },
      SALES: { product: ref, orders: 10, delayed: i % 3, sold: 10, cost: 1000 + rev, gross: i % 2 ? 1200 : 950 },
      TABLES: { booked: i % 10, capacity: 8, waiting: i % 2 },
      COVER: { available: i % 4, needed: 2 },
      BOOK: { assets: 11000, liabilities: 12000, approved: true },
    };
    return { externalId: 'SKU-' + slot(i), revision: rev, ...sample[feed.domain] };
  });
  const event = {
    tenant: feed.restaurantId,
    feed: feed.id,
    provider: feed.provider,
    domain: feed.domain,
    schema: 1,
    job: j.id,
    base: j.base ?? null,
    population: j.size,
    revision: j.sequence,
    cursor: j.cursor,
    currency: j.currency,
    zone: j.zone,
    period: j.period,
    observedAt: j.observed.toISOString(),
    complete: true,
    total: ids.length,
    rows,
  };
  if (j.scenario === 'MALFORMED') rows[0].unexpected = 'untrusted';
  if (j.scenario === 'PARTIAL' && j.cursor + rows.length === ids.length) rows.pop();
  if (j.scenario === 'VERSION') event.schema++;
  if (j.scenario === 'DUPLICATE' && rows.length > 1) rows[1] = rows[0];
  if (j.scenario === 'STALE') event.observedAt = new Date(+j.observed - 7200000).toISOString();
  if (feed.provider === 'FILE') {
    event.file = rows.map((row) => JSON.stringify(row)).join('\n');
    delete event.rows;
  }
  const message = signed(key, event);
  if (j.scenario === 'FORGED') message.signature[0] ^= 1;
  return message;
}
export function verifyPage(key, { body, signature }, j, feed, now) {
  check(
    typeof body === 'string' &&
      Buffer.byteLength(body) <= 16384 &&
      Buffer.isBuffer(signature) &&
      signature.length === 32 &&
      timingSafeEqual(tag(key, body), signature)
  );
  const ids = indices(j);
  const decoded = JSON.parse(body);
  if (feed.provider === 'FILE') {
    check(typeof decoded.file === 'string' && !Object.hasOwn(decoded, 'rows'));
    const lines = decoded.file.split('\n');
    check(lines.length <= pageSize);
    decoded.rows = lines.map((line) => JSON.parse(line));
    delete decoded.file;
  }
  const event = z
    .strictObject({
      tenant: z.literal(feed.restaurantId),
      feed: z.literal(feed.id),
      provider: z.literal(feed.provider),
      domain: z.literal(feed.domain),
      schema: z.literal(1),
      job: z.literal(j.id),
      base: z.literal(j.base ?? null),
      population: z.literal(j.size),
      revision: z.literal(j.sequence),
      cursor: z.literal(j.cursor),
      currency: z.literal(j.currency),
      zone: z.literal(j.zone),
      period: z.literal(j.period),
      observedAt: z.literal(j.observed.toISOString()),
      complete: z.literal(true),
      total: z.literal(ids.length),
      rows: z
        .array(z.strictObject({ ...common, ...shapes[feed.domain] }))
        .min(1)
        .max(pageSize),
    })
    .parse(decoded);
  check(
    now >= j.observed &&
      now - j.observed < 3600000 &&
      event.rows.length === Math.min(pageSize, ids.length - j.cursor)
  );
  return event.rows.map((row, k) => {
    check(row.externalId === 'SKU-' + slot(ids[j.cursor + k]) && row.revision === j.sequence);
    if (feed.domain === 'SALES')
      check(row.delayed <= row.orders && row.product === 'REF-' + row.externalId.slice(-3));
    if (feed.domain === 'BUY') check(row.due <= row.pending);
    if (row.unit === 'kg') {
      for (const field of domains[feed.domain]) if (typeof row[field] === 'number') row[field] *= 1000;
      row.originalUnit = 'kg';
      row.unit = 'g';
    }
    return { ...row, ingestedAt: now.toISOString(), observedAt: event.observedAt };
  });
}
export function retrieve(j, feed, now) {
  const key = randomBytes(32);
  const rows = verifyPage(key, mockPage(key, j, feed), j, feed, now);
  const merged = new Map(j.records.map((row) => [row.externalId, row]));
  for (const row of rows) {
    const prev = merged.get(row.externalId);
    check(!prev || prev.revision < row.revision);
    merged.set(row.externalId, row);
  }
  const cursor = j.cursor + rows.length,
    done = cursor === indices(j).length;
  const records = [...merged.values()];
  if (done) check(records.length === j.size);
  return { cursor, records, done };
}
export function project(j, domain, records) {
  const count = (fn) => records.filter(fn).length;
  const total = (field) => records.reduce((s, row) => s + row[field], 0);
  const facts = {
    sample: records.length,
    total: records.length,
    from: j.period,
    to: j.period,
    zone: j.zone,
    currency: j.currency,
    precision: displayMinor(0n, j.currency).split('.')[1]?.length || 0,
  };
  switch (domain) {
    case 'STOCK':
      return { ...facts, short: count((r) => r.balance < r.minimum) };
    case 'BUY':
      return { ...facts, pending: total('pending'), overdue: total('due') };
    case 'SALES':
      return {
        ...facts,
        orders: total('orders'),
        delayed: total('delayed'),
        grossMinor: total('gross'),
        loss: count((r) => r.cost > r.gross),
      };
    case 'TABLES':
      return { ...facts, conflicts: count((r) => r.booked > r.capacity || r.waiting > 0) };
    case 'COVER':
      return { ...facts, gaps: count((r) => r.available < r.needed) };
    case 'BOOK':
      return {
        ...facts,
        assetsMinor: total('assets'),
        liabilitiesMinor: total('liabilities'),
        deficits: count((r) => r.liabilities > r.assets),
      };
    default:
      throw Error('Unsupported');
  }
}
