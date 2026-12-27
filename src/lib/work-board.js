import { blocked } from './module-policy';
import { period } from './work-time';
import { monthlyBatch, monthly, balance, financial, reviewer } from './work-records';

const card = {
  id: true,
  number: true,
  name: true,
  position: true,
  department: true,
  startDate: true,
  endDate: true,
  status: true,
};
const team = (c) => ['HR', 'SCHEDULING', 'TIMEKEEPING', 'PAY_PREPARE', 'PAY_APPROVE'].some(c.has);
const identity = (c) => ({ restaurantId: c.restaurantId, ...(!team(c) && { accountId: c.actorId }) });
export async function directory(c, q) {
  const { tx, zone, today, has, restaurantId } = c,
    { q: term, status, page, month } = q;
  const where = {
    ...identity(c),
    status,
    ...(term && {
      OR: ['name', 'number', 'department'].map((k) => ({ [k]: { contains: term, mode: 'insensitive' } })),
    }),
  };
  const rows = await tx.employee.findMany({
    where,
    orderBy: { number: 'asc' },
    select: card,
    take: 16,
    skip: page * 15,
  });
  const data = {
    today,
    zone,
    month,
    people: rows.slice(0, 15),
    more: rows.length > 15,
    count: await tx.employee.count({ where }),
  };
  if (has('TIMEKEEPING')) {
    const open = await tx.workInterval.findMany({
      where: { restaurantId, employeeId: { in: data.people.map((p) => p.id) }, endAt: null },
      select: { employeeId: true, pausedAt: true, startAt: true, day: true, zone: true },
    });
    for (const p of data.people) p.clock = open.find((r) => r.employeeId === p.id);
  }
  if (q.view === 'REPORT') {
    if (!has('SCHEDULING') && !has('TIMEKEEPING') && !has('HR')) throw blocked();
    const { first, last } = period(month);
    data.headcount = await tx.employee.count({
      where: { restaurantId, startDate: { lte: last }, OR: [{ endDate: null }, { endDate: { gte: first } }] },
    });
    data.totals = {};
    const sheets = await monthlyBatch(
      c,
      data.people.map((x) => x.id),
      month
    );
    for (const p of data.people) {
      const { snapshot, last: sheet, current } = sheets.get(p.id);
      const t = snapshot.totals;
      p.report = {
        ...(has('SCHEDULING') && { scheduled: t.scheduled, absence: t.absence }),
        ...(has('HR') && { leave: t.paid + t.unpaid }),
        ...(has('TIMEKEEPING') && {
          recorded: t.recorded,
          late: t.late,
          early: t.early,
          missing: t.missing,
          approved: current ? sheet.payable + sheet.overtime : 0,
          overtime: current ? sheet.overtime : 0,
        }),
      };
      for (const [k, n] of Object.entries(p.report)) data.totals[k] = (data.totals[k] || 0) + n;
    }
  }
  return data;
}
export async function profile(c, { employeeId, month }) {
  if (!employeeId) throw blocked();
  const { tx, restaurantId, zone, actorId, modules, has, owner, today } = c;
  const p = await tx.employee.findFirst({
    where: { ...identity(c), id: employeeId },
    select: { ...card, accountId: true },
  });
  if (!p) throw blocked();
  const mine = has('SELF') && p.accountId === actorId;
  const { accountId, ...person } = p;
  const base = { restaurantId, employeeId },
    where = { ...base, day: period(month).filter };
  const schedule = mine || has('SCHEDULING'),
    time = has('TIMEKEEPING') || (mine && modules.has('ATTENDANCE')),
    hr = has('HR') || mine,
    finance = has('PAY_PREPARE') || has('PAY_APPROVE');
  const data = { person, linked: accountId === actorId, mine, month, zone, today };
  if (hr)
    Object.assign(
      person,
      await tx.employee.findFirst({
        where: { restaurantId, id: employeeId },
        select: { contact: true, type: true, managerId: true },
      })
    );
  if (owner) {
    data.accountId = accountId;
    if (!accountId)
      data.accounts = await tx.restaurantUser.findMany({
        where: { restaurantId, role: 'OPERATOR', permissions: { has: 'SELF' }, isActive: true },
        select: { id: true, email: true },
        orderBy: { email: 'asc' },
        take: 100,
      });
  }
  if (schedule) {
    data.shifts = await tx.workShift.findMany({
      where: { ...where, ...(!has('SCHEDULING') && { state: 'PUBLISHED' }) },
      orderBy: [{ day: 'asc' }, { createdAt: 'asc' }],
    });
    data.templates = await tx.shiftTemplate.findMany({ where: { restaurantId }, orderBy: { name: 'asc' } });
  }
  if (time) {
    data.time = await monthly(c, employeeId, month);
    data.open = await tx.workInterval.findFirst({ where: { ...base, endAt: null } });
  }
  const kinds = [
    ...(schedule ? ['CHANGE', 'ABSENCE'] : []),
    ...(hr ? ['LEAVE', 'BALANCE', 'CANCEL'] : []),
    ...(finance ? financial : []),
    ...(time ? ['CORRECTION'] : []),
  ];
  data.requests = (
    await tx.workforceRequest.findMany({ where: { ...where, kind: { in: kinds } }, orderBy: { createdAt: 'desc' } })
  ).map((r) => ({
    ...r,
    canReview: r.state === 'PENDING' && r.actorId !== actorId && accountId !== actorId && has(reviewer(r.kind)),
  }));
  if (hr) {
    const rows = await tx.workforceRequest.findMany({
      where: { ...base, state: 'APPROVED', kind: { in: ['BALANCE', 'LEAVE'] } },
      select: { state: true, kind: true, payload: true, day: true },
    });
    data.balances = Object.fromEntries(
      ['ANNUAL', 'SICK', 'OTHER', 'UNPAID'].map((k) => [k, balance(rows, k, period(month).last)])
    );
    data.policies = await tx.leavePolicy.findMany({
      where: { restaurantId, effective: { lte: period(month).last } },
      orderBy: { effective: 'desc' },
      distinct: ['category'],
    });
  }
  if (finance)
    data.rates = await tx.compensation.findMany({
      where: { ...base, effective: { lte: period(month).last } },
      orderBy: { effective: 'desc' },
      take: 12,
    });
  if (finance) {
    const settled = await tx.offSettlement.findMany({
      where: { restaurantId, requestId: { in: data.requests.map((x) => x.id) } },
      select: { requestId: true },
    });
    for (const r of data.requests) r.settled = settled.some((s) => s.requestId === r.id);
  }
  if (finance || (mine && modules.has('PAYROLL'))) {
    const line = await tx.payLine.findFirst({ where: { ...base, month } });
    if (line) {
      const { restaurant, employee, revision, amounts, sheet } = line.snapshot;
      data.slip = {
        id: line.id,
        employee,
        month,
        restaurant,
        revision,
        amounts,
        payable: sheet?.payable,
        overtime: sheet?.overtime,
        recorded: !!(await tx.disbursement.findFirst({
          where: { restaurantId, lineId: line.id },
          select: { id: true },
        })),
      };
    }
  }
  return data;
}
