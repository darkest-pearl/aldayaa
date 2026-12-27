import { isDeepStrictEqual } from 'node:util';
import { minor } from './money.js';
import { blocked } from './module-policy';
import { ensure, period, elapsed, nextDay, windowAt, summarize } from './work-time.js';
import { instant } from './wall-time.js';

export const ordinaryPay = ['BONUS', 'DEDUCTION', 'CREDIT', 'DEBIT'];
export const financial = [...ordinaryPay, 'OFF_CREDIT', 'OFF_DEBIT', 'OFF_COMPENSATION'];
const selected = { id: true };
const json = (data) => JSON.parse(JSON.stringify(data));
const employed = (p, day) => ensure(p.startDate <= day && (!p.endDate || p.endDate >= day), 'Outside employment');
export async function unlocked({ tx, restaurantId }, day) {
  ensure(
    !(await tx.payrollRun.findFirst({ where: { restaurantId, month: day.slice(0, 7), state: 'FINALIZED' } })),
    'Closed period'
  );
}
async function noConflict({ tx, restaurantId }, employeeId, startAt, endAt, id) {
  ensure(
    !(await tx.workInterval.findFirst({
      where: {
        restaurantId,
        employeeId,
        ...(id && { id: { not: id } }),
        ...(endAt && { startAt: { lt: endAt } }),
        OR: [{ endAt: null }, { endAt: { gt: startAt } }],
      },
    })),
    'Overlapping attendance'
  );
}
const overlaps = (r, a, b) => new Date(r.payload.startAt) < b && new Date(r.payload.endAt) > a;
async function checkLeave({ tx, restaurantId }, employeeId, start, end) {
  const rows = await tx.workforceRequest.findMany({
    where: {
      restaurantId,
      employeeId,
      kind: 'LEAVE',
      state: 'APPROVED',
      day: { gte: nextDay(start.toISOString().slice(0, 10), -2), lte: nextDay(end.toISOString().slice(0, 10), 2) },
    },
  });
  ensure(!rows.some((r) => overlaps(r, start, end)), 'Leave conflict');
}
export async function schedule(c, b) {
  const { tx, restaurantId, person, base, zone } = c,
    { employeeId, templateId, previousId, weeks, override } = b;
  if (override) c.only('OWNER');
  if (previousId) {
    ensure(weeks === 1 && b.reason);
    const original = await tx.workShift.findFirstOrThrow({ where: { restaurantId, id: previousId } });
    await unlocked(c, original.day);
    ensure(original.state !== 'REPLACED' && (original.state !== 'PUBLISHED' || b.publish), 'Stale schedule');
    await tx.workShift.update({ where: { id: previousId, restaurantId }, data: { state: 'REPLACED' } });
    await c.audit('REPLACED', original.employeeId, { previousId, reason: b.reason, state: original.state });
  }
  const t = await tx.shiftTemplate.findFirstOrThrow({ where: { restaurantId, id: templateId } });
  let result;
  for (let i = 0; i < weeks; i++) {
    const day = nextDay(b.day, i * 7);
    employed(person, day);
    await unlocked(c, day);
    const { startAt, endAt } = windowAt(day, t.start, t.end, zone, t.minutes, t.rest);
    const hit = await tx.workShift.findFirst({
      where: {
        employeeId,
        restaurantId,
        state: { not: 'REPLACED' },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
    });
    ensure(!hit || override, 'Schedule overlap');
    if (!t.rest) await checkLeave(c, employeeId, startAt, endAt);
    result = await tx.workShift.create({
      data: {
        ...base,
        employeeId,
        templateId,
        day,
        zone,
        startAt,
        endAt,
        override,
        previousId,
        state: b.publish ? 'PUBLISHED' : 'DRAFT',
      },
      select: selected,
    });
  }
  return result;
}
async function revise(c, b, old) {
  const { tx, base, restaurantId, now, zone, person } = c;
  const { employeeId, day, start, end, minutes, reason } = b;
  employed(person, day);
  await unlocked(c, day);
  const { startAt, endAt } = windowAt(day, start, end, old?.zone || zone, minutes);
  ensure(endAt <= now, 'Future work');
  if (old) ensure(old.day === day && old.version === b.version, 'Stale record');
  await noConflict(c, employeeId, startAt, endAt, old?.id);
  await checkLeave(c, employeeId, startAt, endAt);
  const change = { startAt, endAt, seconds: minutes * 60, pausedAt: null };
  const row = old
    ? await tx.workInterval.update({
        where: { restaurantId, id: old.id },
        data: { ...change, version: { increment: 1 } },
      })
    : await tx.workInterval.create({
        data: { ...base, ...change, employeeId, day, zone, version: 1, source: 'MANUAL' },
      });
  await tx.attendanceEvent.create({
    data: {
      ...base,
      employeeId,
      intervalId: row.id,
      at: now,
      reason,
      kind: old ? 'CORRECTION' : 'MANUAL',
      source: 'MANAGER',
      details: json({ old, change }),
    },
  });
  return { id: row.id };
}
export async function attend(c, b) {
  if (!b.kind) return revise(c, b);
  const { tx, base, restaurantId, person, now, zone, today } = c,
    { employeeId, kind } = b;
  let row = await tx.workInterval.findFirst({ where: { restaurantId, employeeId, endAt: null } });
  if (kind === 'IN') {
    ensure(!row && person.status === 'ACTIVE', 'Check clock');
    employed(person, today);
    await unlocked(c, today);
    await checkLeave(c, employeeId, now, new Date(+now + 1));
    row = await tx.workInterval.create({
      data: { ...base, employeeId, day: today, zone, startAt: now, seconds: 0, version: 1, source: 'SELF' },
    });
  } else {
    ensure(row && !!row.pausedAt === (kind === 'RESUME'), 'Check clock');
    await unlocked(c, row.day);
    const data =
      kind === 'BREAK'
        ? { pausedAt: now }
        : kind === 'RESUME'
          ? { pausedAt: null, seconds: row.seconds + elapsed(row.pausedAt, now) }
          : { endAt: now };
    // Always accept real clock-out. Review overlaps before any payable time.
    await tx.workInterval.update({
      where: { restaurantId, id: row.id },
      data: { ...data, version: { increment: 1 } },
    });
  }
  await tx.attendanceEvent.create({
    data: { ...base, employeeId, intervalId: row.id, kind, source: 'SELF', at: now, details: {} },
  });
  return { id: row.id };
}
export function balance(rows, category, day) {
  let n = 0;
  for (const r of rows)
    if (r.state === 'APPROVED' && r.day <= day && r.payload.category === category)
      n += r.kind === 'BALANCE' ? r.payload.minutes : r.kind === 'LEAVE' ? -r.payload.minutes : 0;
  return n;
}
async function checkBalance(c, employeeId, day, payload, kind) {
  const rows = await c.tx.workforceRequest.findMany({
    where: { restaurantId: c.restaurantId, employeeId, state: 'APPROVED', kind: { in: ['LEAVE', 'BALANCE'] } },
    orderBy: { day: 'asc' },
  });
  rows.push({ kind, day, payload, state: 'APPROVED' });
  let n = 0;
  const ledger = new Map();
  for (const row of rows)
    if (row.payload.category === payload.category)
      ledger.set(row.day, (ledger.get(row.day) || 0) + (row.kind === 'LEAVE' ? -1 : 1) * row.payload.minutes);
  for (const date of [...ledger.keys()].sort()) {
    n += ledger.get(date);
    ensure(n >= 0, 'Balance exceeded');
  }
}
async function validateLeave(c, employeeId, payload, id) {
  const { tx, restaurantId } = c;
  const a = new Date(payload.startAt),
    b = new Date(payload.endAt);
  await noConflict(c, employeeId, a, b);
  const rows = await tx.workforceRequest.findMany({
    where: {
      restaurantId,
      employeeId,
      kind: 'LEAVE',
      day: { gte: nextDay(a.toISOString().slice(0, 10), -2), lte: nextDay(b.toISOString().slice(0, 10), 2) },
      state: { in: ['PENDING', 'APPROVED'] },
      ...(id && { id: { not: id } }),
    },
  });
  ensure(!rows.some((r) => overlaps(r, a, b)), 'Leave conflict');
}
export async function requestChange(c, action, b) {
  const { tx, restaurantId, person, zone, base } = c;
  const { employeeId, reason, intervalId, shiftId, originalId, lineId } = b;
  const kind = ['ITEM', 'OFF'].includes(action) ? b.kind : action;
  let payload = {},
    day = b.day,
    leavePolicyId;
  if (action === 'OFF') {
    c.fresh();
    ensure(person.endDate && day > person.endDate && day <= c.today, 'Outside employment');
    await tx.payLine.findFirstOrThrow({
      where: {
        restaurantId,
        employeeId,
        id: lineId,
        currency: b.currency,
        month: { lte: person.endDate.slice(0, 7) },
      },
    });
    payload = {
      amount: String(minor(b.amount, b.currency, true)),
      currency: b.currency,
      department: person.department,
    };
  } else if (action === 'ITEM') {
    c.fresh();
    day = b.month + '-01';
    ensure(
      b.month >= person.startDate.slice(0, 7) && (!person.endDate || b.month <= person.endDate.slice(0, 7)),
      'Outside employment'
    );
    ensure(['DEBIT', 'CREDIT'].includes(kind) === !!lineId);
    if (lineId)
      await tx.payLine.findFirstOrThrow({
        where: { restaurantId, employeeId, id: lineId, currency: b.currency, month: { lt: b.month } },
      });
    payload = { currency: b.currency, amount: String(minor(b.amount, b.currency, true)) };
  } else if (action === 'CHANGE') {
    await tx.workShift.findFirstOrThrow({ where: { restaurantId, employeeId, id: shiftId, state: 'PUBLISHED' } });
    await tx.shiftTemplate.findFirstOrThrow({ where: { restaurantId, id: b.templateId } });
    payload = { templateId: b.templateId };
  } else if (action === 'LEAVE') {
    const p = await tx.leavePolicy.findFirst({
      where: { restaurantId, category: b.category, effective: { lte: day } },
      orderBy: { effective: 'desc' },
    });
    ensure(p && b.minutes <= p.minutes && (p.partial || b.minutes === p.minutes), 'Leave policy required');
    const full = b.minutes === p.minutes;
    const startAt = instant(day, full ? '00:00' : b.start, zone);
    const midnight = instant(nextDay(day), '00:00', zone);
    const endAt = full ? midnight : new Date(+startAt + b.minutes * 60000);
    ensure(endAt <= midnight);
    payload = { category: b.category, minutes: b.minutes, paid: p.paid, zone, startAt, endAt };
    leavePolicyId = p.id;
    await validateLeave(c, employeeId, payload);
  } else if (action === 'CANCEL') {
    const original = await tx.workforceRequest.findFirstOrThrow({
      where: { restaurantId, employeeId, id: originalId, kind: 'LEAVE', state: 'APPROVED' },
    });
    day = original.day;
  } else if (action === 'CORRECTION') {
    const original = await tx.workInterval.findFirstOrThrow({
      where: { restaurantId, employeeId, id: intervalId },
    });
    ensure(original.day === day && original.version === b.version, 'Stale record');
    const { endAt } = windowAt(day, b.start, b.end, original.zone, b.minutes);
    ensure(endAt <= c.now, 'Future work');
    payload = { start: b.start, end: b.end, minutes: b.minutes, version: b.version, original };
  } else if (action === 'BALANCE') payload = { minutes: b.minutes, category: b.category };
  else if (action === 'ABSENCE') payload = { minutes: b.minutes };
  else throw blocked();
  if (!financial.includes(kind)) employed(person, day);
  if (action !== 'OFF') await unlocked(c, day);
  return tx.workforceRequest.create({
    data: {
      ...base,
      employeeId,
      reason,
      day,
      kind,
      payload: json(payload),
      intervalId,
      shiftId,
      originalId,
      lineId,
      leavePolicyId,
      state: 'PENDING',
    },
    select: selected,
  });
}
export const reviewer = (kind) =>
  financial.includes(kind)
    ? 'PAY_APPROVE'
    : kind === 'CORRECTION'
      ? 'TIMEKEEPING'
      : ['ABSENCE', 'CHANGE'].includes(kind)
        ? 'SCHEDULING'
        : 'HR';
export async function decide(c, b) {
  const { tx, restaurantId, person, actorId, now } = c,
    { employeeId, id, approve } = b;
  const r = await tx.workforceRequest.findFirstOrThrow({ where: { restaurantId, employeeId, id } });
  const { payload, day, kind, intervalId, originalId } = r;
  c.only(reviewer(kind));
  if (financial.includes(kind)) c.fresh();
  if (r.actorId === actorId || c.mine) throw blocked();
  ensure(r.state === 'PENDING', 'Already decided');
  if (approve) {
    if (!kind.startsWith('OFF_')) await unlocked(c, day);
    if (!financial.includes(kind)) employed(person, day);
    if (ordinaryPay.includes(kind)) {
      const pay = await tx.compensation.findFirst({
        where: { restaurantId, employeeId, effective: { lte: period(day.slice(0, 7)).last } },
        orderBy: { effective: 'desc' },
        select: { currency: true },
      });
      ensure(pay?.currency === payload.currency, 'Currency mismatch');
    }
    if (kind === 'CHANGE')
      await schedule(c, {
        employeeId,
        day,
        templateId: payload.templateId,
        weeks: 1,
        publish: true,
        previousId: r.shiftId,
        reason: r.reason,
      });
    if (kind === 'CORRECTION') {
      const old = await tx.workInterval.findFirstOrThrow({ where: { restaurantId, employeeId, id: intervalId } });
      await revise(c, { ...payload, day, employeeId, reason: r.reason }, old);
    }
    if (kind === 'LEAVE') await validateLeave(c, employeeId, payload, id);
    if (['BALANCE', 'LEAVE'].includes(kind)) await checkBalance(c, employeeId, day, payload, kind);
    if (kind === 'CANCEL') {
      const n = await tx.workforceRequest.updateMany({
        where: { restaurantId, employeeId, id: originalId, state: 'APPROVED', kind: 'LEAVE' },
        data: { state: 'CANCELLED' },
      });
      ensure(n.count === 1);
    }
  }
  return tx.workforceRequest.update({
    where: { restaurantId, id },
    data: { state: approve ? 'APPROVED' : 'REJECTED', decision: b.reason, reviewerId: actorId, reviewedAt: now },
    select: selected,
  });
}
export async function monthlyBatch(c, ids, month) {
  const { tx, restaurantId, now } = c,
    employeeId = { in: ids },
    where = { restaurantId, employeeId, day: period(month).filter };
  const group = (rows) => {
    const m = new Map(ids.map((id) => [id, []]));
    for (const row of rows) m.get(row.employeeId).push(row);
    return m;
  };
  const orderBy = [{ startAt: 'asc' }, { id: 'asc' }];
  const shifts = await tx.workShift.findMany({ where: { ...where, state: 'PUBLISHED' }, orderBy });
  const planned = group(shifts);
  const records = group(await tx.workInterval.findMany({ where, orderBy }));
  const requests = group(
    await tx.workforceRequest.findMany({
      where: { ...where, kind: { in: ['LEAVE', 'ABSENCE'] }, state: 'APPROVED' },
      orderBy: { id: 'asc' },
    })
  );
  const templates = await tx.shiftTemplate.findMany({
    where: { restaurantId, id: { in: [...new Set(shifts.map((s) => s.templateId))] } },
  });
  const sheets = group(
    await tx.timesheet.findMany({
      where: { restaurantId, employeeId, month },
      orderBy: { revision: 'desc' },
      distinct: ['employeeId'],
    })
  );
  return new Map(
    ids.map((id) => {
      const snapshot = json(summarize(planned.get(id), records.get(id), requests.get(id), templates, now));
      const last = sheets.get(id)[0] || null;
      return [
        id,
        { snapshot, last, current: !!last && isDeepStrictEqual(last.snapshot, snapshot), records: records.get(id) },
      ];
    })
  );
}
export async function monthly(c, employeeId, month) {
  return (await monthlyBatch(c, [employeeId], month)).get(employeeId);
}
export async function reviewSheet(c, b) {
  const { employeeId, month, payable, overtime, reason } = b;
  if (c.mine) throw blocked();
  await unlocked(c, month);
  const { snapshot, last, records } = await monthly(c, employeeId, month);
  ensure((last?.revision || 0) === b.revision, 'Stale record');
  ensure(month < c.today.slice(0, 7), 'Period still open');
  ensure(
    !(await c.tx.workforceRequest.findFirst({
      where: {
        restaurantId: c.restaurantId,
        employeeId,
        day: period(month).filter,
        state: 'PENDING',
        kind: { notIn: financial },
      },
    })),
    'Pending review'
  );
  ensure(!snapshot.totals.missing && payable + overtime <= snapshot.totals.recorded, 'Review hours');
  for (const r of records) await checkLeave(c, employeeId, r.startAt, r.endAt);
  return c.tx.timesheet.create({
    data: { ...c.base, employeeId, month, payable, overtime, reason, revision: b.revision + 1, snapshot },
    select: selected,
  });
}
