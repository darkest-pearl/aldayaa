import assert from 'node:assert/strict';
export async function customerJourney({
  request,
  post,
  get,
  prep,
  approver,
  reader,
  day,
  periodId,
  phase,
  first,
  db,
}) {
  const base = { day, currency: 'AED' };
  await request('restaurant-admin/finance?restaurantSlug=demo-restaurant&view=CUSTOMERS', prep, undefined, 403);
  const call = (who, op, b, status) => post(who, 'CUSTOMER', { op, ...b }, status);
  const sheet = () => get('CUSTOMERS&currency=AED');
  await get('CUSTOMERS', reader, 403);
  let n = 0;
  const issue = async (kind, input, postIt = false) => {
    phase('customer ' + kind);
    const body = { ...base, kind, input, reference: 'CASE' + ++n };
    const { id } = await call(prep, 'CREATE', body);
    await call(prep, 'SUBMIT', { id });
    if (n === 1) {
      await call(prep, 'APPROVE', { id }, 403);
      await first([1, 2].map(() => call(approver, 'APPROVE', { id }, null)));
    } else await call(approver, 'APPROVE', { id });
    if (postIt) {
      phase('journal ' + kind);
      const journal = await call(prep, 'JOURNAL', { id, periodId });
      await post(prep, 'SUBMIT', journal);
      await post(approver, 'POST', journal);
    }
    return id;
  };
  const customer = await issue('ACCOUNT', { type: 'BUSINESS', name: 'Synthetic', terms: 7, contract: 'REVIEWED' });
  const department = 'Counter';
  const line = { type: 'SERVICE', label: 'Event', quantity: 1, unit: '55.50', discount: '1.00' };
  const invoice = await issue(
    'AR_BILL',
    { customer, department, lines: [line, { ...line, type: 'PRODUCT', discount: '0' }] },
    true
  );
  phase('customer simulated notices');
  const notice = (who, id, event, version, status) =>
    call(who, 'NOTICE', { id, event, version, locale: 'ar' }, status);
  await notice(prep, invoice, 'DRAFT', 0, 409);
  await notice(approver, customer, 'VERIFY', 0);
  await notice(prep, customer, 'DRAFT', 0);
  await notice(approver, customer, 'QUEUE', 1);
  await notice(prep, invoice, 'DRAFT', 0);
  await notice(prep, invoice, 'QUEUE', 1, 403);
  await notice(approver, invoice, 'QUEUE', 1);
  await notice(approver, invoice, 'QUEUE', 1, 409);
  await notice(approver, invoice, 'SIMULATE', 2);
  assert.equal((await notice(approver, invoice, 'ACK', 3)).data.state, 'SIMULATED_ACK');
  await notice(approver, customer, 'WITHDRAW', 1);
  await notice(approver, customer, 'SIMULATE', 2, 409);
  await notice(approver, customer, 'VERIFY', 2);
  await notice(approver, customer, 'SIMULATE', 2, 409);
  await notice(approver, customer, 'CANCEL', 2);
  const receipt = await issue('AR_CASH', { customer, amount: '125.00' }, true);
  const allocation = await issue('AR_APPLY', { invoice, receipt, amount: '40.00' }, true);
  const reason = 'Return';
  await issue('AR_CREDIT', { invoice, amount: '11.00', reason }, true);
  await call(
    prep,
    'CREATE',
    { ...base, kind: 'AR_APPLY', reference: 'OVER', input: { invoice, receipt, amount: '60' } },
    409
  );
  const plan = {
    periodId,
    department,
    version: 1,
    revenue: '100',
    expense: '5',
    forecast: '6',
    capital: '0',
    explanation: 'Plan',
    proposal: 'Review',
  };
  await issue('BUDGET', plan);
  await issue('BUDGET', { ...plan, version: 2 });
  phase('customer reporting');
  const times = [];
  let report;
  for (let i = 0; i < 8; i++) {
    const t = Date.now();
    report = await sheet();
    times.push(Date.now() - t);
  }
  console.log('Customer report ms', times.sort((a, b) => a - b).join(','));
  const facts = (
    await db.query(
      `SELECT i.kind,finance_projection(i)->'facts' x FROM "AgentInstance" i WHERE i."restaurantId"='citrus' AND i.kind IN ('RECEIVABLES','CONTROLLER','INTERNAL_AUDIT','BOOKKEEPING','PAYABLES')`
    )
  ).rows;
  assert.equal(facts.length, 5);
  const evidence = (k) => facts.find((f) => f.kind === k).x;
  assert.equal(evidence('RECEIVABLES').issued, 1);
  assert.equal(evidence('CONTROLLER').budgets, 1);
  assert.equal(evidence('INTERNAL_AUDIT').differences, 0);
  assert.equal(evidence('BOOKKEEPING').missingCustomerJournals, 0);
  assert.equal(report.summary.integrity.differences, 0);
  assert.equal(report.summary.integrity.arControl, '5900');
  assert.equal(report.summary.integrity.liability, '8500');
  assert.equal(report.summary.budgets.length, 1);
  assert.equal(report.records.find((x) => x.id === invoice).data.tax.tax, '1000');
  assert.equal(report.balances.find((x) => x.id === invoice).overdue, 0);
  const aging = await get('REPORT&currency=AED&from=' + day + '&to=' + day);
  assert.equal(aging.aging.find((a) => a.kind === 'AR_BILL' && a.bucket === 'CURRENT').amount, '5900');
  const query = { view: 'CUSTOMERS', currency: 'AED', customer };
  const statement = await call(prep, 'EXPORT', { query });
  assert.equal(statement.records.length, 5);
  await issue('DISPUTE', { invoice, reason });
  assert.ok((await sheet()).balances.find((x) => x.id === invoice).disputed);
  await issue('RELEASE', { invoice, reason });
  await issue('AR_UNAPPLY', { allocation, reason }, true);
  await issue('AR_APPLY', { invoice, receipt, amount: '99' }, true);
  await issue('AR_REFUND', { receipt, amount: '26', reason }, true);
  assert.equal((await sheet()).summary.integrity.arOpen, '0');
  const sale = (
    await db.query(
      `SELECT substring("sourceKey",6) id FROM "BookJournal" WHERE "restaurantId"='citrus' AND kind='SALE' AND state='POSTED' LIMIT 1`
    )
  ).rows[0];
  const copy = await issue('ORDER_COPY', { customer, orderId: sale.id });
  await call(prep, 'JOURNAL', { id: copy, periodId }, 409);
  await assert.rejects(db.query('DELETE FROM "FiscalRecord" WHERE id=$1', [invoice]), /immutable/i);
}
