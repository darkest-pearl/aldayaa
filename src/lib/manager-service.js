import { z } from 'zod';
import { prisma } from './prisma';
import { lockTenantWrite } from './tenant-write';
import { ensure, localDay, nextDay } from './work-time';
import { blocked } from './module-policy';
import { databaseTime } from './database-time';
import { objectives, horizons, findings } from './manager-contract';
import { guideDesk } from './manager-guides';
import {
  minimize,
  interpretation,
  reasonFixture,
  reasoningEnvelope,
  validateInterpretation,
} from './manager-reasoning';
import { provider } from './assistant-provider';
import { reserve, complete, lockAllowance } from './assistant-usage';
import { synthetic } from './guest-policy';

const id = z.string().trim().min(1).max(128),
  revision = z.int().nonnegative(),
  intent = z.enum(Object.keys(objectives));
const unique = (xs) => new Set(xs).size === xs.length;
const ids = (n) => z.array(id).max(n).refine(unique);
const limits = z.strictObject({
  requests: z.int().min(0).max(10000000),
  concurrency: z.int().min(0).max(200),
  tokens: z.int().min(0).max(10000000000),
  micros: z.int().min(0).max(100000000000),
});
const gate = z.strictObject({
  op: z.literal('GATE'),
  scope: id,
  revision,
  enabled: z.boolean(),
  reasoning: z.boolean(),
  limits,
});
const setting = z.strictObject({
  op: z.literal('MANDATE'),
  id,
  revision,
  targets: z
    .array(z.strictObject({ id, revision }))
    .min(1)
    .max(26)
    .refine((xs) => unique(xs.map((x) => x.id))),
  intents: z.array(intent).min(1).max(8).refine(unique),
  fanout: z.int().min(1).max(8),
  reasoning: z.boolean(),
  tokens: z.int().min(0).max(24000),
  micros: z.int().min(0).max(1000000),
});
const start = z.strictObject({
  op: z.literal('PLAN'),
  id,
  revision,
  key: z.uuid(),
  intent,
  horizon: z.enum([...new Set(Object.values(horizons))]),
  targets: ids(8).refine((x) => x.length > 0),
  guides: ids(4),
  minutes: z.int().min(1).max(1440),
  budget: z.int().min(1).max(8),
  calls: z.int().min(0).max(1),
});
const stop = z.strictObject({ op: z.literal('STOP'), id });
const audit = (tx, actor, scope, operation, revision, snapshot) =>
  tx.agentAudit.create({ data: { actor, scope, operation, revision, snapshot }, select: { id: true } });
const gm = 'GENERAL_MANAGER';
const authorized = async (tx, p) => (await tx.$queryRaw`SELECT agent_allowed(${p}) ok`)[0].ok;
const valid = async (tx, p) => (await tx.$queryRaw`SELECT manager_current(${p}) ok`)[0].ok;
const fresh = async (tx, p) => (await tx.$queryRaw`SELECT manager_verify(${p}) ok`)[0].ok;
const lockPlan = async (tx, r, p) =>
  tx.$queryRaw`SELECT id FROM "AgentTask" WHERE "restaurantId"=${r} AND id=${p} AND source='OBJECTIVE' FOR UPDATE`;
