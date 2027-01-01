import { guestTypes, guestAccess, guestHistory, lockGuest } from './guest-policy';
import { guestConvert } from './guest-service';
import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { blocked, workforceAccess } from './module-policy';
import { lockTenantWrite } from './tenant-write';
import { workforce } from './workforce';
import { ensure } from './work-time';

export const peopleTypes = {
  SCHEDULER: ['SCHEDULING', 'SHIFT_DRAFT'],
  ATTENDANCE_OFFICER: ['TIMEKEEPING', 'TIME_REVIEW'],
  LEAVE_COORDINATOR: ['HR', 'LEAVE_COVER'],
  HR_ADMIN: ['HR', 'HR_CHECK'],
  TRAINING: ['HR', 'TRAIN_ASSIGN'],
  RECRUITMENT: ['HR', 'INTAKE_CHECK'],
  PAYROLL_PREP: ['PAY_PREPARE', 'PAY_CALC'],
};
const minutes = z.int().min(1).max(1440);
export const peopleMandate = z
  .strictObject({
    scope: z.enum(Object.keys(peopleTypes)),
    staff: z.boolean(),
    brief: z.boolean(),
    month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
    week: z.iso.date().regex(/^20/),
    limits: z
      .strictObject({
        daily: minutes,
        weekly: z.int().min(1).max(10080),
        regular: z.int().min(1).max(10080),
        rest: minutes,
        break: z.int().min(0).max(720),
      })
      .optional(),
  })
  .refine(
    (p) =>
      (p.scope !== 'RECRUITMENT' || !p.brief) &&
      (p.scope === 'SCHEDULER' ? p.limits && p.limits.regular <= p.limits.weekly : !p.limits)
  );
