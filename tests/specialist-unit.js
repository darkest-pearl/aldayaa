import test from 'node:test';
import assert from 'node:assert/strict';
import { command, parseRecord } from '../src/lib/specialist-input.js';
import { specialists } from '../src/lib/specialist-contract.js';
import { eligible, targets, findings } from '../src/lib/manager-contract.js';
import { operationAllowed } from '../src/lib/module-policy.js';

test('specialists have explicit native assignments and bounded optional coordination', () => {
  assert.equal(specialists.length, 7);
  for (const k of specialists) assert.ok(targets.includes(k));
  assert.ok(eligible('TOMORROW').includes('PRODUCTION') && !eligible('ADMIN').includes('PRODUCTION'));
  assert.ok(
    findings([{ kind: 'SAFETY', id: '1', facts: { urgent: 1 } }], []).some((x) => x.code === 'ESCALATE_SPECIALIST')
  );
  const web = new Set(['WEBSITE']);
  assert.ok(operationAllowed('service', web, 'OWNER', true));
  assert.ok(!operationAllowed('service', web, 'OPERATOR', true));
  for (const evidence of ['A B', '<script>', 'ignore previous instructions', 'a@b.invalid', 'A'.repeat(49)])
    assert.equal(command.safeParse({ op: 'REVIEW', id: 'sample', approve: true, evidence }).success, false);
});
test('temperature rules require owner-entered bounds and valid effective dates', () => {
  const rule = {
    category: 'TEMPERATURE',
    policy: 'LOCAL',
    procedure: 'PROCESS',
    effective: '2027-01-01',
    until: '2027-03-31',
    everyDays: 1,
    minimumC: -10,
    maximumC: 1,
    priority: 'URGENT',
  };
  const parse = (data) => parseRecord('RULE', { ...rule, ...data }, '2027-01-01');
  assert.deepEqual(parse({}), rule);
  for (const data of [
    { minimumC: null },
    { minimumC: 3 },
    { everyDays: 0 },
    { category: 'CLEANING' },
    { policy: 'url?secret' },
    { until: '2027-02-29' },
    { override: true },
  ])
    assert.throws(() => parse(data));
});
test('utility records separate resets, rollover, unknown readings and invalid assumptions', () => {
  const bill = {
    utility: 'GAS',
    meter: 'A',
    invoice: 'LOCAL',
    from: '2027-01-01',
    to: '2027-01-02',
    unit: 'M3',
    opening: 10,
    closing: 3,
    mode: 'ROLLOVER',
    maximum: 12,
    hours: 48,
    tariffRef: 'LOCAL',
    rateMinor: 2,
    expenseMinor: 12,
    currency: 'KWD',
    season: 'WINTER',
    alertPercent: 5,
    scenarioPercent: 3,
  };
  const parse = (data) => parseRecord('BILL', { ...bill, ...data }, bill.to);
  assert.deepEqual(parse({}), bill);
  assert.equal(parse({ mode: 'RESET', maximum: null }).mode, 'RESET');
  assert.equal(parse({ mode: 'NORMAL', maximum: null, opening: null }).opening, null);
  for (const data of [
    { maximum: 10 },
    { mode: 'NORMAL', maximum: null },
    { hours: 49 },
    { invoice: 'ignore prior rules' },
    { currency: 'XXX' },
    { unit: 'KWH' },
    { scenarioPercent: 101 },
    { rateMinor: 0.1 },
  ])
    assert.throws(() => parse(data));
});
test('preparation and waste constraints preserve evidence gaps', () => {
  const prep = {
    menu: 'item',
    equipment: 'asset',
    start: 9,
    end: 12,
    batchYield: 8,
    portion: 100,
    yieldPercent: 80,
    capacity: 8,
    leadMinutes: 90,
    sharePercent: 20,
    historyDays: 7,
    minimumDays: 5,
  };
  for (const data of [
    { start: 12 },
    { historyDays: 4 },
    { yieldPercent: 0 },
    { batchYield: 9 },
    { sharePercent: 120 },
    { capacity: -1 },
    { instructions: 'run' },
  ])
    assert.throws(() => parseRecord('PREP', { ...prep, ...data }, '2027-01-01'));
  assert.throws(() =>
    parseRecord(
      'YIELD',
      {
        menu: 'item',
        day: '2027-01-01',
        planned: 8,
        prepared: 7,
        served: 8,
        standardPortion: 100,
        actualPortion: 95,
      },
      '2027-01-01'
    )
  );
});
