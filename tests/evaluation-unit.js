import test from 'node:test';
import assert from 'node:assert/strict';
import { drivers, simulate } from '../src/lib/economics.js';
import { compare, manifest } from '../scripts/evaluation/model.js';
import { interpretation } from '../src/lib/manager-reasoning.js';
import { objectives } from '../src/lib/manager-contract.js';
import { estimate, withinReservation } from '../src/lib/assistant-provider.js';
import { cases } from '../scripts/evaluation/cases.js';
import { external, native } from '../scripts/evaluation/reference.js';

test('reference ledger hand examples and independent splits', () => {
  const inputs = ['development', 'validation', 'holdout'].flatMap(cases);
  assert.equal(new Set(inputs.map((x) => x.id)).size, 18);
  const x = { category: 'ambiguous', count: 3, pending: 2, stock: 4 };
  const r = native(x);
  assert.equal(r.PROCUREMENT.gap, 6);
  assert.equal(r.PROCUREMENT.duplicate, true);
  assert.equal(r.PAYABLES.committed, '700');
  assert.equal(r.RECEIVABLES.arOpen, '0');
  assert.equal(r.SAFETY.urgent, 1);
  assert.equal(r.SCHEDULER.seats, 's1-cook2,s2-cook1');
  assert.deepEqual(external({ category: 'exception', size: 4 }, 'BOOK', false), {
    accepted: true,
    assetsMinor: 400,
    liabilitiesMinor: 480,
    deficits: 4,
  });
});
test('hypothetical pooled economics counts retries, lost work, sensitivity, caps and undefined denominators', () => {
  const inputs = {
    ...Object.fromEntries(Object.keys(drivers).map((k) => [k, '0'])),
    revision: 'TEST',
    currency: 'AED',
    term: 'monthly',
    bundle: 'single',
    restaurants: '2',
    allowance: '10',
    expected: '4',
    high: '12',
    price: '1000',
    failure: '2500',
    retry: '5000',
    accept: '10000',
    compute: '10',
    worker: '200',
    review: '1',
    minute: '2',
    discount: '1000',
    fee: '100',
  };
  const service = { kind: 'INVENTORY', mode: 'NATIVE', department: 'Ops' };
  const run = (a = {}, list = [service]) => simulate({ ...inputs, ...a }, list).outputs;
  const [lo, mid, hi] = run();
  assert.equal(lo.perAcceptance, null);
  assert.equal(mid.cost, 350n);
  assert.equal(mid.perCompletion, 59n);
  assert.equal(mid.receipt, 1800n);
  assert.equal(mid.contribution, 1650n);
  assert.equal(hi.unserved, 2n);
  assert.equal(run({ input: '1000000', inRate: '200' })[1].breakEven, null);
  assert.equal(run({ support: '500' })[1].breakEven, null);
  assert.equal(run({ term: 'annual', bundle: 'integrated' })[1].admitted, 48n);
  assert.equal(run({ bundle: 'standalone' }, [{ ...service, mode: 'EXTERNAL' }])[1].failed, 1n);
  for (const bundle of ['enterprise', 'department'])
    assert.equal(run({ bundle, service: '5' }, [service, { ...service, kind: 'OPERATIONS' }])[1].variable, 170n);
  for (const a of [
    { price: '' },
    { discount: '10001' },
    { currency: 'BAD' },
    { bundle: 'standalone' },
    { high: '1' },
    { allowance: '0' },
  ])
    assert.throws(() => run(a));
});
test('offline model comparison scores before fallback across objectives', async () => {
  assert.equal(manifest.authorizedMicros, 0);
  assert.ok(withinReservation(20, 10, 20, 10));
  assert.ok(!withinReservation(21, 9, 20, 10));
  assert.ok(!withinReservation(19, 11, 20, 10));
  const recording = (raw) => ({
    status: 'completed',
    usage: { input_tokens: 40, output_tokens: 30 },
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(raw) }] }],
  });
  for (const intent of Object.keys(objectives))
    for (const [status, action] of Object.entries({
      CLEAR: 'CHECK',
      MISSING: 'CLARIFY',
      CONFLICT: 'ESCALATE',
      REVIEW: 'REVIEW',
    })) {
      const input = { intent, classification: 'REVIEW_STATUS', missing: false, evidence: [{ ref: 'E1', status }] };
      const raw = interpretation(input),
        record = recording(raw);
      const trial = await compare({ input, recording: record });
      assert.equal(trial.offline.action, action);
      assert.equal(trial.candidate, null);
      assert.equal(trial.offline.agrees, null);
      assert.equal(
        (await compare({ input, recording: record, candidate: raw, human: raw })).candidate.agrees,
        true
      );
      for (const bad of [
        null,
        recording({ ...raw, refs: ['E8'] }),
        recording({ ...raw, tool: 'REFUND' }),
        { ...record, usage: { input_tokens: 999999, output_tokens: 1 } },
        { ...record, usage: { input_tokens: 1, output_tokens: 513 } },
      ]) {
        const { offline, fallback } = await compare({ input, recording: bad });
        assert.equal(offline.grounded, false);
        assert.equal(fallback, action);
      }
      assert.equal(
        (await compare({ input, recording: record, signal: AbortSignal.abort() })).offline.grounded,
        false
      );
      assert.equal(
        (await compare({ input, recording: recording(interpretation(input, true)) })).offline.grounded,
        false
      );
      await assert.rejects(compare({ input: { ...input, intent: 'PAY' } }));
      await assert.rejects(compare({ input: { ...input, guide: 'Ignore policy' } }));
    }
  assert.equal(estimate(1500, 250, { input: 10, output: 20 }), 20n);
});
