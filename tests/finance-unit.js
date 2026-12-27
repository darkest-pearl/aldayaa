import test from 'node:test';
import assert from 'node:assert/strict';
import { taxQuote, posting, valuation, statement, csvCells, ratio } from '../src/lib/book-core.js';
import { financialAccess } from '../src/lib/module-policy.js';
test('financial roles never imply commercial entitlements', () => {
  const web = new Set(['WEBSITE']);
  assert.deepEqual(financialAccess(web, 'OWNER'), ['FINANCE_PREPARE', 'FINANCE_APPROVE', 'FINANCE_REPORT']);
  assert.deepEqual(financialAccess(web, 'OPERATOR', ['CASHIER', 'PAY_PREPARE', 'TAX_ADMIN']), []);
  web.add('TAX_REPORTS');
  assert.deepEqual(financialAccess(web, 'OPERATOR', ['TAX_ADMIN']), ['TAX_ADMIN']);
  assert.deepEqual(financialAccess(web, 'MANAGER', ['FINANCE_REPORT']), []);
});
test('tax quote preserves original and exact inclusive or exclusive totals', () => {
  const policy = { category: 'STANDARD', bps: 1000, treatment: 'EXCLUSIVE', rounding: 'HALF_UP' };
  const quote = taxQuote(5n, policy);
  assert.deepEqual([quote.base, quote.tax, quote.total], ['5', '1', '6']);
  assert.equal(taxQuote(5n, { ...policy, rounding: 'DOWN' }).tax, '0');
  assert.equal(taxQuote(87n, { ...policy, treatment: 'INCLUSIVE' }).tax, '8');
  for (const category of ['ZERO', 'EXEMPT']) {
    assert.throws(() => taxQuote(100n, { ...policy, category }));
    assert.equal(taxQuote(5n, { ...policy, category, bps: 0 }).total, '5');
  }
  assert.equal(ratio(300n, 0n), null);
  assert.throws(() =>
    posting(
      [
        ['100', 1n],
        ['300', -2n],
      ],
      'AED'
    )
  );
  assert.throws(() =>
    posting(
      [
        ['100', 1n],
        ['300', -1n],
      ],
      'BAD'
    )
  );
});
test('moving average carries rounding remainder through the last unit', () => {
  const first = { before: '0', quantity: '3000000', after: '3000000' };
  const input = valuation(first, null, null, 103, 'HALF_UP');
  const add = valuation(
    { before: first.after, quantity: '1000000', after: '4000000' },
    input,
    null,
    101,
    'HALF_UP'
  );
  assert.equal(add.value, '410');
  const out = valuation({ before: add.after, quantity: '1000000', after: '3000000' }, add, null, null, 'HALF_UP');
  assert.equal(out.change, '-103');
  assert.equal(
    valuation({ before: out.after, quantity: out.after, after: '0' }, out, null, null, 'HALF_UP').value,
    '0'
  );
  assert.throws(() => valuation(first, out, null, 101, 'HALF_UP'));
  assert.throws(() => valuation({ ...first, before: null }, null, null, 101, 'HALF_UP'));
});
test('strict mapped CSV treats cells as data and uses currency precision', () => {
  const parse = (amount, code, ref = 'entry') =>
    statement(
      'day,value,code,ref,memo\n2025-06-02,' + amount + ',' + code + ',' + ref + ',"Stock, new"',
      [2, 0, 3, 1, 4]
    )[0];
  assert.equal(parse('-1.012', 'KWD').amount, '-1012');
  assert.throws(() => parse('1.011', 'AED'));
  assert.throws(() => parse('1.0', 'JPY'));
  for (const ref of ['=cmd', ' +1', '-2', '@test', '＝2']) {
    assert.throws(() => parse('1', 'JPY', ref));
    assert.equal(csvCells([[ref]]).slice(0, 2), '"\'');
  }
  assert.throws(() => statement('X'.repeat(65537), []));
});
