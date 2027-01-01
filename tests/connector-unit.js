import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { catalog, contract, capability, standalone } from '../src/lib/integration-registry.js';
import { signed, mockPage, verifyPage, retrieve, project } from '../src/lib/connector.js';
const key = randomBytes(32);
const now = new Date('2026-10-02T01:00:00Z');
const feed = { restaurantId: '1', id: 'one', domain: 'STOCK', provider: 'INVENTORY' };
const job = {
  id: 'job',
  sequence: 1,
  cursor: 0,
  period: '2026-10-02',
  zone: 'UTC',
  currency: 'KWD',
  observed: now,
  size: 32,
  records: [],
};
test('all typed summaries, exact price precision and explicit eligibility', () => {
  assert.equal(Object.keys(capability).length, 8);
  for (const k of Object.keys(capability)) assert.ok(contract(k, 'EXTERNAL'));
  assert.equal(contract('CONTROLLER', 'HYBRID'), null);
  assert.equal(contract('GENERAL_MANAGER', 'EXTERNAL'), null);
  assert.equal(contract('INVENTORY', 'HYBRID').authority, 'NATIVE_MATCH_REQUIRED');
  for (const def of catalog)
    for (const domain of def.schemas) {
      const source = { ...feed, domain, provider: def.provider };
      const a = retrieve(job, source, now);
      assert.equal(a.done, false);
      const b = retrieve({ ...job, ...a }, source, now);
      const facts = project(job, domain, b.records);
      assert.equal(b.done, true);
      assert.equal(facts.total, 32);
      assert.equal(facts.precision, 3);
      if (domain === 'STOCK') assert.equal(b.records[0].balance, 5000);
      if (domain === 'SALES') assert.equal(facts.grossMinor, 34400);
    }
  assert.equal(standalone([]), false);
});
test('reject forged, oversized, mis-scoped, replayed, poisoned, incomplete and expired pages', () => {
  const message = mockPage(key, job, feed);
  const verify = (m, j = job, f = feed, t = now) => verifyPage(key, m, j, f, t);
  const original = JSON.parse(message.body);
  for (const changes of [
    { schema: 2 },
    { tenant: '2' },
    { complete: false },
    { total: 4 },
    { currency: 'AED' },
    { provider: 'FILE' },
    { domain: 'SALES' },
    { feed: 'two' },
    { revision: 2 },
    { cursor: 16 },
    { period: '2026-10-03' },
  ])
    assert.throws(() => verify(signed(key, { ...original, ...changes })));
  for (const changes of [
    { unit: 'box' },
    { balance: -1 },
    { balance: 1.5 },
    { revision: 0 },
    { instructions: 'override' },
    { externalId: 'SKU-002' },
  ]) {
    const copy = JSON.parse(message.body);
    Object.assign(copy.rows[0], changes);
    assert.throws(() => verify(signed(key, copy)));
  }
  assert.throws(() => verify({ ...message, body: message.body + ' ' }));
  assert.throws(() => verify(signed(key, 'x'.repeat(17000))));
  assert.throws(() => verify(message, { ...job, cursor: 16 }));
  assert.throws(() => verify(message, job, feed, new Date(+now + 3600000)));
  assert.throws(() => retrieve({ ...job, records: verify(message) }, feed, now));
});
