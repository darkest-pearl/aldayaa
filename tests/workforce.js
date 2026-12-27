import assert from 'node:assert/strict';
import { chromium } from 'playwright';
export async function workforce({ origin, db, request, sessions, phase, first }) {
  const path = 'restaurant-admin/workforce?restaurantSlug=citrus',
    month = '2024-03',
    employeeId = 'sample-worker',
    reason = 'Synthetic case';
  const post = (who, action, body, status) => request(path, who, { action, ...body }, status);
  const profile = (who, id = employeeId, status) =>
    request(path + '&view=PROFILE&month=' + month + '&employeeId=' + id, who, undefined, status);
  const prep = 'pay_prepare',
    approver = 'pay_approve',
    owner = 'client';
  const answer = (who, id, status, approve = true) =>
    post(who, 'DECIDE', { employeeId, id, approve, reason }, status);
  phase('workforce directory');
  await request(path, 'kitchen', undefined, 403);
  await request(path.replace('citrus', 'demo-restaurant'), 'self', undefined, 403);
  await profile('hr', 'foreign', 403);
  const create = {
    number: 'E02',
    name: 'Sam Example',
    position: 'Host',
    department: 'Floor',
    contact: 'Business extension',
    startDate: '2024-03-16',
    type: 'Monthly',
  };
  const other = (await post('hr', 'CREATE', create)).id;
  await post('hr', 'CREATE', create, 409);
  await post('self', 'CREATE', create, 403);
  await profile('self', other, 403);
  await post(owner, 'LINK', { employeeId: other, accountId: 'self', email: 'self@example.invalid' }, 409);
  await post(owner, 'LINK', { employeeId: other, accountId: 'trainee', email: 'self@example.invalid' }, 403);
  await post(owner, 'LINK', { employeeId: other, accountId: 'trainee', email: 'trainee@example.invalid' });
  await profile('trainee', other, 403);
  await db.query(
    `INSERT INTO "RestaurantUser"(id,"restaurantId",role,email,"passwordHash","updatedAt") VALUES('outsider','demo-restaurant','OPERATOR','other@example.invalid','disabled',now())`
  );
  await assert.rejects(db.query(`UPDATE "Employee" SET "accountId"='outsider' WHERE id=$1`, [other]), {
    code: '23503',
  });
  phase('schedule and clock');
  const templateId = (
    await post('manager', 'TEMPLATE', { name: 'Overnight', start: '22:00', end: '06:00', rest: false, minutes: 30 })
  ).id;
  const day = '2024-03-08',
    assign = { employeeId, templateId, day, weeks: 1, publish: false };
  const draft = await post('manager', 'ASSIGN', assign);
  assert.equal((await profile('self')).shifts.length, 0);
  const shift = await post('manager', 'ASSIGN', { ...assign, publish: true, previousId: draft.id, reason });
  await post('manager', 'ASSIGN', assign, 409);
  const change = await post('self', 'CHANGE', { employeeId, shiftId: shift.id, templateId, day, reason });
  await answer('manager', change.id);
  assert.equal((await profile('manager')).shifts.length, 3);
  const clock = (kind) => post('self', 'CLOCK', { employeeId, kind }, null);
  await first([clock('IN'), clock('IN')]);
  assert.equal(
    (await request(path, 'manager')).people.find((p) => p.id === employeeId).clock.employeeId,
    employeeId
  );
  assert.equal(await clock('BREAK'), 200);
  assert.equal(await clock('OUT'), 409);
  assert.equal(await clock('RESUME'), 200);
  await first([clock('OUT'), clock('OUT')]);
  const manual = { employeeId, day, start: '22:10', end: '06:00', minutes: 30, reason };
  const intervalId = (await post('manager', 'MANUAL', manual)).id;
  await post('manager', 'MANUAL', manual, 409);
  const correction = await post('self', 'CORRECTION', { ...manual, start: '22:00', intervalId, version: 1 });
  await answer('self', correction.id, 403);
  await first([answer('manager', correction.id, null), answer('manager', correction.id, null)]);
  assert.equal(
    (await db.query('SELECT id FROM "AttendanceEvent" WHERE "intervalId"=$1', [intervalId])).rowCount,
    2
  );
  phase('leave limits');
  const category = 'ANNUAL',
    effective = month + '-01';
  await post(owner, 'LEAVE_POLICY', { category, effective, paid: true, partial: true, minutes: 480 });
  const grant = await post('hr', 'BALANCE', { employeeId, day: effective, category, minutes: 240, reason });
  await answer('hr', grant.id, 403);
  await answer(owner, grant.id);
  const leave = async (day) =>
    (await post('self', 'LEAVE', { employeeId, day, category, start: '09:00', minutes: 240, reason })).id;
  const a = await leave('2024-03-10'),
    b = await leave('2024-03-11');
  await first([answer('hr', a, null), answer('hr', b, null)]);
  const review = await profile('hr'),
    denied = review.requests.find((x) => x.state === 'PENDING');
  assert.equal(review.balances.ANNUAL, 0);
  await answer('hr', denied.id, 200, false);
  const cancelled = await post('self', 'CANCEL', { employeeId, reason, originalId: denied.id === a ? b : a });
  await answer('hr', cancelled.id);
  await answer('hr', await leave('2024-03-12'));
  phase('timesheet');
  const sheet = { employeeId, month, revision: 0, payable: 25200, overtime: 1800, reason };
  await first([1, 2].map(() => post('manager', 'SHEET', sheet, null)));
  const totals = (await request(path + '&view=REPORT&month=' + month, 'manager')).totals;
  assert.equal(totals.approved, 27000);
  const reviewed = await profile('self');
  assert.equal(reviewed.time.last.snapshot.totals.recorded, 27000);
  assert.equal(reviewed.time.last.snapshot.totals.paid, 14400);
  phase('payroll policies');
  const policy = {
    effective,
    proration: 'CALENDAR',
    rounding: 'HALF_UP',
    monthlyHours: 160,
    overtimeBps: 15000,
    unpaid: 'RETAIN',
    retentionMonths: 24,
  };
  await post(owner, 'POLICY', policy);
  const rate = { employeeId, effective, basis: 'HOURLY', rate: '10.00', currency: 'AED', allowance: '0' };
  await post('manager', 'RATE', rate, 403);
  await post('hr', 'RATE', rate, 403);
  await post(prep, 'RATE', { ...rate, rate: '1.234' }, 400);
  await post(owner, 'POLICY', { ...policy, effective: '2024-02-01' });
  await post(prep, 'RATE', { ...rate, basis: 'MONTHLY', effective: '2024-02-01', rate: '1800' });
  await post(prep, 'RATE', rate);
  await post(prep, 'RATE', { ...rate, effective: '2024-04-01', rate: '20' });
  const run = (who, stage, revision, status) => post(who, 'RUN', { stage, month, revision }, status);
  const payroll = () => request(path + '&view=PAYROLL&month=' + month, prep);
  await request(path + '&view=PAYROLL', 'manager', undefined, 403);
  await run(prep, 'DRAFT', 0);
  await run(prep, 'CALCULATED', 1);
  assert.equal((await payroll()).run.snapshot.errors.length, 1);
  await run(prep, 'REVIEW', 2, 409);
  await post(prep, 'RATE', {
    ...rate,
    employeeId: other,
    effective: create.startDate,
    basis: 'MONTHLY',
    rate: '3100',
  });
  phase('payroll calculation and approval');
  await run(prep, 'CALCULATED', 2);
  await run(prep, 'REVIEW', 3);
  await run(prep, 'APPROVED', 4, 403);
  await run('manager', 'APPROVED', 4, 403);
  const item = await post(prep, 'ITEM', { employeeId, month, kind: 'BONUS', amount: '1', currency: 'AED', reason });
  await answer(approver, item.id);
  await run(approver, 'APPROVED', 4, 409);
  await run(prep, 'CALCULATED', 4);
  await run(prep, 'REVIEW', 5);
  await run(approver, 'APPROVED', 6);
  await first([1, 2].map(() => run(approver, 'FINALIZED', 7, null)));
  const { slip } = await profile('self');
  assert.equal(slip.amounts.net, '11850');
 assert.equal((await post('self','EXPORT',{month,employeeId})).lines[0].id,slip.id)
 assert.equal((await post(prep,'EXPORT',{month})).lines.length,2)
 await post('manager','EXPORT',{month},403)
 await post('self','EXPORT',{month,employeeId:other},403)
  assert.equal((await profile(prep, other)).slip.amounts.net, '160000');
  for (const who of ['manager', 'hr']) {
    const limited = await profile(who);
    assert.ok(!limited.rates && !limited.slip && !limited.requests.some((x) => x.kind === 'BONUS'));
  }
  await profile('self', other, 403);
  const response = await fetch(
    origin + '/api/' + path + '&view=PROFILE&employeeId=' + employeeId + '&month=' + month,
    { headers: { cookie: sessions.self } }
  );
  assert.match(response.headers.get('cache-control'), /private.*no-store/);
  await post('manager', 'SHEET', { ...sheet, revision: 1 }, 409);
  await assert.rejects(db.query('UPDATE "PayLine" SET net=0'), /immutable/i);
  await assert.rejects(db.query('DELETE FROM "PayrollRun"'), /immutable/i);
  const amend = await post(prep, 'ITEM', {
    employeeId,
    month: '2024-04',
    kind: 'CREDIT',
    amount: '3.25',
    currency: 'AED',
    reason,
    lineId: slip.id,
  });
  await answer(approver, amend.id);
  await post(approver, 'RECORD', { employeeId, lineId: slip.id, reference: 'Synthetic receipt 1' });
  assert.equal((await profile('self')).slip.recorded, true);
  const browser = await chromium.launch();
  try {
    for (const [width, lang, who] of [
      [390, 'ar', 'self'],
      [1360, 'en', prep],
    ]) {
      phase('payslip ' + lang);
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const [name, value] = sessions[who].split('=');
      await page.context().addCookies([
        { name, value, url: origin },
        { name: 'language', value: lang, url: origin },
      ]);
      await page.goto(origin + '/r/citrus/admin/workforce');
      const target = page.getByRole('button', { name: /Noor Sample/ });
      await target.waitFor({ timeout: 9000 });
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('month=' + month)),
        page.locator('input[type=month]').fill(month),
      ]);
      await target.click();
      await page.getByTestId('payslip').waitFor({ timeout: 7000 });
      assert.equal(await page.locator('html').getAttribute('dir'), lang === 'ar' ? 'rtl' : 'ltr');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.close();
    }
  } finally {
    await browser.close();
  }
  phase('attendance revocation');
  await db.query(
    `UPDATE "ModuleGrant" SET state='REVOKED' WHERE "restaurantId"='citrus' AND "moduleKey"='ATTENDANCE'`
  );
  assert.equal(await clock('IN'), 403);
  assert.equal((await profile('self')).time, undefined);
  phase('fixed pay independent of attendance');
  for (const [revision, stage] of ['DRAFT', 'CALCULATED', 'REVIEW', 'APPROVED', 'FINALIZED'].entries()) {
    await post(revision < 3 ? prep : approver, 'RUN', { month: '2024-02', stage, revision });
  }
  assert.equal(
    (await request(path + '&view=PROFILE&employeeId=' + employeeId + '&month=2024-02', 'self')).slip.amounts.net,
    '180000'
  );
  await db.query(
    `UPDATE "ModuleGrant" SET state='REVOKED' WHERE "restaurantId"='citrus' AND "moduleKey"='PAYROLL'`
  );
  assert.equal((await profile('self')).slip, undefined);
 await post('self','EXPORT',{employeeId,month},403)
 await post(owner,'EXPORT',{month},403)
 await post(owner,'POLICY',{...policy,effective:'2024-07-01'},403)
 await post(prep,'POLICY',policy,403)
 await profile('hr',other)
  await request(path + '&view=PAYROLL', prep, undefined, 403);
  await db.query(`UPDATE "ModuleGrant" SET state='ACTIVE' WHERE "restaurantId"='citrus' AND "moduleKey"='PAYROLL'`);
  await db.query(
    `UPDATE "ModuleGrant" SET state='ACTIVE' WHERE "restaurantId"='citrus' AND "moduleKey"='ATTENDANCE'`
  );
  phase('commercial revocation and offboarding');
  const grantState = async (state) =>
    db.query(
      `UPDATE "ModuleGrant" SET state=$1 WHERE "restaurantId"='citrus' AND "moduleKey"='EMPLOYEE_MANAGEMENT'`,
      [state]
    );
  await grantState('REVOKED');
  await profile('self', employeeId, 403);
  await grantState('ACTIVE');
  await post('hr', 'STATUS', { employeeId: other, status: 'ENDED', endDate: '2024-04-30', reason });
  await post('hr', 'STATUS', { employeeId: other, status: 'ARCHIVED', reason });
  phase('off-cycle settlements')
 const former=(await profile(prep,other)).slip
 for(const kind of ['OFF_CREDIT','OFF_DEBIT','OFF_COMPENSATION']){
 const off={employeeId:other,kind,lineId:former.id,currency:'AED',day:'2024-05-10',amount:'4',reason}
 await post('manager','OFF',off,403)
 const {id}=await post(prep,'OFF',off)
 const settle={employeeId:other,id,reference:'receipt '+kind}
 await post(approver,'SETTLE_OFF',settle,404)
 await post(prep,'DECIDE',{employeeId:other,id,approve:true,reason},403)
 await post(approver,'DECIDE',{employeeId:other,id,approve:true,reason})
 await post(approver,'SETTLE_OFF',settle)
 await post(approver,'SETTLE_OFF',settle,409)
 }
 assert.equal((await profile(prep,other)).slip.id,former.id)
 await profile('trainee',other,403)
 await post(owner, 'WITHDRAW', { employeeId, reason });
  await profile('self', employeeId, 403);
  assert.equal((await profile(prep)).slip.amounts.net, '11850');
phase('payroll batches')
 await db.query(`INSERT INTO "Employee"(id,"restaurantId","actorId",number,name,contact,position,department,"startDate",type,status)
 SELECT 'bulk'||n,'citrus','hr','bulk'||n,'Bulk','','Service','Dining','2024-06-01','FULL_TIME','ACTIVE'
 FROM generate_series(1,205)n`)
 const started=Date.now()
 for(const [revision,stage] of ['DRAFT','CALCULATED'].entries())await post(prep,'RUN',{month:'2024-06',stage,revision})
 const {snapshot}=(await db.query(`SELECT snapshot FROM "PayrollRun" WHERE "restaurantId"='citrus' AND month='2024-06'`)).rows[0]
 assert.equal(snapshot.errors.filter(x=>x.employee.id.startsWith('bulk')).length,205)
 console.log('Payroll draft and calculation across three batches',Date.now()-started,'ms')
 console.log(
    'Workforce acceptance passed including approvals, compensation, payroll and private bilingual payslips.'
  );
}