const id = z.string().min(1).max(128);
const review = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('DECIDE'),
    id,
    decision: z.enum(['ACCEPTED', 'MODIFIED', 'REJECTED', 'OBSOLETE']),
    note: z.string().trim().max(240),
    correction: z
      .strictObject({
        start: z.string(),
        end: z.string(),
        minutes: z.string().regex(/^\d{1,3}$/),
        reason: z.string().trim().min(3).max(100),
      })
      .optional(),
  }),
  z.strictObject({ op: z.literal('CLOSE'), id }),
]);
export async function currentAdvisor(tx, r, output) {
  if (!output?.advisor) return true;
  const [row] =
    await tx.$queryRaw`SELECT id FROM "AgentTask" j WHERE j."restaurantId"=${r} AND j.id=${output.advisor.id} AND agent_current(j) AND agent_allowed(j.principal)`;
  return !!row;
}
async function convert(tx, staff, decision, d) {
  const employeeId = d.employeeId;
  const write = (body) => workforce(tx, staff, body, true);
  switch (d.action) {
    case 'SHIFT_DRAFT': {
      const draft = await write({
        action: 'ASSIGN',
        employeeId,
        day: d.day,
        templateId: d.templateId,
        weeks: 1,
        publish: false,
      });
      const shift = await tx.workShift.findFirstOrThrow({
        where: { restaurantId: staff.restaurantId, id: draft.id },
      });
      ensure(+shift.startAt === Date.parse(d.starts + 'Z') && +shift.endAt === Date.parse(d.ends + 'Z'));
      return draft;
    }
    case 'TIME_REVIEW':
      ensure(decision.correction);
      return write({
        action: 'CORRECTION',
        employeeId,
        day: d.day,
        intervalId: d.id,
        version: d.version,
        ...decision.correction,
      });
    case 'TRAIN_ASSIGN': {
      const last = d.assignment
        ? await tx.peopleRecord.findFirstOrThrow({
            where: { restaurantId: staff.restaurantId, id: d.assignment, employeeId, kind: 'ENROL' },
          })
        : null;
      return write({
        action: 'PEOPLE',
        kind: 'ENROL',
        employeeId,
        course: d.course,
        due: d.proposal,
        revision: last?.revision || 0,
      });
    }
    case 'PAY_CALC': {
      const month = d.id;
      if (!d.revision) await write({ action: 'RUN', stage: 'DRAFT', month, revision: 0 });
      const run = await write({ action: 'RUN', stage: 'CALCULATED', month, revision: d.revision || 1 });
      const result = await tx.payrollRun.findFirstOrThrow({
        where: { restaurantId: staff.restaurantId, id: run.id, month },
      });
      ensure(result.snapshot.lines.length && !result.snapshot.errors.length);
      return run;
    }
    default:
      return null;
  }
}
// Share the workforce advisory lock with every manual mutation. At read committed
// the projection after a lock wait sees the preceding editor's commit.
export const peopleDesk = (tx, staff, raw, write) => departmentDesk(tx, staff, raw, write, false);
export const guestDesk = (tx, staff, raw, write) => departmentDesk(tx, staff, raw, write, true);
async function departmentDesk(tx, staff, raw, write, guest) {
  const types = guest ? guestTypes : peopleTypes;
  const visible = guest ? guestHistory : currentAdvisor;
  const r = staff.restaurantId;

  if (!guest && write)
    await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'workforce:' + r},0))`;
  const modules = await lockTenantWrite(tx, staff);
  if (guest && write) await lockGuest(tx, r);
  const rights = workforceAccess(modules, staff.role, staff.permissions);
  const principals = await tx.agentInstance.findMany({
    where: { restaurantId: r, version: guest ? 4 : 3, active: true, licensed: true },
  });
  const allowed = [];
  for (const a of principals) {
    if(a.policy?.connection)continue;
    const scope = guest ? guestAccess(modules, staff, a.kind) : rights.includes(peopleTypes[a.kind]?.[0]);
    if (!scope || !(staff.role === 'OWNER' || (guest ? a.policy.guest : a.policy.people)?.staff)) continue;
    if ((await tx.$queryRaw`SELECT agent_allowed(${a.id}) ok`)[0].ok) allowed.push(a.id);
  }
  if (!write) {
    const { page } = z
      .strictObject({ view: z.literal('AGENTS'), page: z.coerce.number().int().min(0).max(5000).default(0) })
      .parse(raw);
    const history = await tx.$queryRaw`SELECT j.id,j.principal,j.output,j.revision,j.finished FROM "AgentTask" j
 WHERE j."restaurantId"=${r} AND j.principal=ANY(${allowed}::text[]) AND j.state='DONE' AND agent_current(j) ORDER BY j.finished DESC,j.id DESC LIMIT 10 OFFSET ${page * 10}`;
    const jobs = [];
    for (const j of history) if (await visible(tx, r, j.output)) jobs.push(j);
    const actions = await tx.agentAction.findMany({
      where: { restaurantId: r, taskId: { in: jobs.map((j) => j.id) }, type: { not: 'NOTICE' } },
      select: { id: true, type: true, state: true, detail: true, taskId: true, closed: true, decided: true },
    });
    return { jobs, actions };
  }
  const { action, ...body } = raw;
  if (action !== (guest ? 'GUEST_REVIEW' : 'PEOPLE_REVIEW')) throw blocked();
  const b = review.parse(body);
  if (guest && b.correction) throw blocked();
  const x = await tx.agentAction.findFirst({ where: { restaurantId: r, id: b.id } });
  if (!x) throw blocked();
  const [job] =
    await tx.$queryRaw`SELECT j.principal,j.output,j.revision,j.finished>clock_timestamp()-interval '24 hours' recent FROM "AgentTask" j
 WHERE j."restaurantId"=${r} AND j.id=${x.taskId} AND j.state='DONE' AND agent_current(j)`;
  const a = principals.find((i) => i.id === job?.principal);
  if (!a || !allowed.includes(a.id) || types[a.kind][1] !== x.type || !(await visible(tx, r, job.output)))
    throw blocked();
  ensure(a.revision === job.revision && job.output.level >= 3 && x.detail.action === x.type);
  let result;
  const where = { restaurantId: r, id: x.id };
  if (b.op === 'CLOSE') {
    ensure(
      (
        await tx.agentAction.updateMany({
          where: { ...where, state: { in: ['ACCEPTED', 'MODIFIED'] }, closed: null },
          data: { closed: new Date() },
        })
      ).count === 1
    );
  } else {
    ensure(x.state === 'OPEN' && (b.decision !== 'MODIFIED' || b.note));
    ensure(
      (
        await tx.agentAction.updateMany({
          where: { ...where, state: 'OPEN' },
          data: { state: b.decision, reviewer: staff.id, note: b.note, decided: new Date() },
        })
      ).count === 1
    );
    if (['ACCEPTED', 'MODIFIED'].includes(b.decision)) {
      if (guest && x.type === 'TABLE_HANDOFF')
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id=${x.detail.id} AND "restaurantId"=${r} FOR UPDATE`;
      const [{ report }] = guest
        ? await tx.$queryRaw`SELECT agent_guest_refresh(${a.id},${x.detail.id}) report`
        : await tx.$queryRaw`SELECT agent_people_refresh(${a.id}) report`;
      ensure(
        job.recent &&
          report &&
          report.from === job.output.from &&
          report.to === job.output.to &&
          report.currency === job.output.currency &&
          report.day === job.output.day &&
          report.month === job.output.month &&
          report.week === job.output.week &&
          report.rows.some((row) => isDeepStrictEqual(x.detail, row))
      );
      if (b.decision === 'ACCEPTED')
        result = guest ? await guestConvert(tx, staff, x, job) : await convert(tx, staff, b, x.detail);
    }
  }
  ensure(
    (
      await tx.$queryRaw`SELECT agent_current(j) AND agent_allowed(j.principal) ok FROM "AgentTask" j WHERE id=${x.taskId} AND "restaurantId"=${r}`
    )[0].ok
  );
  await tx.agentAudit.create({
    data: {
      scope: r,
      actor: staff.id,
      operation: b.decision || b.op,
      revision: a.revision,
      principal: a.id,
      snapshot: { proposal: x.id, resource: result?.id ?? null },
    },
  });
  return { id: x.id, resource: result?.id };
}