async function cancel(tx, actor, r, raw) {
  const b = stop.parse(raw);
  await lockPlan(tx, r, b.id);
  ensure(await tx.managerPlan.count({ where: { restaurantId: r, id: b.id } }));
  ensure((await tx.$queryRaw`SELECT manager_stop(${b.id},'CANCELLED') ok`)[0].ok);
  return audit(tx, actor, r, 'STOP_OBJECTIVE', 0, { id: b.id });
}
export async function gateChange(tx, actor, raw) {
  if (raw.op === 'STOP') {
    const { restaurantId, ...body } = raw;
    return cancel(tx, actor, id.parse(restaurantId), body);
  }
  const b = gate.parse(raw);
  if (b.scope !== '*') await tx.restaurant.findUniqueOrThrow({ where: { id: b.scope }, select: { id: true } });
  await lockAllowance(tx);
  const prev = await tx.coordinationGate.findUnique({ where: { scope: b.scope } });
  ensure((prev?.revision || 0) === b.revision);
  const data = { enabled: b.enabled, reasoning: b.reasoning, revision: b.revision + 1, limits: b.limits };
  await tx.coordinationGate.upsert({
    where: { scope: b.scope },
    update: data,
    create: { ...data, scope: b.scope },
  });
  return audit(tx, actor, b.scope, 'COORDINATION_GATE', data.revision, data);
}
export async function health(tx, ids) {
  const now = await databaseTime(tx),
    month = now.toISOString().slice(0, 7);
  const gates = await tx.coordinationGate.findMany({ where: { scope: { in: ['*', ...ids] } } });
  const tasks = await tx.$queryRaw`SELECT "restaurantId",state,count(*)::int n,round(avg(latency))::int latency
  FROM "AgentTask" WHERE "restaurantId"=ANY(${ids}::text[]) AND source='OBJECTIVE' AND ("createdAt">=date_trunc('month',now(),'UTC') OR state='WAITING') GROUP BY 1,2`;
  const waiting = await tx.agentTask.findMany({
    where: { restaurantId: { in: ids }, source: 'OBJECTIVE', state: 'WAITING' },
    select: { restaurantId: true, id: true, createdAt: true },
    take: 80,
  });
  const usage = await tx.$queryRaw`SELECT coalesce("restaurantId",'*') scope,category,state,count(*)::int n,
  sum(input+output)::text tokens,sum(micros)::text cost,sum(coalesce((pricing->>'reservedInput')::int,input)+coalesce((pricing->>'reservedOutput')::int,output))::text reserved,
  sum(CASE WHEN measured THEN input+output ELSE 0 END)::text reported
  FROM "AssistantUsage" WHERE month=${month} AND "restaurantId"=ANY(${ids}::text[]) GROUP BY "restaurantId",category,state
  UNION ALL SELECT '*','ALL','TOTAL',count(*) FILTER(WHERE state<>'LIMITED')::int,sum(input+output)::text,sum(micros)::text,NULL,NULL FROM "AssistantUsage" WHERE month=${month}`;
  const config = provider();
  return {
    tasks,
    waiting,
    gates,
    usage,
    month,
    model: config?.model || null,
    mode: synthetic() && config?.provider === 'fixture' ? 'FIXTURE' : 'DISABLED',
  };
}
async function allowedTarget(tx, r, x, kinds) {
  const target = await tx.agentInstance.findFirst({
    where: { restaurantId: r, id: x.id, revision: x.revision, active: true, licensed: true },
  });
  if (!target || !kinds.includes(target.kind) || !(await authorized(tx, target.id))) throw blocked();
  return target;
}
async function setMandate(tx, staff, input) {
  const b = setting.parse(input),
    r = staff.restaurantId;
  const a = await tx.agentInstance.findFirstOrThrow({
    where: { id: b.id, restaurantId: r, kind: gm, version: 5, revision: b.revision, licensed: true, ceiling: 5 },
  });
  const kinds = b.intents.flatMap((i) => objectives[i]);
  for (const x of b.targets) await allowedTarget(tx, r, x, kinds);
  const { timeZone: zone } = await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r } });
  const { op, id, revision, ...manager } = b;
  const policy = { manager, zone, level: 5, events: false, daily: null, offers: [], instructions: '' };
  await tx.agentInstance.update({
    where: { id: a.id, restaurantId: r, revision },
    data: { policy, revision: { increment: 1 }, active: true, nextTick: new Date() },
  });
  ensure(await authorized(tx, a.id));
  return audit(tx, staff.id, r, 'MANDATE', revision + 1, { id });
}
async function launch(tx, staff, input) {
  const b = start.parse(input),
    r = staff.restaurantId;
  const a = await tx.agentInstance.findFirstOrThrow({
    where: { id: b.id, restaurantId: r, kind: gm, version: 5, revision: b.revision },
  });
  if (!(await authorized(tx, a.id))) throw blocked();
  const m = a.policy.manager;
  ensure(
    m.intents.includes(b.intent) &&
      b.horizon === horizons[b.intent] &&
      b.budget <= m.fanout &&
      b.targets.length <= b.budget &&
      (!b.calls || m.reasoning)
  );
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'agents:' + r},0))`;
  const retry = await tx.agentTask.findFirst({
    where: { principal: a.id, restaurantId: r, triggerKey: 'OBJECTIVE:' + b.key },
  });
  if (retry) {
    const old = await tx.managerPlan.findFirstOrThrow({ where: { id: retry.id, restaurantId: r } });
    const children = await tx.agentTask.findMany({
      where: { restaurantId: r, source: 'HANDOFF', triggerKey: 'HANDOFF:' + retry.id },
    });
    ensure(
      retry.revision === a.revision &&
        old.actor === staff.id &&
        old.intent === b.intent &&
        old.budget === b.budget &&
        old.calls === b.calls &&
        old.deadline.getTime() - retry.createdAt.getTime() === 60000 * b.minutes &&
        JSON.stringify(old.guides) === JSON.stringify(b.guides) &&
        children.length === b.targets.length &&
        children.every((c) => b.targets.includes(c.principal))
    );
    return { id: retry.id };
  }
  const chosen = [];
  for (const target of b.targets) {
    const x = m.targets.find((t) => t.id === target);
    if (!x) throw blocked();
    const specialist=await allowedTarget(tx, r, x, objectives[b.intent]);
    // Connected observations describe one local day and cannot support forecasts.
    if(specialist.policy.connection&&!['TODAY','MANDATES'].includes(b.horizon))throw blocked();
    chosen.push(specialist);
  }
  const gates = await tx.coordinationGate.findMany({ where: { scope: { in: ['*', r] }, enabled: true } });
  ensure(gates.length === 2);
  const [root] = await tx.$queryRaw`SELECT agent_enqueue(${a.id},'OBJECTIVE',${b.key}) id`;
  ensure(root.id);
  const job = await tx.agentTask.findUniqueOrThrow({ where: { id: root.id } });
  const missing = objectives[b.intent].filter((k) => !chosen.some((t) => t.kind === k));
  await tx.managerPlan.create({
    data: {
      id: root.id,
      restaurantId: r,
      actor: staff.id,
      actorVersion: staff.sessionVersion,
      intent: b.intent,
      horizon: b.horizon,
      deadline: new Date(+job.createdAt + b.minutes * 60000),
      budget: b.budget,
      calls: b.calls,
      globalGate: gates.find((g) => g.scope === '*').revision,
      tenantGate: gates.find((g) => g.scope === r).revision,
      guides: b.guides,
      missing,
      decision: 'PENDING',
    },
  });
  for (const [i, t] of chosen.entries()) {
    const [child] = await tx.$queryRaw`SELECT agent_enqueue(${t.id},'HANDOFF',${root.id}) id`;
    ensure(child.id);
    await tx.managerStep.create({
      data: {
        id: child.id,
        root: root.id,
        restaurantId: r,
        kind: t.kind,
        version: t.version,
        capability: 'OBSERVE',
        remaining: b.budget - i - 1,
      },
    });
  }
  ensure(await valid(tx, root.id));
  await audit(tx, staff.id, r, 'OBJECTIVE', a.revision, root);
  return root;
}

async function inspect(tx, r, job) {
  const { id, state, finished, createdAt, revision, latency } = job;
  const meta = { id, state, createdAt, finished, revision, latency };
  if (!(await valid(tx, id))) return { ...meta, stale: true };
  const p = await tx.managerPlan.findFirstOrThrow({ where: { restaurantId: r, id } });
  const steps =
    await tx.$queryRaw`SELECT s.id,s.kind,s.version,s.remaining,s.capability,t.state,t.attempts,t.latency,t.finished,t.revision,
  t.output->'facts' facts,t.output->>'queueMs' wait FROM "ManagerStep" s JOIN "AgentTask" t ON t.id=s.id AND t."restaurantId"=s."restaurantId"
  WHERE s."restaurantId"=${r} AND s.root=${id} ORDER BY s.remaining DESC`;
  const citations = await tx.guideRevision.findMany({
    where: { restaurantId: r, id: { in: p.guides } },
    select: { id: true, version: true, title: true, attribution: true, topic: true },
  });
  const usage = p.usageId
    ? await tx.assistantUsage.findFirst({
        where: { id: p.usageId, restaurantId: r },
        select: { state: true, input: true, output: true, measured: true, model: true },
      })
    : null;
  const a = await tx.agentInstance.findFirstOrThrow({
    where: { id: job.principal, restaurantId: r },
    select: { policy: true },
  });
  const day = localDay(createdAt, a.policy.zone);
  const start = p.horizon === 'TODAY' ? day : nextDay(day);
  const end = p.horizon === 'NEXT_WEEK' ? nextDay(day, 7) : start;
  const window = p.horizon === 'MANDATES' ? null : { start, end, zone: a.policy.zone };
  const signals = state === 'REVIEWED' ? findings(steps, p.missing, window) : [];
  const plan = {
    ...meta,
    window,
    steps,
    signals,
    citations,
    intent: p.intent,
    deadline: p.deadline,
    horizon: p.horizon,
    budget: p.budget,
    calls: p.calls,
    usage,
    missing: p.missing,
    decision: p.decision,
    decidedBy: p.decidedBy,
  };
  if (state === 'REVIEWED') {
    plan.deterministic = interpretation(minimize(plan));
    if (usage?.state === 'SUCCESS') plan.fixture = p.insight;
  }
  return plan;
}
export async function management(tx, staff, raw, params) {
  const modules = await lockTenantWrite(tx, staff);
  if (staff.role !== 'OWNER'||!modules.has('WEBSITE')) throw blocked();
  const r = staff.restaurantId;
  if (raw?.action === 'GUIDE' || (params.get('view') === 'GUIDES' && !raw))
    return guideDesk(
      tx,
      staff,
      modules,
      raw || { q: params.get('q'), page: params.get('page'), live: params.get('live') === '1' },
      !!raw
    );
  if (!raw) {
    const jobs = await tx.agentTask.findMany({
      where: { restaurantId: r, source: 'OBJECTIVE' },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 6,
      skip: 6 * Number(params.get('page') || 0),
    });
    const plans = [];
    for (const j of jobs) plans.push(await inspect(tx, r, j));
    const { timeZone } = await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r } });
    return { plans, today: localDay(await databaseTime(tx), timeZone), timeZone };
  }
  const { action, ...b } = raw;
  if (action !== 'MANAGEMENT') throw blocked();
  if (b.op === 'MANDATE') return setMandate(tx, staff, b);
  if (b.op === 'PLAN') return launch(tx, staff, b);
  if (b.op === 'STOP') return cancel(tx, staff.id, r, b);
  const vote = z.strictObject({ id, op: z.enum(['APPROVED', 'REJECTED']) }).parse(b);
  await lockPlan(tx, r, vote.id);
  ensure(await tx.agentTask.count({ where: { id: vote.id, restaurantId: r, state: 'REVIEWED' } }));
  ensure(vote.op === 'APPROVED' ? await fresh(tx, vote.id) : await valid(tx, vote.id));
  const change = await tx.managerPlan.updateMany({
    where: { id: vote.id, restaurantId: r, decision: 'PENDING' },
    data: { decision: vote.op, decidedBy: staff.id },
  });
  ensure(change.count === 1);
  return audit(tx, staff.id, r, 'PLAN_' + vote.op, 0, { id: vote.id });
}
// Two short transactions with no network or worker credentials. A durable usage link
// fences concurrent attempts, including ambiguous outcomes and cancelled requests.
export async function interpretPlan(staff, raw, signal) {
  const b = z
    .strictObject({
      op: z.literal('INTERPRET'),
      action: z.literal('MANAGEMENT'),
      id,
      language: z.enum(['en', 'ar']),
    })
    .parse(raw);
  const r = staff.restaurantId;
  const retry = { mode: 'DETERMINISTIC' };
  const check = async (tx) => {
    const modules = await lockTenantWrite(tx, staff);
    if (staff.role !== 'OWNER'||!modules.has('WEBSITE')) throw blocked();
    await lockPlan(tx, r, b.id);
    const job = await tx.agentTask.findFirstOrThrow({
      where: { id: b.id, restaurantId: r, source: 'OBJECTIVE', state: 'REVIEWED' },
    });
    const plan = await inspect(tx, r, job);
    if (plan.stale || plan.decision !== 'PENDING') throw blocked();
    const a = await tx.agentInstance.findFirstOrThrow({ where: { id: job.principal, restaurantId: r } });
    const gates = await tx.coordinationGate.findMany({
      where: { scope: { in: ['*', r] }, enabled: true, reasoning: true },
    });
    const m = a.policy.manager;
    if (
      !synthetic() ||
      provider()?.provider !== 'fixture' ||
      !plan.calls ||
      !m.reasoning ||
      gates.length !== 2 ||
      !['WEBSITE', 'MENU', 'ONLINE_ORDERING', 'AI_ORDERING'].every((k) => modules.has(k))
    )
      return null;
    ensure(await fresh(tx, b.id));
    return { plan, m, passId:a.passId, cap: gates.find((g) => g.scope === r).limits };
  };
  let ticket;
  try {
    ticket = await prisma.$transaction(
      async (tx) => {
        const ctx = await check(tx);
        if (!ctx || ctx.plan.usage) return null;
        const { plan, m, cap, passId } = ctx;
        const v = await reserve(tx, r, 'MANAGEMENT', b.language, () => minimize(plan), {
          tokens: Math.min(cap.tokens, m.tokens),
          micros: Math.min(cap.micros, m.micros),
          passId,
          envelope: reasoningEnvelope,
          execute: reasonFixture,
          validate: validateInterpretation,
          cap,
        });
        if (!v) return null;
        const changed = await tx.managerPlan.updateMany({
          where: { restaurantId: r, id: b.id, usageId: null },
          data: { usageId: v.id },
        });
        ensure(changed.count === 1);
        return v;
      },
      { timeout: 12000 }
    );
    if (!ticket) return retry;
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(3000)]);
    return await complete(ticket, bounded, (result) =>
      prisma.$transaction(async (tx) => {
        const ctx = await check(tx);
        const setting = await tx.assistantSetting.findUnique({ where: { restaurantId: r } });
        ensure(
          ctx &&
            setting?.version === ticket.version &&
            JSON.stringify(minimize(ctx.plan)) === JSON.stringify(ticket.prompt)
        );
        bounded.throwIfAborted();
        await tx.managerPlan.update({
          where: { id: b.id, restaurantId: r, usageId: ticket.id },
          data: { insight: result },
        });
        return { mode: 'FIXTURE' };
      })
    );
  } catch (e) {
    if (e.code === 'FORBIDDEN' || e.code === 'P2025') throw e;
    return retry;
  }
}
