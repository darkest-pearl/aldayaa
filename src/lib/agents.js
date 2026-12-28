import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { currencies } from './money';
import { supplyAction } from './supply';
import { lockTenantWrite } from './tenant-write';
import { blocked } from './module-policy';

const id = z.string().trim().min(1).max(128),
  revision = z.int().nonnegative(),
  level = z.int().min(1).max(4),
  clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  zone = z
    .string()
    .max(64)
    .regex(/^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/)
    .refine((value) => {
      try {
        return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone === value;
      } catch {
        return false;
      }
    });
const offer = z.strictObject({
  item: id,
  supplier: id,
  unit: id,
  priceMinor: z.string().regex(/^[1-9]\d{0,10}$/),
  currency: z.enum(currencies),
  minimum: z.string().regex(/^\d{1,8}(\.\d{1,6})?$/),
  days: z.int().min(0).max(365),
  until: z.iso.date().refine((d) => d >= '2000-01-01'),
});
const policy = z.strictObject({
  level,
  zone,
  daily: clock.nullable(),
  events: z.boolean(),
  instructions: z.string().trim().max(360),
  delay: z.int().min(1).max(240),
  target: z.int().min(0).max(100),
  peak: clock,
  offers: z.array(offer).max(10),
});
const owner = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('POLICY'), id, revision, policy }),
  z.strictObject({ op: z.literal('PAUSE'), id, revision }),
  z.strictObject({ op: z.literal('RUN'), id, revision, key: z.uuid() }),
  z.strictObject({ op: z.literal('CANCEL'), id }),
  z.strictObject({
    op: z.literal('DECIDE'),
    id,
    decision: z.enum(['ACCEPTED', 'MODIFIED', 'REJECTED']),
    note: z.string().trim().max(240),
  }),
  z.strictObject({ op: z.literal('CLOSE'), id }),
]);
const admin = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('GLOBAL'), revision, paused: z.boolean() }),
  z.strictObject({
    op: z.literal('TENANT'),
    restaurantId: id,
    revision,
    paused: z.boolean(),
    quota: z.int().min(0).max(50000),
  }),
  z.strictObject({
    op: z.literal('LICENSE'),
    restaurantId: id,
    revision,
    kind: id,
    licensed: z.boolean(),
    quota: z.int().min(0).max(10000),
    ceiling: level,
  }),
]);
const conflict = () => {
  throw Object.assign(new Error('Access, limit or record changed'), { status: 409 });
};
const audit = (tx, scope, actor, operation, revision, snapshot, principal = null) =>
  tx.agentAudit.create({ data: { scope, actor, operation, revision, snapshot, principal }, select: { id: true } });
export async function configure(tx, actor, body) {
  const b = admin.parse(body),
    scope = b.restaurantId ?? '*';
  if (b.op !== 'GLOBAL') {
    if (scope === '*') throw blocked();
    await tx.restaurant.findUniqueOrThrow({ where: { id: scope }, select: { id: true } });
    await tx.$executeRaw`INSERT INTO "AgentControl" VALUES (${scope},false,250,0) ON CONFLICT DO NOTHING`;
  }
  if (b.op !== 'LICENSE') {
    const change = { paused: b.paused, ...(b.op === 'TENANT' ? { quota: b.quota } : {}) };
    if (
      !(
        await tx.agentControl.updateMany({
          where: { scope, revision: b.revision },
          data: { ...change, revision: { increment: 1 } },
        })
      ).count
    )
      conflict();
    return audit(tx, scope, actor, b.op, b.revision + 1, change);
  }
  await tx.agentDefinition.findUniqueOrThrow({ where: { kind_version: { kind: b.kind, version: 1 } } });
  const data = {
    licensed: b.licensed,
    quota: b.quota,
    ceiling: b.ceiling,
    active: false,
    revision: b.revision + 1,
  };
  const row = b.revision
    ? await tx.agentInstance.update({
        where: { restaurantId_kind: { restaurantId: scope, kind: b.kind }, revision: b.revision },
        data,
      })
    : await tx.agentInstance.create({
        data: { ...data, restaurantId: scope, kind: b.kind, version: 1, policy: {}, nextTick: new Date() },
      });
  return audit(tx, scope, actor, b.op, row.revision, data, row.id);
}

