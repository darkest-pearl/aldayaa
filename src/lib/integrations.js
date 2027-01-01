import { z } from 'zod';
import { approved } from './payment-boundary.js';
import { catalog, domains, providers } from './integration-registry.js';
import { retrieve, project } from './connector.js';
import { blocked } from './module-policy.js';

const ensure = (ok) => {
  if (!ok) throw blocked();
};
const id = z.string().min(1).max(120);
const provider = z.enum(Object.keys(providers));
const gate = z.strictObject({
  op: z.literal('INTEGRATIONS'),
  scope: z.enum(['GLOBAL', 'TENANT', 'VERSION']),
  target: id,
  revision: z.int().nonnegative(),
  paused: z.boolean(),
  daily: z.int().min(0).max(200),
  maxRows: z.int().min(1).max(256),
});
const log = (tx, scope, actor, operation, ref) =>
  tx.integrationLog.create({ data: { scope, actor, operation, ref }, select: { id: true } });
const keys = (r) => ['*', 'R:' + r, ...catalog.map((x) => 'V:' + x.provider + ':1')];
const active = ['READY', 'RETRY'];
// Admission to the owner desk alone grants no native operation or report.
export async function externalDesk(tx, r) {
  if (!(await approved(tx))?.port) return false;
  const [row] =
    await tx.$queryRaw`SELECT EXISTS(SELECT FROM "ServicePass" p JOIN "ServiceOffer" o ON o.id=p."offerId"
 WHERE p."restaurantId"=${r} AND o.data#>>'{connection,mode}'='EXTERNAL') allowed`;
  return row.allowed;
}
export async function integrationControl(tx, actor, raw) {
  const b = gate.parse(raw);
  ensure((await approved(tx))?.port);
  const key =
    b.scope === 'TENANT' ? 'R:' + b.target : b.scope === 'GLOBAL' ? '*' : 'V:' + provider.parse(b.target) + ':1';
  if (b.scope === 'TENANT')
    await tx.restaurant.findUniqueOrThrow({ where: { id: b.target }, select: { id: true } });
  const data = { paused: b.paused, daily: b.daily, maxRows: b.maxRows, revision: b.revision + 1 };
  if (b.revision) await tx.integrationGate.update({ where: { id: key, revision: b.revision }, data });
  else await tx.integrationGate.create({ data: { id: key, ...data } });
  return log(tx, key, actor, b.paused ? 'DISABLE' : 'ENABLE', String(data.revision));
}
export async function integrationMonitor(tx, ids) {
  if (!(await approved(tx))?.port) return null;
  const gates = await tx.integrationGate.findMany({
    where: { id: { in: [...keys(''), ...ids.map((r) => 'R:' + r)] } },
  });
  const stats =
    await tx.$queryRaw`SELECT state,count(*)::int jobs,coalesce(sum(cursor),0)::text records FROM "SyncBatch" GROUP BY state`;
  const events = await tx.integrationLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 25,
    select: { id: true, operation: true, createdAt: true, scope: true },
  });
  return { gates, stats, events };
}
const feedId = { id, revision: z.int().positive() };
const command = z.discriminatedUnion('op', [
 z.strictObject({op:z.literal('SCHEDULE'),...feedId,enabled:z.boolean(),minutes:z.int().min(5).max(10080),size:z.int().min(1).max(256),version:z.int().nonnegative()}),
  z.strictObject({
    op: z.literal('INSTALL'),
    provider,
    domain: z.enum(Object.keys(domains)),
    version: z.literal(1),
  }),
  z.strictObject({
    op: z.literal('ACCESS'),
    ...feedId,
    state: z.enum(['AUTHORIZED', 'SUSPENDED', 'REVOKED', 'RETIRED']),
  }),
  z.strictObject({
    op: z.literal('SYNC'),
    ...feedId,
    size: z.int().min(1).max(256),
    delta: z.boolean(),
    scenario: z.enum([
      'NORMAL',
      'CONFLICT',
      'RETRY',
      'OUTAGE',
      'MALFORMED',
      'PARTIAL',
      'FORGED',
      'DUPLICATE',
      'VERSION',
      'STALE',
    ]),
  }),
  z.strictObject({ op: z.literal('PAGE'), ...feedId, job: id, cursor: z.int().nonnegative() }),
  z.strictObject({ op: z.literal('CANCEL_SYNC'), ...feedId, job: id }),
  z.strictObject({ op: z.literal('LINK'), ...feedId, agent: id, agentRevision: z.int().positive(), batch: id }),
]);
const transitions = {
  AUTHORIZED: ['INSTALLED', 'SUSPENDED'],
  SUSPENDED: ['AUTHORIZED'],
  REVOKED: ['INSTALLED', 'AUTHORIZED', 'SUSPENDED'],
  RETIRED: ['REVOKED'],
};
async function limits(tx, f) {
  const [v] = await tx.$queryRaw`SELECT integration_epoch(f) epoch FROM "DataFeed" f WHERE id=${f.id}`;
  ensure(v?.epoch);
  const rows = await tx.integrationGate.findMany({
    where: { id: { in: ['*', 'R:' + f.restaurantId, 'V:' + f.provider + ':1'] } },
  });
  return {
    epoch: v.epoch,
    daily: Math.min(...rows.map((x) => x.daily)),
    max: Math.min(...rows.map((x) => x.maxRows)),
  };
}
async function start(tx, f, b, now, cap) {
  const restaurantId = f.restaurantId;
  const used = await tx.syncBatch.count({
    where: { restaurantId, observed: { gte: new Date(now.toISOString().slice(0, 10)) } },
  });
  ensure(used < cap.daily && b.size <= cap.max);
  const [cfg] =
    await tx.$queryRaw`SELECT p.currency,s."timeZone" zone,(now() AT TIME ZONE s."timeZone")::date::text period
 FROM "RestaurantSettings" s JOIN "RestaurantProfile" p USING("restaurantId") WHERE s."restaurantId"=${restaurantId}`;
  const last = await tx.syncBatch.findFirst({
    where: { feedId: f.id },
    orderBy: { sequence: 'desc' },
    select: { sequence: true, state: true },
  });
  ensure(!active.includes(last?.state));
  const base =
    b.delta && f.current
      ? await tx.syncBatch.findFirst({
          where: {
            id: f.current,
            feedId: f.id,
            restaurantId,
            state: 'COMPLETE',
            epoch: cap.epoch,
            size: b.size,
            ...cfg,
          },
        })
      : null;
  ensure(!b.delta || base);
  return tx.syncBatch.create({
    data: {
      restaurantId,
      feedId: f.id,
      sequence: (last?.sequence || 0) + 1,
      state: 'READY',
      scenario: b.scenario,
      epoch: cap.epoch,
      base: base?.id,
      records: base?.records || [],
      size: b.size,
      ...cfg,
      observed: now,
      due: now,
    },
    select: { id: true },
  });
}
async function advance(tx, f, j, b, now, cap) {
  ensure(j.cursor === b.cursor && j.due <= now && cap.epoch === j.epoch && j.size <= cap.max);
  let data;
  if (j.scenario === 'OUTAGE' || (j.scenario === 'RETRY' && !j.tries)) {
    const tries = j.tries + 1;
    data = { tries, due: new Date(+now + 1000 * 2 ** (tries - 1)), state: tries >= 3 ? 'DEAD' : 'RETRY' };
  } else {
    try {
      const { cursor, records, done } = retrieve(j, f, now);
      data = {
        cursor,
        records,
        state: done ? 'COMPLETE' : 'READY',
        ...(done ? { facts: project(j, f.domain, records) } : {}),
      };
    } catch {
      data = { state: 'DEAD' };
    }
  }
  const row = await tx.syncBatch.update({
    where: { id: j.id, state: j.state, cursor: b.cursor },
    data,
    select: { id: true, state: true, cursor: true },
  });
  if (row.state === 'COMPLETE')
    await tx.dataFeed.update({
      where: { id: f.id, state: 'AUTHORIZED', revision: f.revision },
      data: { current: j.id, lastSuccess: now },
    });
  return row;
}
async function link(tx, staff, f, b, marker) {
  const r = staff.restaurantId;
  const a = await tx.agentInstance.findFirstOrThrow({
    where: { restaurantId: r, id: b.agent, revision: b.agentRevision, licensed: true },
  });
  ensure(a.passId && f.current === b.batch);
  const [x] =
    await tx.$queryRaw`SELECT o.data->'connection' spec FROM "ServicePass" p JOIN "ServiceOffer" o ON p."offerId"=o.id WHERE p.id=${a.passId} AND p."restaurantId"=${r} AND market_live(p.id)`;
  ensure(x?.spec?.domain === f.domain);
  const j = await tx.syncBatch.findFirstOrThrow({
    where: { id: b.batch, restaurantId: r, feedId: f.id, state: 'COMPLETE' },
    select: { zone: true },
  });
  const policy = {
    level: 1,
    zone: j.zone,
    daily: null,
    events: false,
    offers: [],
    instructions: '',
    connection: { feed: f.id, batch: b.batch, mode: x.spec.mode, sandbox: marker },
  };
  await tx.agentInstance.update({
    where: { id: a.id, revision: a.revision },
    data: { active: true, policy, revision: { increment: 1 }, nextTick: new Date() },
  });
  ensure((await tx.$queryRaw`SELECT agent_allowed(${a.id}) ok`)[0].ok);
  return tx.agentAudit.create({
    data: {
      actor: staff.id,
      scope: r,
      operation: 'LINK',
      principal: a.id,
      revision: a.revision + 1,
      snapshot: { batch: b.batch, feed: f.id },
    },
    select: { id: true },
  });
}
export async function integrate(tx, staff, raw, modules) {
  const { action, ...body } = raw;
  const b = command.parse(body),
    r = staff.restaurantId;
  const marker = await approved(tx);
  ensure(marker?.port);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'feed:' + r},0))`;
  if (
    !modules.has('WEBSITE') &&
    !['CANCEL_SYNC'].includes(b.op) && !(b.op==='SCHEDULE'&&!b.enabled) &&
    !(b.op === 'ACCESS' && b.state !== 'AUTHORIZED')
  ) {
    const [row] =
      await tx.$queryRaw`SELECT EXISTS(SELECT FROM "ServicePass" p JOIN "ServiceOffer" o ON o.id=p."offerId"
    WHERE p."restaurantId"=${r} AND o.data#>>'{connection,mode}'='EXTERNAL' AND market_live(p.id)) allowed`;
    ensure(row.allowed);
  }
  const record = (op, ref) => log(tx, r, staff.id, op, ref);
  if (b.op === 'INSTALL') {
    ensure(
      (!providers[b.provider] || providers[b.provider] === b.domain) &&
        (await tx.dataFeed.count({ where: { restaurantId: r, state: { not: 'RETIRED' } } })) < 12
    );
    const feed = await tx.dataFeed.create({
      data: { restaurantId: r, provider: b.provider, domain: b.domain, state: 'INSTALLED' },
      select: { id: true },
    });
    await record(b.op, feed.id);
    return feed;
  }
  const f = await tx.dataFeed.findFirstOrThrow({ where: { id: b.id, restaurantId: r, revision: b.revision } });
  const clock=await tx.feedSchedule.findUnique({where:{feedId:f.id}});
  if(b.op==='SCHEDULE'){
    ensure(f.state==='AUTHORIZED'&&b.version===(clock?.revision||0));
    if(clock?.job)await tx.syncBatch.updateMany({where:{id:clock.job,feedId:f.id,state:{in:active}},data:{state:'CANCELLED'}});
    const cap=b.enabled?await limits(tx,f):null;
    const [row]=await tx.$queryRaw`SELECT feed_fence() fence, EXISTS(SELECT FROM "ServicePass" p JOIN "ServiceOffer" o ON o.id=p."offerId" WHERE p."restaurantId"=${r}
      AND o.data#>>'{connection,domain}'=${f.domain} AND o.data#>'{connection,providers}' ? ${f.provider} AND market_live(p.id)) permitted`;
    if(b.enabled)ensure(row.permitted&&cap.max>=b.size&&cap.daily>0);
    const data={actor:staff.id,session:staff.sessionVersion,epoch:cap?cap.epoch+':'+row.fence:'off',minutes:b.minutes,size:b.size,revision:b.version+1,
      enabled:b.enabled,due:new Date(),ticket:null,expires:null,job:null,attempts:0,status:b.enabled?'READY':'OFF'};
    await tx.feedSchedule.upsert({where:{feedId:f.id},create:{feedId:f.id,restaurantId:r,...data},update:data});
    return record(data.status,f.id);
  }
  if(clock?.job&&b.job===clock.job)throw blocked();
  if (b.op === 'ACCESS') {
    if(clock)await tx.feedSchedule.update({where:{feedId:f.id},data:{enabled:false,revision:{increment:1},ticket:null,expires:null,job:null,status:'OFF'}});
    ensure(transitions[b.state].includes(f.state));
    if (b.state === 'AUTHORIZED')
      ensure(!(await tx.dataFeed.count({ where: { restaurantId: r, domain: f.domain, state: 'AUTHORIZED' } })));
    await tx.syncBatch.updateMany({ where: { feedId: f.id, state: { in: active } }, data: { state: 'CANCELLED' } });
    await tx.dataFeed.update({
      where: { id: f.id, revision: b.revision },
      data: { state: b.state, revision: { increment: 1 }, current: null },
    });
    return record(b.state, f.id);
  }
  if (b.op === 'CANCEL_SYNC') {
    await tx.syncBatch.update({
      where: { id: b.job, feedId: f.id, restaurantId: r, state: { in: active } },
      data: { state: 'CANCELLED' },
    });
    return record('CANCELLED', b.job);
  }
  const cap = await limits(tx, f);
  if (b.op === 'LINK') {
    const audit = await link(tx, staff, f, b, marker.id);
    await record('LINK', b.batch);
    return audit;
  }
  const [{ now }] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
  if (b.op === 'SYNC') {
    const row = await start(tx, f, b, now, cap);
    await record(b.op, row.id);
    return row;
  }
  const j = await tx.syncBatch.findFirstOrThrow({
    where: { id: b.job, feedId: f.id, restaurantId: r, state: { in: active } },
  });
  const result = await advance(tx, f, j, b, now, cap);
  await record(result.state, j.id);
  return result;
}

