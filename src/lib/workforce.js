import { peopleWrite, peopleRead } from './people-records';
import { z } from 'zod';
import { blocked, workforceAccess } from './module-policy';
import { lockTenantWrite } from './tenant-write';
import { databaseTime } from './database-time';
import { localDay, ensure, recentFactor } from './work-time';
import { unlocked, schedule, attend, decide, requestChange, reviewSheet } from './work-records';
import { payroll, finance } from './work-pay';
import { directory, profile } from './work-board';

const id = z.string().trim().min(1).max(100),
  reason = id.min(3),
  date = z.iso.date().regex(/^(19|20|21)/),
  month = z.string().regex(/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  currency = z.string().length(3);
const int = (min, max) =>
  z.union([z.number(), z.string().regex(/^-?\d{1,9}$/)]).pipe(z.coerce.number().int().min(min).max(max));
const when = { day: date, start: clock, end: clock, minutes: int(0, 720) };
const category = z.enum(['ANNUAL', 'SICK', 'UNPAID', 'OTHER']);
const employee = { employeeId: id },
  effective = date,
  revision = int(0, 1000000);
const roles = {
  CREATE: [
    'HR',
    {
      number: id.toUpperCase().regex(/^[A-Z0-9-]{1,32}$/),
      name: id,
      contact: id,
      position: id,
      department: id,
      startDate: date,
      type: id,
      managerId: id.optional(),
    },
  ],
  STATUS: [
    'HR',
    {
      ...employee,
      status: z.enum(['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'ENDED', 'ARCHIVED']),
      endDate: date.optional(),
      reason,
    },
  ],
  LINK: ['OWNER', { ...employee, accountId: id, email: z.email().max(254) }],
  WITHDRAW: ['OWNER', { ...employee, reason }],
  TEMPLATE: ['SCHEDULING', { name: id, start: clock, end: clock, minutes: when.minutes, rest: z.boolean() }],
  UNSCHEDULE: ['SCHEDULING', { ...employee, shiftId: id, reason }],
  ASSIGN: [
    'SCHEDULING',
    {
      ...employee,
      day: date,
      templateId: id,
      weeks: int(1, 26),
      publish: z.boolean(),
      override: reason.optional(),
      previousId: id.optional(),
      reason: reason.optional(),
    },
  ],
  CHANGE: ['SCHEDULING|SELF', { ...employee, shiftId: id, day: date, templateId: id, reason }],
  ABSENCE: ['SCHEDULING', { ...employee, day: date, minutes: int(1, 1440), reason }],
  CLOCK: ['SELF', { ...employee, kind: z.enum(['IN', 'BREAK', 'RESUME', 'OUT']) }],
  MANUAL: ['TIMEKEEPING', { ...employee, ...when, reason }],
  CORRECTION: ['TIMEKEEPING|SELF', { ...employee, intervalId: id, ...when, reason, version: revision }],
  LEAVE_POLICY: ['OWNER', { category, effective, paid: z.boolean(), partial: z.boolean(), minutes: int(1, 1440) }],
  BALANCE: ['HR', { ...employee, category, day: date, minutes: int(-100000, 100000).refine(Boolean), reason }],
  LEAVE: ['HR|SELF', { ...employee, category, day: date, minutes: int(1, 1440), start: clock, reason }],
  CANCEL: ['HR|SELF', { ...employee, originalId: id, reason }],
  DECIDE: ['ANY', { ...employee, id, approve: z.boolean(), reason }],
  SHEET: [
    'TIMEKEEPING',
    { ...employee, month, payable: int(0, 3000000), overtime: int(0, 3000000), revision, reason },
  ],
  POLICY: [
    'OWNER',
    {
      effective,
      rounding: z.enum(['HALF_UP', 'DOWN']),
      proration: z.enum(['CALENDAR', 'FULL_ONLY']),
      overtimeBps: int(0, 100000),
      monthlyHours: int(1, 744),
      unpaid: z.enum(['RETAIN', 'OFFSET']),
      retentionMonths: int(1, 1200),
    },
  ],
  RATE: [
    'PAY_PREPARE',
    { ...employee, effective, basis: z.enum(['MONTHLY', 'HOURLY']), rate: id, allowance: id, currency },
  ],
  ITEM: [
    'PAY_PREPARE',
    {
      ...employee,
      kind: z.enum(['BONUS', 'DEDUCTION', 'CREDIT', 'DEBIT']),
      amount: id,
      currency,
      month,
      lineId: id.optional(),
      reason,
    },
  ],
  RUN: ['ANY', { month, stage: z.enum(['DRAFT', 'CALCULATED', 'REVIEW', 'APPROVED', 'FINALIZED']), revision }],
  OFF: [
    'PAY_PREPARE',
    {
      ...employee,
      lineId: id,
      day: date,
      kind: z.enum(['OFF_CREDIT', 'OFF_DEBIT', 'OFF_COMPENSATION']),
      currency,
      amount: id,
      reason,
    },
  ],
  EXPORT: ['ANY', { employeeId: id.optional(), month }],
  SETTLE_OFF: ['PAY_APPROVE', { ...employee, id, reference: reason }],
  RECORD: ['PAY_APPROVE', { ...employee, lineId: id, reference: reason }],
};
const query = z.strictObject({
  month: month.optional(),
  employeeId: id.optional(),
  q: z.string().trim().max(60).optional(),
  page: int(0, 10000).default(0),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'ON_LEAVE', 'ENDED', 'ARCHIVED']).optional(),
  view: z.enum(['DIRECTORY', 'PROFILE', 'PAYROLL', 'REPORT']).default('DIRECTORY'),
});
export async function workforce(tx, staff, raw, write) {
  const { restaurantId, id: actorId } = staff;
  if (write)
    await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'workforce:' + restaurantId},0))`;
  const modules = await lockTenantWrite(tx, staff);
  const owner = staff.role === 'OWNER';
  const access = workforceAccess(modules, staff.role, staff.permissions);
  const has = (k) => (k === 'OWNER' ? owner : k === 'ANY' || access.includes(k));
  const only = (k) => {
    if (!has(k)) throw blocked();
  };
  const now = await databaseTime(tx);
  await tx.$queryRaw`SELECT id FROM "RestaurantSettings" WHERE "restaurantId"=${restaurantId} FOR SHARE`;
  const { timeZone: zone } = await tx.restaurantSettings.findFirstOrThrow({
    where: { restaurantId },
    select: { timeZone: true },
  });
  const today = localDay(now, zone);
  const base = { restaurantId, actorId };
  const fresh = () => {
    if (!recentFactor(staff.factorAt, now)) throw Object.assign(Error('MFA required'), { status: 403 });
  };
  const audit = (kind, subject, details = {}) =>
    tx.workforceEvent.create({ data: { ...base, kind, subject, details: JSON.parse(JSON.stringify(details)) } });
  const ctx = { tx, restaurantId, actorId, base, modules, now, today, zone, has, only, fresh, audit, owner };
  if (write && raw?.action === 'PEOPLE') {
    const { action, ...args } = raw;
    return peopleWrite(ctx, args);
  }
  if (!write && raw?.view === 'PEOPLE') return peopleRead(ctx, raw);
  if (!write) {
    const q = query.parse(raw);
    q.month ??= today.slice(0, 7);
    return q.view === 'PROFILE' ? profile(ctx, q) : q.view === 'PAYROLL' ? finance(ctx, q) : directory(ctx, q);
  }
  const { action, ...data } = raw;
  if (typeof action !== 'string' || !Object.hasOwn(roles, action)) throw blocked();
  if (
    ['POLICY', 'RATE', 'RUN', 'RECORD', 'ITEM', 'OFF', 'SETTLE_OFF', 'EXPORT'].includes(action) &&
    !modules.has('PAYROLL')
  )
    throw blocked();
  if (['CLOCK', 'CORRECTION', 'MANUAL', 'SHEET'].includes(action) && !modules.has('ATTENDANCE')) throw blocked();
  const [scope, shape] = roles[action];
  const b = z.strictObject(shape).parse(data);
  const { employeeId } = b;
  if (employeeId) {
    ctx.person = await tx.employee.findFirst({ where: { restaurantId, id: employeeId } });
    if (!ctx.person) throw blocked();
    ctx.mine = ctx.person.accountId === actorId;
  }
  if (!scope.split('|').some((k) => has(k) && (k !== 'SELF' || ctx.mine))) throw blocked();
  if (action === 'DECIDE' && !['HR', 'TIMEKEEPING', 'SCHEDULING', 'PAY_APPROVE'].some(has)) throw blocked();
  if (ctx.mine && ['MANUAL', 'STATUS', 'ITEM', 'OFF', 'ABSENCE'].includes(action)) throw blocked();
  const { person } = ctx;
  let result = {};
  switch (action) {
    case 'CREATE': {
      if (b.managerId)
        await tx.employee.findFirstOrThrow({ where: { restaurantId, id: b.managerId, endDate: null } });
      ensure(
        !(await tx.payrollRun.findFirst({
          where: { restaurantId, state: 'FINALIZED', month: { gte: b.startDate.slice(0, 7) } },
        })),
        'Closed period'
      );
      result = await tx.employee.create({ data: { ...base, ...b, status: 'ACTIVE' }, select: { id: true } });
      break;
    }
    case 'STATUS': {
      const { status, endDate } = b;
      ensure(!person.endDate ? status !== 'ARCHIVED' : person.status === 'ENDED' && status === 'ARCHIVED');
      ensure((status === 'ENDED') === !!endDate);
      if (status !== 'ACTIVE')
        ensure(
          !(await tx.workInterval.findFirst({ where: { restaurantId, employeeId, endAt: null } })),
          'Open clock'
        );
      if (endDate) {
        ensure(endDate >= person.startDate && endDate <= today);
        ensure(
          !(await tx.payLine.findFirst({
            where: { restaurantId, employeeId, month: { gte: endDate.slice(0, 7) } },
          })),
          'Closed period'
        );
        for (const model of ['workInterval', 'workShift', 'workforceRequest']) {
          const extra =
            model === 'workShift'
              ? { state: { not: 'REPLACED' } }
              : model === 'workforceRequest'
                ? {
                    state: { in: ['PENDING', 'APPROVED'] },
                    kind: { in: ['LEAVE', 'ABSENCE', 'BONUS', 'DEDUCTION', 'CREDIT', 'DEBIT'] },
                  }
                : {};
          ensure(
            !(await tx[model].findFirst({ where: { restaurantId, employeeId, ...extra, day: { gt: endDate } } })),
            'Future records'
          );
        }
      }
      await tx.employee.update({ where: { id: employeeId, restaurantId }, data: { status, endDate } });
      break;
    }
    case 'LINK': {
      ensure(!person.accountId && !person.endDate);
      await tx.$queryRaw`SELECT id FROM "RestaurantUser" WHERE "restaurantId"=${restaurantId} AND id=${b.accountId} FOR UPDATE`;
      const user = await tx.restaurantUser.findFirst({
        where: {
          id: b.accountId,
          restaurantId,
          email: b.email.toLowerCase(),
          isActive: true,
          role: 'OPERATOR',
          permissions: { has: 'SELF' },
        },
        select: { id: true },
      });
      if (!user) throw blocked();
      await tx.employee.update({ where: { id: employeeId, restaurantId }, data: { accountId: user.id } });
      await tx.restaurantUser.update({
        where: { id: user.id, restaurantId },
        data: { sessionVersion: { increment: 1 } },
      });
      break;
    }
    case 'WITHDRAW': {
      if (!person.accountId || ctx.mine) throw blocked();
      const n = await tx.restaurantUser.updateMany({
        where: { restaurantId, id: person.accountId, role: 'OPERATOR', isActive: true },
        data: { isActive: false, sessionVersion: { increment: 1 } },
      });
      ensure(n.count === 1);
      break;
    }
    case 'TEMPLATE':
      ensure(b.rest ? b.minutes === 0 : b.start !== b.end);
      result = await tx.shiftTemplate.create({ data: { ...base, ...b }, select: { id: true } });
      break;
    case 'UNSCHEDULE': {
      const original = await tx.workShift.findFirstOrThrow({ where: { restaurantId, employeeId, id: b.shiftId } });
      await unlocked(ctx, original.day);
      ensure(original.state !== 'REPLACED');
      await audit('REPLACED', employeeId, { previousId: b.shiftId, reason: b.reason, state: original.state });
      result = await tx.workShift.update({
        where: { restaurantId, id: b.shiftId },
        data: { state: 'REPLACED' },
        select: { id: true },
      });
      break;
    }
    case 'ASSIGN':
      result = await schedule(ctx, b);
      break;
    case 'CLOCK':
    case 'MANUAL':
      result = await attend(ctx, b);
      break;
    case 'LEAVE_POLICY':
      ensure(
        !(await tx.workforceRequest.findFirst({
          where: {
            restaurantId,
            kind: 'LEAVE',
            day: { gte: b.effective },
            payload: { path: ['category'], equals: b.category },
            state: { in: ['PENDING', 'APPROVED'] },
          },
        })),
        'Existing leave'
      );
      result = await tx.leavePolicy.create({ data: { ...base, ...b }, select: { id: true } });
      break;
    case 'DECIDE':
      result = await decide(ctx, b);
      break;
    case 'SHEET':
      result = await reviewSheet(ctx, b);
      break;
    case 'EXPORT': {
      if (!ctx.mine || !ctx.has('SELF')) fresh();
      if (employeeId) {
        const { slip } = await profile(ctx, b);
        if (!slip) throw blocked();
        result = { lines: [slip] };
      } else {
        const { run } = await finance(ctx, b);
        ensure(run?.state === 'FINALIZED');
        result = { lines: run.snapshot.lines };
      }
      break;
    }
    case 'POLICY':
    case 'RATE':
    case 'RUN':
    case 'SETTLE_OFF':
    case 'RECORD':
      result = await payroll(ctx, action, b);
      break;
    default:
      result = await requestChange(ctx, action, b);
  }
  await audit(action, employeeId || result.id || b.month || action, {
    id: result.id,
    reason: b.reason,
    stage: b.stage,
    status: b.status,
    accountId: b.accountId,
    endDate: b.endDate,
    revision: b.revision,
    decision: b.approve,
  });
  return result;
}