async function permitted(tx, p) {
  return (await tx.$queryRaw`SELECT agent_allowed(${p}) ok`)[0].ok;
}
async function validateTerms(tx, r, a, p) {
  if (p.level > a.ceiling || !a.licensed || (p.offers.length && a.kind !== 'PROCUREMENT')) throw blocked();
  if (!(await tx.$queryRaw`SELECT 1 FROM pg_timezone_names WHERE name=${p.zone}`).length) conflict();
  const seen = new Set();
  for (const o of p.offers) {
    const key = JSON.stringify([o.supplier, o.item]);
    if (seen.has(key)) conflict();
    seen.add(key);
    await tx.inventoryItem.findFirstOrThrow({
      where: { restaurantId: r, id: o.item, unit: o.unit, isActive: true },
      select: { id: true },
    });
    await tx.supplier.findFirstOrThrow({
      where: { restaurantId: r, id: o.supplier, isActive: true },
      select: { id: true },
    });
  }
}
async function visible(tx, t, allowed) {
  if (!allowed.has(t.principal)) return false;
  if (t.output?.source === 'EXECUTIVE') {
    for (const ref of t.output.rows) {
      const [source] =
        await tx.$queryRaw`SELECT principal FROM "AgentTask" q WHERE q.id=${ref.id} AND "restaurantId"=${t.restaurantId} AND agent_current(q)`;
      if (!allowed.has(source?.principal)) return false;
    }
  }
  return true;
}
async function decide(tx, staff, modules, b, allowed) {
  const { restaurantId: r } = staff;
  // Win the decision with a guarded Prisma write. Losing transactions return
  // a conflict. Any stale evidence or failed draft rolls the decision back.
  const result = await tx.agentAction.updateMany({
    where: { id: b.id, restaurantId: r, state: 'OPEN' },
    data: { state: b.decision, note: b.note, decided: new Date(), reviewer: staff.id },
  });
  if (!result.count) conflict();
  const action = await tx.agentAction.findUniqueOrThrow({ where: { id: b.id, restaurantId: r } });
  if (b.decision !== 'REJECTED') {
    const [task] =
      await tx.$queryRaw`SELECT "restaurantId",principal,output FROM "AgentTask" q WHERE id=${action.taskId} AND "restaurantId"=${r} AND agent_current(q) AND finished>now()-interval '24 hours'`;
    if (!task || !(await visible(tx, task, allowed)) || !(await permitted(tx, task.principal))) conflict();
    if (b.decision === 'MODIFIED' && !b.note) conflict();
    if (action.type === 'DRAFT' && b.decision === 'ACCEPTED') {
      const d = action.detail;
      if (!d.preferred) conflict();
      await tx.$queryRaw`SELECT id FROM "InventoryItem" WHERE "restaurantId"=${r} AND id=${d.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Supplier" WHERE "restaurantId"=${r} AND id=${d.preferred} FOR SHARE`;
      await tx.$queryRaw`SELECT "restaurantId" FROM "RestaurantSettings" WHERE "restaurantId"=${r} FOR SHARE`;
      const [fresh] =
        await tx.$queryRaw`SELECT agent_stock(i) report FROM "AgentInstance" i WHERE id=${task.principal} AND "restaurantId"=${r} AND kind='PROCUREMENT'`;
      if (
        !isDeepStrictEqual(
          d,
          fresh?.report.rows.find((x) => x.id === d.id)
        ) ||
        d.review ||
        d.duplicate ||
        !d.supplier ||
        !(d.gap > 0)
      )
        conflict();
      if (
        d.terms.length &&
        !d.terms.some((o) => o.supplier === d.preferred && o.meetsMinimum && o.withinLimit === true)
      )
        conflict();
      await supplyAction(tx, staff, true, modules, 'PROCUREMENT', {
        op: 'DRAFT',
        id: d.id,
        quantity: String(d.gap),
      });
      if (!(await permitted(tx, task.principal))) conflict();
    }
  }
  return { id: b.id };
}