export async function center(tx, r, modules) {
  if (!(await approved(tx))?.port) return null;
  const feeds = await tx.dataFeed.findMany({
    where: { restaurantId: r, state: { not: 'RETIRED' } },
    orderBy: { createdAt: 'asc' },
    take: 12,
  });
  for (const f of feeds) {
    const [status] = await tx.$queryRaw`SELECT integration_epoch(f) IS NOT NULL enabled,
 coalesce(j.epoch=integration_epoch(f) AND j.observed>clock_timestamp()-interval '1 hour'
 AND j.period=(now() AT TIME ZONE s."timeZone")::date::text AND j.zone=s."timeZone" AND j.currency=p.currency,false) fresh,
 CASE WHEN f.domain='STOCK' AND ${modules.has('INVENTORY')} AND j.epoch=integration_epoch(f)
 THEN stock_match(f."restaurantId",j.records) END matched
 FROM "DataFeed" f JOIN "RestaurantSettings" s USING("restaurantId") JOIN "RestaurantProfile" p USING("restaurantId")
 LEFT JOIN "SyncBatch" j ON j.id=f.current WHERE f.id=${f.id} AND f."restaurantId"=${r}`;
    Object.assign(f, status);
    f.schedule=await tx.feedSchedule.findUnique({where:{feedId:f.id},select:{enabled:true,revision:true,size:true,due:true,minutes:true,status:true,attempts:true,failures:true,job:true}});
    f.jobs = await tx.syncBatch.findMany({
      where: { feedId: f.id, restaurantId: r },
      orderBy: { sequence: 'desc' },
      take: 4,
      select: {
        id: true,
        sequence: true,
        state: true,
        size: true,
        cursor: true,
        tries: true,
        due: true,
        observed: true,
        scenario: true,
        base: true,
      },
    });
  }
  return { feeds };
}
