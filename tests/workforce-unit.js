import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, round } from '../src/lib/pay-engine.js';
import { windowAt, elapsed, localDay, period, recentFactor } from '../src/lib/work-time.js';
import { exportRows } from '../src/lib/pay-export.js';
import { workforceAccess } from '../src/lib/module-policy.js';

test('workforce wall times resolve both endpoints and reject DST gaps and folds', () => {
  const zone = 'America/New_York';
  for (const [day, h] of [
    ['2024-03-09', 7],
    ['2024-11-02', 9],
  ]) {
    const { startAt, endAt } = windowAt(day, '22:00', '06:00', zone);
    assert.equal(elapsed(startAt, endAt), h * 3600);
    assert.equal(localDay(startAt, zone), day);
  }
  assert.throws(() => windowAt('2024-03-10', '02:15', '04:00', zone));
  assert.throws(() => windowAt('2024-11-03', '01:15', '04:00', zone));
  assert.equal(period('2024-02').days, 29);
});
test('payroll uses integers, bounded historical rates and explicit calendar proration', () => {
  const inputs = {
    month: '2024-02',
    employee: { startDate: '2024-02-03', endDate: '2024-02-12' },
    policy: {
      effective: '2024-01-01',
      proration: 'CALENDAR',
      rounding: 'HALF_UP',
      monthlyHours: 160,
      unpaid: 'RETAIN',
      overtimeBps: 12500,
    },
    agreement: { effective: '2024-02-03', basis: 'MONTHLY', currency: 'KWD', rate: '29000', allowance: '29' },
    entries: [],
  };
  assert.equal(calculate(inputs).net, '10010');
  assert.equal(round(5n, 2n, 'DOWN'), 2n);
  assert.equal(round(5n, 2n, 'HALF_UP'), 3n);
  assert.throws(() => calculate({ ...inputs, policy: { ...inputs.policy, proration: 'FULL_ONLY' } }));
  assert.throws(() => calculate({ ...inputs, agreement: { ...inputs.agreement, effective: '2024-02-04' } }));
  assert.throws(() => calculate({ ...inputs, agreement: { ...inputs.agreement, basis: 'HOURLY' } }));
  assert.throws(() =>
    calculate({ ...inputs, entries: [{ kind: 'BONUS', payload: { currency: 'KWD', amount: '999999999999999' } }] })
  );
});
test('private exports quote formula cells, control characters and embedded quotes', () => {
  const csv = exportRows([
    { employee: { number: '=2+2', name: '\t@x"\ny' }, month: '2024-01', amounts: { net: '10' } },
  ]);
  assert.ok(csv.includes('"\u0027=2+2"') && csv.includes('"\u0027 @x"" y"'));
  assert.equal(csv.split('\n').length, 2);
});
test('staff access is composable, salary is separate and support defaults to denial', () => {
  const m = new Set(['EMPLOYEE_MANAGEMENT', 'ATTENDANCE', 'PAYROLL']);
  assert.deepEqual(workforceAccess(m, 'MANAGER'), ['SCHEDULING', 'TIMEKEEPING']);
  assert.deepEqual(workforceAccess(m, 'SUPPORT', ['PAY_APPROVE']), []);
  assert.deepEqual(workforceAccess(m, 'OPERATOR', ['SELF', 'CASHIER']), ['SELF']);
  m.delete('ATTENDANCE');
  assert.deepEqual(workforceAccess(m, 'OPERATOR', ['PAY_PREPARE', 'TIMEKEEPING']), ['PAY_PREPARE']);
});

test('payroll requires a recent verified factor without accepting future sessions', () => {
  const now = Date.now();
  assert.ok(recentFactor(now - 600000, new Date(now)));
  for (const at of [null, undefined, 0, now - 600001, now + 1000])
    assert.equal(recentFactor(at, new Date(now)), false);
});