export async function workforce(tx, staff, body, page, filter) {
  const modules = await lockTenantWrite(tx, staff);
  if (staff.role !== 'OWNER') throw blocked();
  const r = staff.restaurantId,
    b = body === null ? null : owner.parse(body);
  if (b?.op === 'CANCEL' || b?.op === 'CLOSE') {
    const result =
      b.op === 'CANCEL'
        ? await tx.agentTask.updateMany({
            where: { restaurantId: r, id: b.id, state: { in: ['QUEUED', 'RUNNING'] } },
            data: { state: 'CANCELLED', finished: new Date(), lease: null, expires: null },
          })
        : await tx.agentAction.updateMany({
            where: { restaurantId: r, id: b.id, state: { in: ['ACCEPTED', 'MODIFIED'] }, closed: null },
            data: { closed: new Date() },
          });
    if (!result.count) conflict();
    return audit(tx, r, staff.id, b.op, 0, { id: b.id });
  }
  const definitions = await tx.agentDefinition.findMany({ where: { version: 1 }, orderBy: { kind: 'asc' } });
  const instances = await tx.agentInstance.findMany({ where: { restaurantId: r } });
  const entitled = (x) => definitions.find((d) => d.kind === x.kind)?.requires.every((k) => modules.has(k));
  if (b && b.op !== 'DECIDE') {
    const a = instances.find((i) => i.id === b.id && i.revision === b.revision);
    if (!a) conflict();
    if (b.op !== 'PAUSE' && !entitled(a)) throw blocked();
    if (b.op === 'RUN') {
      const [row] = await tx.$queryRaw`SELECT agent_enqueue(${a.id},'MANUAL',${b.key}) id`;
      if (
        !row.id ||
        !(await tx.agentInstance.count({ where: { id: a.id, restaurantId: r, revision: b.revision } }))
      )
        conflict();
      return row;
    }
    const active = b.op === 'POLICY';
    if (active) await validateTerms(tx, r, a, b.policy);
    const updated = await tx.agentInstance.update({
      where: { id: b.id, restaurantId: r, revision: b.revision },
      data: { active, policy: b.policy, revision: { increment: 1 }, nextTick: new Date() },
    });
    if (active && !(await permitted(tx, b.id))) conflict();
    return audit(tx, r, staff.id, b.op, updated.revision, b.policy ?? {}, b.id);
  }
  const allowed = new Set();
  for (const x of instances) if (entitled(x) && (await permitted(tx, x.id))) allowed.add(x.id);
  if (b) return decide(tx, staff, modules, b, allowed);
  return board(tx, r, definitions, instances, allowed, entitled, page, filter);
}

