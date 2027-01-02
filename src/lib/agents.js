import {evaluation,observe} from './evaluation';
import { serviceLedger,bindService } from './service-market';
import {govern,stewardView} from './steward';
import {center, integrate, integrationControl, integrationMonitor} from './integrations';
import { gateChange, health } from './manager-service';
import { guestMandate, guestHistory } from './guest-policy';
import { peopleMandate, currentAdvisor } from './agent-people';
import { versionFor, mandate, canReadFinance, canResolve, resolveFinance } from './agent-finance';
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
  finance: mandate.optional(),
  people: peopleMandate.optional(),
  guest: guestMandate.optional(),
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
    decision: z.enum(['ACCEPTED', 'MODIFIED', 'REJECTED', 'OBSOLETE']),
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
    ceiling: z.int().min(1).max(5),
  }),
]);
const conflict = () => {
  throw Object.assign(new Error('Access, limit or record changed'), { status: 409 });
};
const audit = (tx, scope, actor, operation, revision, snapshot, principal = null) =>
  tx.agentAudit.create({ data: { scope, actor, operation, revision, snapshot, principal }, select: { id: true } });
export async function configure(tx, actor, body) {
  if(['OBSERVE','VERIFY_OBSERVATION','REJECT_OBSERVATION'].includes(body?.op))return observe(tx,actor,body);
  if(body?.action==='GOVERN')return govern(tx,'*',actor,body);
  if(body?.op==='INTEGRATIONS')return integrationControl(tx,actor,body);
  if (['GATE', 'STOP'].includes(body?.op)) return gateChange(tx, actor, body);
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
  if ((b.kind === 'GENERAL_MANAGER') !== (b.ceiling === 5)) throw blocked();
  await tx.agentDefinition.findUniqueOrThrow({
    where: { kind_version: { kind: b.kind, version: versionFor(b.kind) } },
  });
  const existing=await tx.agentInstance.findUnique({where:{restaurantId_kind:{restaurantId:scope,kind:b.kind}}});
  if(existing?.passId && (b.licensed || (await tx.$queryRaw`SELECT market_live(${existing.passId}) ok`)[0].ok)) throw blocked();
  const data = {
    passId:null,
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
        data: {
          ...data,
          restaurantId: scope,
          kind: b.kind,
          version: versionFor(b.kind),
          policy: {},
          nextTick: new Date(),
        },
      });
  return audit(tx, scope, actor, b.op, row.revision, data, row.id);
}

