import test from 'node:test';
import assert from 'node:assert/strict';
import { quotePricing } from '../src/lib/quote-pricing.js';
import { withinPass } from '../src/lib/service-market.js';

const catalog = new Map([['WEBSITE', { label: 'Website', dependencies: [] }]]);
const base = {
  currency: 'KWD',
  interval: 'MONTHLY',
  basisPoints: 500,
  taxLabel: 'Example',
  lines: [{ key: 'WEBSITE', setup: '1.000', recurring: '2.000' }],
  setupDiscount: '0.001',
  recurringDiscount: '0.002',
};
test('service lines enter exact charge subtotals once and do not become module grants', () => {
  const snapshot = quotePricing(base, catalog);
  assert.equal(Object.hasOwn(snapshot, 'market'), false);
  const p = quotePricing(base, catalog, [{ setup: '0.011', recurring: '1.002' }]);
  assert.deepEqual(p.items, snapshot.items);
  assert.deepEqual(p.setup, { subtotal: '1.011', discount: '0.001', tax: '0.051', total: '1.061' });
  assert.equal(p.recurring.total, '3.150');
  assert.equal(p.firstPeriod, '4.211');
  assert.throws(() => quotePricing(base, catalog, [{ setup: '0.0001', recurring: '0' }]));
  assert.throws(() => quotePricing({ ...base, recurringDiscount: '3.003' }, catalog, p.market));
  assert.throws(() => quotePricing({ ...base, lines: [] }, catalog, p.market));
});
test('shared reasoning reservations require both service and package headroom', async () => {
  const caps = { requests: 3, input: 900, output: 500, micros: 4000 };
  const usage = { live: true, service: caps, bundle: { ...caps }, requests: 1, i: '100', o: '200', cost: '3000' };
  const db = { $queryRaw: async () => [usage] };
  const ok = () => withinPass(db, 'sample', 800, 300, 1000n);
  assert.equal(await ok(), true);
  for (const [key, value] of Object.entries({ requests: 1, input: 899, output: 499, micros: 3999 })) {
    usage.bundle = { ...caps, [key]: value };
    assert.equal(await ok(), false);
  }
  usage.bundle = caps;
  usage.live = false;
  assert.equal(await ok(), false);
});
