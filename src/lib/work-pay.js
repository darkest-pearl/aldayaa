import { isDeepStrictEqual } from 'node:util';
import { blocked } from './module-policy';
import { minor } from './money';
import { ensure, period } from './work-time';
import { financial, monthly } from './work-records';
import { calculate, laborTotals } from './pay-engine';

const json = (x) => JSON.parse(JSON.stringify(x));
const select = { id: true };
async function batch(c, month) {
  const { tx, restaurantId, modules } = c;
  const { first, last, filter } = period(month);
  const policy = await tx.payrollPolicy.findFirst({
    where: { restaurantId, effective: { lte: first } },
    orderBy: { effective: 'desc' },
  });
  const restaurant = await tx.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true, name: true },
  });
  const entries = await tx.workforceRequest.findMany({
    where: { restaurantId, day: filter, state: { in: ['PENDING', 'APPROVED'] } },
    orderBy: { id: 'asc' },
  });
  const employees = await tx.employee.findMany({
    where: {
      restaurantId,
      startDate: { lte: last },
      OR: [
        { endDate: null },
        { endDate: { gte: first } },
        { id: { in: entries.filter((x) => financial.includes(x.kind)).map((x) => x.employeeId) } },
      ],
    },
    orderBy: { id: 'asc' },
    select: { id: true, name: true, number: true, department: true, startDate: true, endDate: true },
  });
  const lines = [],
    errors = [];
  for (const employee of employees) {
    const employeeId = employee.id;
    try {
      const changes = entries.filter((x) => x.employeeId === employeeId);
      ensure(!changes.some((x) => x.state === 'PENDING'), 'Pending review');
      const items = changes
        .filter((r) => r.kind === 'LEAVE' || financial.includes(r.kind))
        .map(({ id, kind, payload, reviewerId, lineId, leavePolicyId, day }) => ({
          id,
          kind,
          payload,
          reviewerId,
          lineId,
          leavePolicyId,
          day,
        }));
      const agreement = await tx.compensation.findFirst({
        where: { restaurantId, employeeId, effective: { lte: last } },
        orderBy: { effective: 'desc' },
      });
      ensure(agreement, 'Agreement required');
      let sheet = null;
      const hours = await tx.timesheet.findFirst({
        where: { restaurantId, employeeId, month },
        orderBy: { revision: 'desc' },
      });
      const worked = await tx.workInterval.findFirst({ where: { restaurantId, employeeId, day: filter }, select });
      if (agreement.basis === 'HOURLY' || hours || worked) {
        ensure(modules.has('ATTENDANCE'), 'Attendance required');
        const { current } = await monthly(c, employeeId, month);
        ensure(current, 'Timesheet required');
        sheet = {
          id: hours.id,
          revision: hours.revision,
          payable: hours.payable,
          overtime: hours.overtime,
          actorId: hours.actorId,
        };
      }
      const inputs = json({ employee, month, policy, agreement, sheet, entries: items });
      lines.push({ ...inputs, amounts: calculate(inputs) });
    } catch (e) {
      if (![400, 409].includes(e.status)) throw e;
      errors.push({ employee, message: e.message });
    }
  }
  return json({ restaurant, month, lines, errors, totals: laborTotals(lines) });
}
export async function finance(c, { month }) {
  const { tx, restaurantId, has } = c;
  if (!has('PAY_PREPARE') && !has('PAY_APPROVE')) throw blocked();
  const run = await tx.payrollRun.findFirst({ where: { restaurantId, month } });
  const policy = await tx.payrollPolicy.findFirst({
    where: { restaurantId, effective: { lte: month + '-01' } },
    orderBy: { effective: 'desc' },
  });
  return {
    run,
    policy,
    mine: run?.actorId === c.actorId,
    isReviewer: run?.reviewerId === c.actorId,
    canApprove:
      run?.actorId !== c.actorId &&
      !run?.snapshot.lines?.some((x) => x.agreement.actorId === c.actorId) &&
      !(await tx.employee.findFirst({
        where: {
          restaurantId,
          accountId: c.actorId,
          id: { in: run?.snapshot.lines?.map((x) => x.employee.id) || [] },
        },
        select,
      })),
    history: await tx.payrollRun.findMany({
      where: { restaurantId, month: { lte: month } },
      orderBy: { month: 'desc' },
      take: 12,
      select: { month: true, state: true, revision: true, finalizedAt: true },
    }),
  };
}
export async function payroll(c, action, b) {
  const { tx, actorId, restaurantId, base, now, today, only, person } = c;
  const { month, stage, revision, effective } = b;
  c.fresh();
  if (action === 'POLICY' || action === 'RATE') {
    ensure(
      !(await tx.payrollRun.findFirst({
        where: { restaurantId, state: 'FINALIZED', month: { gte: effective.slice(0, 7) } },
      })),
      'Closed period'
    );
    if (action === 'POLICY') {
      ensure(effective.endsWith('-01'), 'First of month required');
      return tx.payrollPolicy.create({ data: { ...base, ...b }, select });
    }
    if (c.mine) throw blocked();
    ensure(
      effective >= person.startDate &&
        (!person.endDate || effective <= person.endDate) &&
        (effective.endsWith('-01') || effective === person.startDate),
      'First of month required'
    );
    const pending = await tx.workforceRequest.findMany({
      where: {
        restaurantId,
        employeeId: b.employeeId,
        day: { gte: effective.slice(0, 7) + '-01' },
        state: 'APPROVED',
        kind: { in: financial },
      },
      select: { payload: true },
    });
    ensure(
      pending.every((x) => x.payload.currency === b.currency),
      'Currency mismatch'
    );
    return tx.compensation.create({
      data: {
        ...base,
        ...b,
        rate: String(minor(b.rate, b.currency, true)),
        allowance: String(minor(b.allowance, b.currency)),
      },
      select,
    });
  }
  if (action === 'RECORD') {
    if (c.mine) throw blocked();
    await tx.payLine.findFirstOrThrow({ where: { restaurantId, employeeId: b.employeeId, id: b.lineId } });
    return tx.disbursement.create({ data: { ...base, lineId: b.lineId, reference: b.reference }, select });
  }
  const review = stage === 'APPROVED' || stage === 'FINALIZED';
  only(review ? 'PAY_APPROVE' : 'PAY_PREPARE');
  const run = await tx.payrollRun.findFirst({ where: { restaurantId, month } });
  ensure((run?.revision || 0) === revision && run?.state !== 'FINALIZED', 'Stale record');
  if (stage === 'DRAFT') {
    ensure(!run);
    return tx.payrollRun.create({ data: { ...base, month, state: stage, snapshot: {}, revision: 1 }, select });
  }
  ensure(run && month < today.slice(0, 7), 'Period still open');
  if (review && run.actorId === actorId) throw blocked();
  if (stage === 'REVIEW' && run.actorId !== actorId) throw blocked();
  if (stage === 'FINALIZED' && run.reviewerId !== actorId) throw blocked();
  const snapshot = await batch(c, month);
  const data = { state: stage, revision: revision + 1 };
  if (stage === 'CALCULATED') {
    Object.assign(data, { actorId, snapshot, reviewerId: null, reviewedAt: null });
  } else {
    ensure(
      run.state === { REVIEW: 'CALCULATED', APPROVED: 'REVIEW', FINALIZED: 'APPROVED' }[stage],
      'Stale record'
    );
    ensure(
      snapshot.lines.length && !snapshot.errors.length && isDeepStrictEqual(snapshot, run.snapshot),
      'Recalculate'
    );
    if (review) {
      const own = await tx.employee.findFirst({ where: { restaurantId, accountId: actorId } });
      if (snapshot.lines.some((l) => l.employee.id === own?.id || l.agreement.actorId === actorId)) throw blocked();
    }
    if (stage === 'APPROVED') Object.assign(data, { reviewerId: actorId, reviewedAt: now });
    if (stage === 'FINALIZED') {
      data.finalizedAt = now;
      await tx.payLine.createMany({
        data: snapshot.lines.map((line) => ({
          ...base,
          month,
          runId: run.id,
          employeeId: line.employee.id,
          currency: line.amounts.currency,
          net: line.amounts.net,
          snapshot: { ...line, restaurant: snapshot.restaurant, revision: data.revision },
        })),
      });
    }
  }
  return tx.payrollRun.update({ where: { restaurantId, id: run.id }, data, select });
}