async function permitted(tx, p) {
  return (await tx.$queryRaw`SELECT agent_allowed(${p}) ok`)[0].ok;
}
async function validateTerms(tx, r, a, p) {
  if (a.version === 4 ? p.guest?.scope !== a.kind : !!p.guest) throw blocked();
  if ((a.version === 3 ? p.people?.scope !== a.kind : !!p.people) || a.version !== versionFor(a.kind))
    throw blocked();
  if (a.version === 2) {
    if (
      p.finance?.scope !== a.kind ||
      (p.finance.deadline && a.kind !== 'TAX_ASSISTANT') ||
      (p.finance.targetMinor && a.kind !== 'CONTROLLER')
    )
      throw blocked();
    await tx.bookPeriod.findFirstOrThrow({
      where: { restaurantId: r, id: p.finance.periodId },
      select: { id: true },
    });
  } else if (p.finance) throw blocked();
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
  if (
    !(await guestHistory(tx, t.restaurantId, t.output)) ||
    !allowed.has(t.principal) ||
    !(await currentAdvisor(tx, t.restaurantId, t.output))
  )
    return false;
  if (t.output?.source === 'EXECUTIVE') {
    for (const ref of [
      ...t.output.rows,
      ...(t.output.finance || []),
      ...(t.output.people || []),
      ...(t.output.guest || []),
    ]) {
      const [source] =
        await tx.$queryRaw`SELECT principal,output FROM "AgentTask" q WHERE q.id=${ref.id} AND "restaurantId"=${t.restaurantId} AND agent_current(q)`;
      if (
        !allowed.has(source?.principal) ||
        !(await guestHistory(tx, t.restaurantId, source.output)) ||
        !(await currentAdvisor(tx, t.restaurantId, source.output))
      )
        return false;
    }
  }
  return true;
}
async function decide(tx, staff, modules, b, allowed) {
  const { restaurantId: r } = staff;
  const proposal = await tx.agentAction.findFirst({ where: { id: b.id, restaurantId: r, state: 'OPEN' } });
  if (!proposal) conflict();
  const source = await tx.agentTask.findFirstOrThrow({ where: { id: proposal.taskId, restaurantId: r } });
  const principal = await tx.agentInstance.findFirstOrThrow({ where: { id: source.principal, restaurantId: r } });
  const finance = principal.version === 2;
  if (finance) {
    if (!allowed.has(principal.id) || !canResolve(staff, modules, principal, proposal.type)) throw blocked();
    await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'book:' + r},0))`;
  } else if (staff.role !== 'OWNER' || !['DRAFT', 'FOLLOW', 'VERIFY', 'BRIEF', 'COVER'].includes(proposal.type))
    throw blocked();
  // Win the decision with a guarded Prisma write. Losing transactions return
  // a conflict. Any stale evidence or failed draft rolls the decision back.
  const result = await tx.agentAction.updateMany({
    where: { id: b.id, restaurantId: r, state: 'OPEN' },
    data: { state: b.decision, note: b.note, decided: new Date(), reviewer: staff.id },
  });
  if (!result.count) conflict();
  const action = await tx.agentAction.findUniqueOrThrow({ where: { id: b.id, restaurantId: r } });
  if (b.decision === 'MODIFIED' && !b.note) conflict();
  if (finance) {
    if (!['REJECTED', 'OBSOLETE'].includes(b.decision) || staff.role !== 'OWNER') {
      const [live] =
        await tx.$queryRaw`SELECT id FROM "AgentTask" q WHERE id=${action.taskId} AND "restaurantId"=${r} AND agent_current(q) AND finished>now()-interval '24 hours'`;
      if (!live) conflict();
    }
    return resolveFinance(tx, staff, modules, b, action, source, principal, conflict);
  }
  if (!['REJECTED', 'OBSOLETE'].includes(b.decision)) {
    const [task] =
      await tx.$queryRaw`SELECT "restaurantId",principal,output FROM "AgentTask" q WHERE id=${action.taskId} AND "restaurantId"=${r} AND agent_current(q) AND finished>now()-interval '24 hours'`;
    if (!task || !(await visible(tx, task, allowed)) || !(await permitted(tx, task.principal))) conflict();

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
  if(['OBSERVE','VERIFY_OBSERVATION','REJECT_OBSERVATION'].includes(body?.op))return observe(tx,actor,body);
  if(body?.action==='INTEGRATION')return integrate(tx,staff,body,modules);
  if(!modules.has('WEBSITE')&&body&&!['BIND','RUN','PAUSE','CANCEL'].includes(body.op))throw blocked();
  if(['OBSERVE','VERIFY_OBSERVATION','REJECT_OBSERVATION'].includes(body?.op))return observe(tx,actor,body);
  if(body?.action==='GOVERN')return govern(tx,staff.restaurantId,staff.id,body);
  if(body?.op==='BIND')return bindService(tx,staff,body,modules);
  const r = staff.restaurantId,
    b = body === null ? null : owner.parse(body);
  if (b?.op === 'CANCEL' || b?.op === 'CLOSE') {
    if (b.op === 'CLOSE') {
      const [row] =
        await tx.$queryRaw`SELECT j.principal,agent_current(j) AS valid FROM "AgentAction" z JOIN "AgentTask" j ON j."restaurantId"=z."restaurantId" AND j.id=z."taskId" WHERE z.id=${b.id} AND z."restaurantId"=${r} AND z.type<>'SPECIAL'`;
      if (!row?.valid || !(await permitted(tx, row.principal))) conflict();
    }
    const result =
      b.op === 'CANCEL'
        ? await tx.agentTask.updateMany({
            where: { restaurantId: r, id: b.id, source: { not: 'HANDOFF' }, state: { in: ['QUEUED', 'RUNNING'] } },
            data: { state: 'CANCELLED', finished: new Date(), lease: null, expires: null },
          })
        : await tx.agentAction.updateMany({
            where: { restaurantId: r, id: b.id, state: { in: ['ACCEPTED', 'MODIFIED'] }, closed: null },
            data: { closed: new Date() },
          });
    if (!result.count) conflict();
    return audit(tx, r, staff.id, b.op, 0, { id: b.id });
  }
  const definitions = await tx.agentDefinition.findMany({
    where: { version: { in: [1, 2, 3, 4, 5, 6] } },
    orderBy: { kind: 'asc' },
  });
  const instances = await tx.agentInstance.findMany({ where: { restaurantId: r } });
  const external=new Set((await tx.$queryRaw`SELECT p.id FROM "AgentInstance" a
    JOIN "ServicePass" p ON p.id=a."passId" AND p."restaurantId"=a."restaurantId"
    JOIN "ServiceOffer" o ON o.id=p."offerId"
    WHERE a."restaurantId"=${r} AND o.data#>>'{connection,mode}'='EXTERNAL'`).map(p=>p.id));
  const entitled = (x) =>
    definitions.find((d) => d.kind === x.kind && d.version === x.version)?.requires.every((k) => modules.has(k));
  if (b && b.op !== 'DECIDE') {
    const a = instances.find((i) => i.id === b.id && i.revision === b.revision);
    if (!a) conflict();
    if (a.version === 5 && b.op !== 'PAUSE') throw blocked();
    if (b.op !== 'PAUSE' && !entitled(a) && !(b.op==='RUN'&&external.has(a.passId))) throw blocked();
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
    if (active) {
      await validateTerms(tx, r, a, b.policy);
      if(a.version===6)b.policy.scope=a.kind;
    }
    const updated = await tx.agentInstance.update({
      where: { id: b.id, restaurantId: r, revision: b.revision },
      data: { active, policy: b.policy, revision: { increment: 1 }, nextTick: new Date() },
    });
    if (active && !(await permitted(tx, b.id))) conflict();
    return audit(tx, r, staff.id, b.op, updated.revision, b.policy ?? {}, b.id);
  }
  const allowed = new Set();
  for (const x of instances) if ((entitled(x)||external.has(x.passId)) && (await permitted(tx, x.id))) allowed.add(x.id);
  if (b) return decide(tx, staff, modules, b, allowed);
  return board(tx, r, definitions, instances, allowed, entitled, page, filter,await serviceLedger(tx,r),modules);
}

