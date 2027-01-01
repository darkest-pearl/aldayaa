import {contract} from './integration-registry.js';
import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { graph, blocked, invalid, validateSet } from './module-policy.js';
import { displayMinor, minor, currencies } from './money.js';
import { approved } from './payment-boundary.js';
import { targets } from './manager-contract.js';

const text = (n) => z.string().trim().min(1).max(n);
const id = text(128);
const list = (n) =>
  z
    .array(id)
    .max(n)
    .refine((xs) => new Set(xs).size === xs.length);
export const selections = list(30).default([]);
const families = ['SERVICE', 'SAAS', 'OPERATIONS', 'FINANCE', 'WORKFORCE', 'GUEST', 'COORDINATION', 'ENTERPRISE'];
const count = z.int().nonnegative().max(1000000000);
const limits = z.strictObject({
  tasks: count.max(1000000),
  monthly: count.max(10000),
  concurrent: count.max(8),
  children: count,
  objectives: count,
  requests: count,
  input: count,
  output: count,
  micros: count,
});
const spec = z.strictObject({
  action: z.literal('OFFER'),
  mode:z.enum(['NATIVE','EXTERNAL','HYBRID']).default('NATIVE'),
  previous: id.nullable(),
  family: z.enum(families),
  kind: id.nullable(),
  members: list(36),
  en: text(200),
  ar: text(200),
  termsEn: text(600),
  termsAr: text(600),
  limitationsEn: text(400),
  limitationsAr: text(400),
  currency: z.enum(currencies),
  interval: z.enum(['MONTHLY', 'ANNUAL']),
  setup: text(24),
  recurring: text(24),
  modules: list(21),
  ceiling: z.int().min(1).max(5),
  limits,
});
const status = z.strictObject({
  action: z.literal('STATUS'),
  id,
  state: z.enum(['REVIEWED', 'PUBLISHED', 'WITHDRAWN', 'SUSPENDED', 'RETIRED']),
});
const grant = z.strictObject({
  action: z.literal('PASS'),
  restaurantId: id,
  id,
  source: z.enum(['MANUAL', 'TRIAL']),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  reason: text(240),
});
const change = z.strictObject({
  action: z.literal('RESTRICT'),
  restaurantId: id,
  id,
  state: z.enum(['SUSPENDED', 'REVOKED']),
  reason: text(240),
});
const commands = z.discriminatedUnion('action', [spec, status, grant, change]);
const fields = {
  id: true,
  code: true,
  number: true,
  family: true,
  state: true,
  kind: true,
  version: true,
  data: true,
};
const requireValue = (ok) => {
  if (!ok) invalid('Review service versions, eligibility and dependencies');
};
const serviceKey = (k) => 'AGENT-' + k;
const department = ['', 'OPERATIONS', 'FINANCE', 'WORKFORCE', 'GUEST', 'COORDINATION'];
async function catalogLock(tx, exclusive = false) {
  if (exclusive) await tx.$executeRaw`SELECT pg_advisory_xact_lock(9401)`;
  else await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(9401)`;
}
async function published(tx, ids, accepted = false) {
  if (!ids.length) return [];
  const rows = await tx.serviceOffer.findMany({
    where: { id: { in: ids }, state: { in: accepted ? ['PUBLISHED', 'WITHDRAWN'] : ['PUBLISHED'] } },
    select: fields,
  });
  const map = new Map(rows.map((o) => [o.id, o]));
  requireValue(ids.every((k) => map.has(k)));
  return ids.map((k) => map.get(k));
}
async function makeRevision(tx, b, actor) {
  const { action, previous, family, kind, mode, ...data } = b;
  const service = family === 'SERVICE',
    saas = family === 'SAAS';
  requireValue(service === !!kind && (service || saas ? !data.members.length : data.members.length > 0));
  const def = kind ? await tx.agentDefinition.findFirstOrThrow({ where: { kind } }) : null;
  const version = def?.version ?? null;
  const members = await published(tx, data.members);
  requireValue(
    members.every(
      (x) => x.family === 'SERVICE' && x.data.currency === data.currency && x.data.interval === data.interval
    )
  );
  requireValue(new Set(members.map((x) => x.kind)).size === members.length);
  if (!service && !saas && family !== 'ENTERPRISE') {
    if (family === 'COORDINATION') requireValue(members.some((x) => x.version === 5));
    else requireValue(members.every((x) => (x.version===6?'OPERATIONS':department[x.version]) === family));
  }
  if (data.modules.length) {
    requireValue(saas || family === 'ENTERPRISE');
    validateSet(graph(await tx.commercialModule.findMany()), data.modules);
  } else requireValue(!saas);
  if (service) requireValue((version === 5) === (data.ceiling === 5));
  const managers = version === 5 || members.some((m) => m.version === 5);
  if (managers) requireValue(data.limits.objectives > 0);
  else requireValue(!['objectives', 'requests', 'input', 'output', 'micros'].some((k) => data.limits[k]));
  if (!targets.includes(kind) && !members.some((m) => targets.includes(m.kind)))
    requireValue(!data.limits.children);
  if (!data.limits.requests) requireValue(!data.limits.input && !data.limits.output && !data.limits.micros);
  else requireValue(data.limits.input && data.limits.output);
  if (saas) requireValue(!Object.values(data.limits).some(Boolean));
  if (!saas) requireValue(data.limits.tasks && data.limits.concurrent && data.limits.monthly);
  data.requires = def?.requires || [...new Set(members.flatMap((x) => x.data.requires))];
  if (def)
    data.manifest = {
      ...def,
      coordination: targets.includes(kind),
      reasoning: version === 5 ? 'LOCAL_FIXTURE_ONLY' : 'DISABLED',
    };
  if(mode!=='NATIVE'){
    const connection=contract(kind,mode);
    requireValue(service&&connection&&data.ceiling===1);
    data.connection=connection;
    if(mode==='EXTERNAL')data.requires=[];
  }
  for (const k of ['setup', 'recurring']) data[k] = displayMinor(minor(data[k], data.currency), data.currency);
  const prior = previous ? await tx.serviceOffer.findUniqueOrThrow({ where: { id: previous } }) : null;
  if (prior) requireValue(prior.kind === kind && prior.family === family);
  if(prior)requireValue((prior.data.connection?.mode||'NATIVE')===mode);
  const code = prior?.code || (service ? serviceKey(kind)+(mode==='NATIVE'?'':'-'+mode) : 'PACK-' + randomUUID());
  const latest = await tx.serviceOffer.findFirst({ where: { code }, orderBy: { number: 'desc' } });
  requireValue((latest?.id ?? null) === previous);
  return tx.serviceOffer.create({
    data: { family, code, number: (prior?.number || 0) + 1, version, kind, data, state: 'DRAFT', actor },
  });
}
const transitions = {
  REVIEWED: ['DRAFT'],
  PUBLISHED: ['REVIEWED'],
  SUSPENDED: ['PUBLISHED'],
  WITHDRAWN: ['PUBLISHED', 'REVIEWED', 'DRAFT'],
  RETIRED: ['WITHDRAWN', 'SUSPENDED'],
};
async function transition(tx, b) {
  const row = await tx.serviceOffer.findUniqueOrThrow({ where: { id: b.id } });
  requireValue(transitions[b.state].includes(row.state));
  if (b.state === 'PUBLISHED') {
    await published(tx, row.data.members);
    requireValue(!(await tx.serviceOffer.count({ where: { code: row.code, number: { gt: row.number } } })));
    await tx.serviceOffer.updateMany({
      where: {
        code: row.code,
        state: 'PUBLISHED',
        AND: [
          { data: { path: ['currency'], equals: row.data.currency } },
          { data: { path: ['interval'], equals: row.data.interval } },
        ],
      },
      data: { state: 'WITHDRAWN' },
    });
  }
  return tx.serviceOffer.update({ where: { id: row.id, state: row.state }, data: { state: b.state } });
}
export async function marketAdmin(tx, actor, raw) {
  const b = commands.parse(raw);
  if (!b.restaurantId) await catalogLock(tx, true);
  let row;
  if (b.action === 'OFFER') row = await makeRevision(tx, b, actor);
  else if (b.action === 'STATUS') row = await transition(tx, b);
  else {
    const { restaurantId } = b;
    const [tenant] =
      await tx.$queryRaw`SELECT id FROM "Restaurant" WHERE id=${restaurantId} AND type='CLIENT' FOR UPDATE`;
    if (!tenant) throw blocked();
    await catalogLock(tx, true);
    if (b.action === 'PASS') {
      const [o] = await published(tx, [b.id]);
      requireValue(o.kind);
      const start = new Date(b.startsAt),
        end = new Date(b.endsAt);
      requireValue(end > start && +end - +start <= (b.source === 'TRIAL' ? 31 : 366) * 86400000);
      const [result] =
        await tx.$queryRaw`SELECT market_manual(${restaurantId},${o.id},${b.source},${start},${end},${actor},${b.reason}) id`;
      requireValue(result.id);
      row = result;
    } else {
      const prev = await tx.servicePass.findFirstOrThrow({ where: { restaurantId, id: b.id } });
      requireValue(prev.state === 'ACTIVE' || (prev.state === 'SUSPENDED' && b.state === 'REVOKED'));
      row = await tx.servicePass.update({
        where: { id: b.id, restaurantId, state: prev.state },
        data: { state: b.state },
      });
    }
  }
  await tx.commercialAudit.create({
    data: {
      actorId: actor,
      restaurantId: b.restaurantId,
      subject: row.id,
      action: 'MARKET_' + b.action,
      detail: { state: b.state || row.state || 'ACTIVE', reason: b.reason || null },
    },
  });
  return { id: row.id };
}

// Exact IDs are the only client input. Rebuild disclosures and charge lines from immutable revisions.
export async function offerLines(tx, ids, currency, interval, lines, renewal = false, accepted = false) {
  if (!ids?.length) return [];
  if (!(await approved(tx))?.port) throw blocked();
  await catalogLock(tx);
  const selected = await published(tx, selections.parse(ids), accepted);
  const seen = new Set(),
    included = new Set(),
    result = [];
  const modules = lines.map((l) => l.key);
  for (const offer of selected) {
    const d = offer.data;
    requireValue(d.currency === currency && d.interval === interval);
    const services = offer.kind ? [offer] : await published(tx, d.members, accepted);
    for (const s of services) {
      requireValue(s.kind && !seen.has(s.kind) && s.data.requires.every((k) => modules.includes(k)));
      seen.add(s.kind);
    }
    for (const k of d.modules) {
      const l = lines.find((x) => x.key === k);
      requireValue(l && !included.has(k) && !minor(l.setup || '0', currency) && !minor(l.recurring, currency));
      included.add(k);
    }
    result.push({ offer, services, setup: renewal ? displayMinor(0n, currency) : d.setup, recurring: d.recurring });
  }
  return result;
}
export async function checkOffers(tx, p, renewal = false, accepted = false) {
  if (!p.market?.length) return;
  const lines = await offerLines(
    tx,
    p.market.map((x) => x.offer.id),
    p.currency,
    p.interval,
    p.items,
    renewal,
    accepted
  );
  // published() has already checked current eligibility for each member.
  // Withdrawal after acceptance changes the listing, never the agreed terms.
  const terms = ({ state, ...fixed }) => fixed;
  const snapshot = ({ offer, services, ...charges }) => ({
    ...charges,
    offer: terms(offer),
    services: services.map(terms),
  });
  requireValue(isDeepStrictEqual(p.market.map(snapshot), lines.map(snapshot)));
}
export async function issuePasses(tx, c, subscriptionId, revisionId, periodId, restaurantId, startsAt, endsAt) {
  const { pricing } = await tx.subscriptionRevision.findFirstOrThrow({ where: { id: revisionId, subscriptionId } });
  if (!pricing.market?.length) return;
  if (!c.port) throw blocked();
  await checkOffers(
    tx,
    pricing,
    revisionId !==
      (await tx.checkoutIntent.findUniqueOrThrow({ where: { id: subscriptionId }, select: { revisionId: true } }))
        .revisionId,
    true
  );
  for (const { offer, services } of pricing.market) {
    const pool = randomUUID();
    for (const s of services) {
      const where = { restaurantId, kind: s.kind, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } };
      // Conversion ends only overlapping trial grants of the purchased service.
      await tx.servicePass.updateMany({
        where: { ...where, source: 'TRIAL', state: 'ACTIVE' },
        data: { state: 'REVOKED' },
      });
      requireValue(!(await tx.servicePass.count({ where: { ...where, state: { in: ['ACTIVE', 'SUSPENDED'] } } })));
      await tx.servicePass.create({
        data: {
          restaurantId,
          kind: s.kind,
          version: s.version,
          offerId: s.id,
          bundleId: offer.id,
          pool,
          source: 'SANDBOX',
          subscriptionId,
          revisionId,
          periodId,
          startsAt,
          endsAt,
          marker: c.id,
          actor: 'billing-worker',
          evidence: periodId,
        },
      });
    }
  }
}

// Only sanitized subscription metadata leaves this query. No task payloads or actor identities.
export async function serviceLedger(tx, r, subscription = null) {
  const rows = await tx.$queryRaw`WITH recent AS MATERIALIZED (
   SELECT * FROM "ServicePass" WHERE "restaurantId"=${r} AND (${subscription}::text IS NULL OR "subscriptionId"=${subscription})
   ORDER BY ("startsAt"<=now() AND "endsAt">now()) DESC,"startsAt" DESC,id LIMIT 120
  ) SELECT p.id,p.kind,p.version,p.source,p.state,p."startsAt",p."endsAt",
  o.number,o.data->'connection' connection,o.data->'limits' limits,b.code,b.number AS edition,b.family,b.data->'limits' AS shared,
  market_live(p.id) AS live,coalesce(i.active AND i.licensed,false) AS activated,i.id IS NOT NULL AS bound,
  j.tasks,j.failed,j.cancelled,j.children,j.objectives,j.latency,j.pending,j.monthly,j."queueMs",
  q.requests,q.input,q.output,q.cost,q.uncertain,q.reported,q.reserved,t."poolUsed",t."poolPending",t."poolMonthly",t."poolChildren",t."poolObjectives"
 FROM recent p JOIN "ServiceOffer" o ON o.id=p."offerId" JOIN "ServiceOffer" b ON b.id=p."bundleId"
 LEFT JOIN "AgentInstance" i ON i."restaurantId"=p."restaurantId" AND i."passId"=p.id
 CROSS JOIN LATERAL (SELECT count(*)::int tasks,count(*) FILTER(WHERE state='FAILED')::int failed,
   count(*) FILTER(WHERE state='CANCELLED')::int cancelled,count(*) FILTER(WHERE source='HANDOFF')::int children,
   count(*) FILTER(WHERE source='OBJECTIVE')::int objectives,round(avg(latency))::int latency,
   round(avg((output->>'queueMs')::numeric))::int "queueMs",
   count(*) FILTER(WHERE state IN ('WAITING','QUEUED','RUNNING'))::int pending,
   count(*) FILTER(WHERE "createdAt">=date_trunc('month',now(),'UTC'))::int monthly FROM "AgentTask" WHERE "passId"=p.id) j
 CROSS JOIN LATERAL (SELECT count(*)::int requests,coalesce(sum(input),0)::text input,coalesce(sum(output),0)::text output,
   coalesce(sum(micros),0)::text cost,count(*) FILTER(WHERE state IN ('UNKNOWN','CANCELLED'))::int uncertain,
   count(*) FILTER(WHERE state='RESERVED')::int reserved,count(*) FILTER(WHERE measured)::int reported
   FROM "AssistantUsage" WHERE "passId"=p.id AND state<>'LIMITED') q
 CROSS JOIN LATERAL (SELECT count(*)::int "poolUsed",
   count(*) FILTER(WHERE a.state IN ('WAITING','QUEUED','RUNNING'))::int "poolPending",
   count(*) FILTER(WHERE a."createdAt">=date_trunc('month',now(),'UTC'))::int "poolMonthly",
   count(*) FILTER(WHERE a.source='HANDOFF')::int "poolChildren",count(*) FILTER(WHERE a.source='OBJECTIVE')::int "poolObjectives"
   FROM "AgentTask" a JOIN "ServicePass" g ON g.id=a."passId" WHERE g.pool=p.pool) t
 ORDER BY (p."startsAt"<=now() AND p."endsAt">now()) DESC,p."startsAt" DESC,p.id LIMIT 120`;
  return rows.map((p) => ({
    ...p,
    activated: p.live && p.activated,
    remaining: Math.max(
      0,
      Math.min(
        p.limits.tasks - p.tasks,
        p.shared.tasks - p.poolUsed,
        p.limits.monthly - p.monthly,
        p.shared.monthly - p.poolMonthly,
        ...(p.version === 5 ? [p.limits.objectives - p.objectives, p.shared.objectives - p.poolObjectives] : [])
      )
    ),
  }));
}
export async function publicOffers(db) {
  const offers = await db.serviceOffer.findMany({
    where: { state: 'PUBLISHED' },
    orderBy: [{ code: 'asc' }, { number: 'desc' }],
    select: fields,
    take: 300,
  });
  const live = new Set(offers.map((o) => o.id));
  return offers.filter((o) => o.data.members.every((id) => live.has(id)));
}
export async function marketplace(db) {
  return {
    definitions: await db.agentDefinition.findMany({ orderBy: { kind: 'asc' } }),
    offers: await publicOffers(db),
  };
}
export async function marketAdminView(db, control, r, params) {
  const page = Math.min(5000, Math.max(0, parseInt(params.get('page'), 10) || 0));
  const [stats] = await db.$queryRaw`SELECT
 (SELECT count(*)::int FROM "AgentInstance" WHERE licensed AND "passId" IS NULL) evaluations,
 (SELECT count(*)::int FROM "ServicePass" WHERE state='ACTIVE' AND "startsAt"<=now() AND "endsAt">now()) dated,
 (SELECT count(DISTINCT "subscriptionId")::int FROM "ServicePass" WHERE source='SANDBOX' AND market_live(id)) synthetic,
 (SELECT count(*)::int FROM "AgentTask" WHERE "passId" IS NOT NULL AND state='STALE') stale,
 (SELECT count(*)::int FROM "BillingException" WHERE "reviewedAt" IS NULL) exceptions`;
  return {
    ...(await marketplace(db)),
    stats,
    control,
    revisions: await db.serviceOffer.findMany({
      select: fields,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 30,
      skip: page * 30,
    }),
    passes: r && control ? await serviceLedger(db, r) : [],
  };
}

export async function bindService(tx, staff, raw, modules) {
  const b = z.strictObject({ op: z.literal('BIND'), id, revision: z.int().nonnegative() }).parse(raw);
  const restaurantId = staff.restaurantId;
  const pass = await tx.servicePass.findFirstOrThrow({ where: { restaurantId, id: b.id } });
  const { kind, version, offerId } = pass;
  const { data } = await tx.serviceOffer.findUniqueOrThrow({ where: { id: offerId } });
  const old = await tx.agentInstance.findUnique({ where: { restaurantId_kind: { restaurantId, kind } } });
  if (
    (old?.revision || 0) !== b.revision ||
    old?.passId === pass.id ||
    !data.requires.every((k) => modules.has(k)) ||
    (old?.licensed && (!old.passId || (await tx.$queryRaw`SELECT market_live(${old.passId}) ok`)[0].ok)) ||
    !(await tx.$queryRaw`SELECT market_live(${b.id}) ok`)[0].ok
  )
    throw blocked();
  const fields = {
    passId: b.id,
    active: false,
    licensed: true,
    ceiling: data.ceiling,
    quota: data.limits.monthly,
    policy: {},
    revision: b.revision + 1,
    nextTick: new Date(),
  };
  const row = old
    ? await tx.agentInstance.update({ where: { id: old.id, restaurantId, revision: b.revision }, data: fields })
    : await tx.agentInstance.create({ data: { ...fields, restaurantId, kind, version } });
  return tx.agentAudit.create({
    data: {
      scope: restaurantId,
      actor: staff.id,
      principal: row.id,
      operation: 'BIND',
      revision: row.revision,
      snapshot: { passId: b.id },
    },
    select: { id: true },
  });
}
export async function withinPass(tx, passId, input, output, cost) {
  const [row] =
    await tx.$queryRaw`SELECT market_live(p.id) AS live,o.data->'limits' AS service,b.data->'limits' AS bundle,
  u.requests,u.i,u.o,u.cost
 FROM "ServicePass" p JOIN "ServiceOffer" o ON o.id=p."offerId" JOIN "ServiceOffer" b ON b.id=p."bundleId"
 CROSS JOIN LATERAL (SELECT count(*)::int requests,coalesce(sum(input),0)::text i,coalesce(sum(output),0)::text o,coalesce(sum(micros),0)::text cost
  FROM "AssistantUsage" WHERE "passId"=p.id AND state<>'LIMITED') u WHERE p.id=${passId} AND p.kind='GENERAL_MANAGER'`;
  // The GM is the sole reasoning-capable service, unique in any package.
  return (
    row?.live &&
    [row.service, row.bundle].every(
      (cap) =>
        row.requests < cap.requests &&
        Number(row.i) + input <= cap.input &&
        Number(row.o) + output <= cap.output &&
        BigInt(row.cost) + cost <= BigInt(cap.micros)
    )
  );
}