async function metrics(tx, ids) {
  if (!ids.length) return [];
  return tx.$queryRaw`WITH jobs AS (
 SELECT id,principal,state,attempts,latency,coalesce((output->>'issues')::int,0) issues FROM "AgentTask"
 WHERE "restaurantId"=ANY(${ids}::text[]) AND "createdAt">=date_trunc('month',now(),'UTC')
 ), reviews AS (
 SELECT principal,count(distinct j.id)::int interventions,count(*) FILTER(WHERE a.state='OPEN')::int pending,
 count(*) FILTER(WHERE a.state='ACCEPTED')::int accepted,count(*) FILTER(WHERE a.state='MODIFIED')::int modified,
 count(*) FILTER(WHERE a.state='REJECTED')::int rejected,round(avg(extract(epoch FROM decided-a."createdAt")))::int turnaround
 FROM jobs j JOIN "AgentAction" a ON a."taskId"=j.id WHERE a.type<>'NOTICE' GROUP BY principal
 )
 SELECT * FROM (SELECT principal,count(*)::int used,count(*) FILTER(WHERE state='DONE')::int done,
 count(*) FILTER(WHERE state='FAILED')::int failed,count(*) FILTER(WHERE state IN ('QUEUED','RUNNING'))::int waiting,
 sum(greatest(0,attempts-1))::int retries,round(avg(latency))::int latency,
 greatest(0,count(*) FILTER(WHERE issues>0)-1)::int recurrences FROM jobs GROUP BY principal) totals LEFT JOIN reviews USING(principal)`;
}
const auditFields = { id: true, operation: true, principal: true, revision: true, createdAt: true };
export async function monitor(tx, page) {
  const tenants = await tx.restaurant.findMany({
    orderBy: { id: 'asc' },
    skip: page * 10,
    take: 10,
    select: { id: true, name: true, status: true, slug: true },
  });
  const ids = tenants.map((t) => t.id);
  return {
    tenants,
    definitions: await tx.agentDefinition.findMany({ orderBy: { kind: 'asc' } }),
    controls: await tx.agentControl.findMany({ where: { scope: { in: ['*', ...ids] } } }),
    instances: await tx.agentInstance.findMany({ where: { restaurantId: { in: ids } }, omit: { policy: true } }),
    metrics: await metrics(tx, ids),
    audit: await tx.agentAudit.findMany({
      where: { scope: { in: ['*', ...ids] } },
      select: { ...auditFields, scope: true, actor: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    failures: await tx.agentTask.findMany({
      where: { restaurantId: { in: ids }, state: { in: ['FAILED', 'STALE'] } },
      select: { principal: true, finished: true, failure: true, attempts: true, state: true },
      orderBy: { finished: 'desc' },
      take: 20,
    }),
  };
}
async function board(tx, r, definitions, instances, allowed, entitled, page, filter) {
  const where = { restaurantId: r };
  const choices = instances.some((x) => x.kind === 'PROCUREMENT' && x.licensed && entitled(x));
  const history = await tx.agentTask.findMany({
    where,
    omit: { lease: true, triggerKey: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: page * 20,
    take: 20,
  });
  const actions = await tx.agentAction.findMany({
    where: filter === 'open' ? { ...where, state: 'OPEN' } : { ...where, taskId: { in: history.map((t) => t.id) } },
    omit: { reviewer: true },
    take: filter === 'open' ? 20 : 120,
    skip: filter === 'open' ? page * 20 : 0,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const evidence = await tx.agentTask.findMany({
    where: { ...where, id: { in: actions.map((x) => x.taskId).filter((id) => !history.some((t) => t.id === id)) } },
    omit: { lease: true, triggerKey: true },
  });
  const jobs = [...history, ...evidence];
  const current = new Set(
    (
      await tx.$queryRaw`SELECT id FROM "AgentTask" j WHERE "restaurantId"=${r} AND id=ANY(${jobs.map((j) => j.id)}::text[]) AND agent_current(j)`
    ).map((x) => x.id)
  );
  for (const j of jobs)
    if (!current.has(j.id) || !(await visible(tx, j, allowed))) {
      j.output = null;
      current.delete(j.id);
    }
  for (const x of actions)
    if (!current.has(x.taskId)) {
      x.detail = null;
      x.note = null;
    }
  const visibleIds = instances.filter((x) => x.licensed && entitled(x)).map((x) => x.id);
  return {
    definitions,
    instances: instances.map((x) => ({
      ...x,
      policy: visibleIds.includes(x.id) ? x.policy : {},
      entitled: entitled(x),
      allowed: allowed.has(x.id),
    })),
    jobs: filter === 'open' ? jobs.filter((j) => actions.some((x) => x.taskId === j.id)) : jobs,
    actions,
    controls: await tx.agentControl.findMany({ where: { scope: { in: ['*', r] } } }),
    metrics: await metrics(tx, [r]),
    audit: await tx.agentAudit.findMany({
      where: { scope: r, operation: 'POLICY', principal: { in: visibleIds } },
      select: { ...auditFields, snapshot: true },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    items: choices
      ? await tx.inventoryItem.findMany({
          where: { ...where, isActive: true },
          select: { name: true, id: true, unit: true },
          orderBy: { id: 'asc' },
          take: 500,
        })
      : [],
    suppliers: choices
      ? await tx.supplier.findMany({
          where: { ...where, isActive: true },
          select: { name: true, id: true },
          orderBy: { id: 'asc' },
          take: 500,
        })
      : [],
  };
}