async function metrics(tx, ids) {
  if (!ids.length) return [];
  return tx.$queryRaw`WITH jobs AS (
 SELECT id,principal,state,attempts,latency,(output->>'queueMs')::numeric wait_ms,(output->>'suppressed')::int suppressed,coalesce((output->>'issues')::int,0) issues FROM "AgentTask"
 WHERE "restaurantId"=ANY(${ids}::text[]) AND "createdAt">=date_trunc('month',now(),'UTC')
 ), reviews AS (
 SELECT principal,count(distinct j.id)::int interventions,count(*) FILTER(WHERE a.state='OPEN')::int pending,
 count(*) FILTER(WHERE a.state='ACCEPTED')::int accepted,count(*) FILTER(WHERE a.state='MODIFIED')::int modified,
 count(*) FILTER(WHERE a.state='REJECTED')::int rejected,round(avg(extract(epoch FROM decided-a."createdAt")))::int turnaround
 FROM jobs j JOIN "AgentAction" a ON a."taskId"=j.id WHERE a.type<>'NOTICE' GROUP BY principal
 )
 SELECT * FROM (SELECT principal,count(*)::int used,round(avg(wait_ms))::text AS "waitMs",sum(suppressed)::int suppressed,sum(issues)::int findings,count(*) FILTER(WHERE state IN ('DONE','REVIEWED'))::int done,
 count(*) FILTER(WHERE state='FAILED')::int failed,count(*) FILTER(WHERE state IN ('QUEUED','RUNNING','WAITING'))::int waiting,
 sum(greatest(0,attempts-1))::int retries,round(avg(latency))::int latency,
 greatest(0,count(*) FILTER(WHERE issues>0)-1)::int recurrences FROM jobs GROUP BY principal) totals LEFT JOIN reviews USING(principal)`;
}
const auditFields = { id: true, operation: true, principal: true, revision: true, createdAt: true };
export async function monitor(tx, page, actor, includeEvaluation) {
  const tenants = await tx.restaurant.findMany({
    orderBy: { id: 'asc' },
    skip: page * 10,
    take: 10,
    select: { id: true, name: true, status: true, slug: true },
  });
  const ids = tenants.map((t) => t.id);
  return {
    tenants,
    evaluation: includeEvaluation ? await evaluation(tx,actor) : undefined,
    governance:await stewardView(tx,'*'),
    integrations:await integrationMonitor(tx,ids),
    management: await health(tx, ids),
    definitions: await tx.agentDefinition.findMany({ orderBy: { kind: 'asc' } }),
    controls: await tx.agentControl.findMany({ where: { scope: { in: ['*', ...ids] } } }),
    instances: await tx.agentInstance.findMany({ where: { restaurantId: { in: ids } }, omit: { policy: true } }),
    metrics: (await metrics(tx, ids)).map((m) => ({ ...m, findings: undefined, recurrences: undefined })),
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
async function board(tx, r, definitions, instances, allowed, entitled, page, filter,passes,modules) {
  const where = { restaurantId: r };
  const choices = instances.some((x) => x.kind === 'PROCUREMENT' && x.licensed && entitled(x));
  const history = await tx.agentTask.findMany({
    where: { ...where, source: { notIn: ['OBJECTIVE', 'HANDOFF'] } },
    omit: { lease: true, triggerKey: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: page * 20,
    take: 20,
  });
  const actions = await tx.agentAction.findMany({
    where: filter === 'open' ? { ...where, state: 'OPEN' } : { ...where, taskId: { in: history.map((t) => t.id) } },

    take: filter === 'open' ? 20 : 2020,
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
      x.reviewer = null;
      x.readOnly = true;
    }
  const visibleIds = instances.filter((x) => x.licensed && entitled(x)).map((x) => x.id);
  return {
    passes,
    governance:modules.has('WEBSITE')?await stewardView(tx,r):null,
    integrations:await center(tx,r,modules),
    specialistZone:modules.has('WEBSITE')?(await tx.restaurantSettings.findUnique({where:{restaurantId:r},select:{timeZone:true}}))?.timeZone:null,
    reviews:await tx.opsReview.findMany({where:{restaurantId:r,taskId:{in:[...current]}},orderBy:{version:'desc'}}),
    reviewers:instances.some(x=>x.version===6&&allowed.has(x.id))?await tx.restaurantUser.findMany({where:{restaurantId:r,isActive:true,role:{in:['OWNER','MANAGER']}},select:{id:true,name:true,role:true},take:100}):[],
    assignments:await tx.opsAssignment.findMany({where:{restaurantId:r,enabled:true,kind:{in:instances.filter(x=>x.version===6&&allowed.has(x.id)).map(x=>x.kind)}},select:{kind:true,userId:true}}),
    standalone:!modules.has('WEBSITE'),
    periods: instances.some((x) => x.version === 2 && x.licensed && entitled(x))
      ? await tx.bookPeriod.findMany({
          where,
          select: { id: true, fromDay: true, thruDay: true, state: true, adjustment: true },
          orderBy: { thruDay: 'desc' },
          take: 100,
        })
      : [],
    definitions,
    instances: instances.map((x) => ({
      ...x,
      policy: visibleIds.includes(x.id)&&!x.policy?.connection ? x.policy : {},
      entitled: entitled(x),
      allowed: allowed.has(x.id),
    })),
    jobs: filter === 'open' ? jobs.filter((j) => actions.some((x) => x.taskId === j.id)) : jobs,
    actions,
    controls: await tx.agentControl.findMany({ where: { scope: { in: ['*', r] } } }),
    metrics: (await metrics(tx, [r])).map((m) =>
      allowed.has(m.principal) ? m : { ...m, findings: undefined, recurrences: undefined }
    ),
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

// Finance staff see only current, explicitly shared financial evidence.
// No mandate text, key material or operational history crosses this boundary.
export async function financeDesk(tx, staff, raw, write) {
  const modules = await lockTenantWrite(tx, staff),
    r = staff.restaurantId;
  const principals = await tx.agentInstance.findMany({
    where: { restaurantId: r, version: 2, active: true, licensed: true },
  });
  const allowed = new Set();
  for (const a of principals) {
    if (canReadFinance(staff, modules, a) && (await permitted(tx, a.id))) allowed.add(a.id);
  }
  if (write) {
    const { action, ...body } = raw;
    if (action !== 'AGENT_REVIEW' || !['DECIDE', 'CLOSE'].includes(body.op)) throw blocked();
    const input = owner.parse(body);
    const [target] = await tx.$queryRaw`SELECT j.principal,z.type FROM "AgentAction" z
      JOIN "AgentTask" j ON j.id=z."taskId" AND j."restaurantId"=z."restaurantId"
      WHERE z.id=${input.id} AND z."restaurantId"=${r} AND j.state='DONE' AND agent_current(j)`;
    const principal = principals.find((i) => i.id === target?.principal);
    if (!target || !allowed.has(target.principal) || !canResolve(staff, modules, principal, target.type))
      throw blocked();
    if (input.op === 'CLOSE') {
      const updated = await tx.agentAction.updateMany({
        where: { id: input.id, restaurantId: r, state: { in: ['ACCEPTED', 'MODIFIED'] }, closed: null },
        data: { closed: new Date() },
      });
      if (!updated.count) conflict();
      return audit(tx, r, staff.id, 'CLOSE', principal.revision, { id: input.id }, principal.id);
    }
    return decide(tx, staff, modules, input, allowed);
  }
  const { page } = z
    .strictObject({ view: z.literal('AGENTS'), page: z.coerce.number().int().min(0).max(5000).default(0) })
    .parse(raw);
  if (!allowed.size) return { jobs: [], actions: [] };
  const jobs = await tx.$queryRaw`SELECT j.id,j.principal,j.finished,j.output,j.revision FROM "AgentTask" j
 WHERE j."restaurantId"=${r} AND j.principal=ANY(${[...allowed]}::text[]) AND j.state='DONE' AND agent_current(j)
 ORDER BY j.finished DESC,j.id DESC LIMIT 20 OFFSET ${page * 20}`;
  const actions = await tx.agentAction.findMany({
    where: { restaurantId: r, taskId: { in: jobs.map((x) => x.id) }, type: { not: 'NOTICE' } },
    select: {
      id: true,
      taskId: true,
      type: true,
      state: true,
      reviewer: true,
      decided: true,
      closed: true,
      detail: true,
    },
  });
  for (const x of actions) {
    const a = principals.find((y) => y.id === jobs.find((j) => j.id === x.taskId).principal);
    x.readOnly = !canResolve(staff, modules, a, x.type);
  }
  return { jobs, actions };
}
