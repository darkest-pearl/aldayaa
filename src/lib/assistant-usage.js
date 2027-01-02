import { withinPass } from './service-market.js';
import { z } from 'zod';
import { withinReservation, estimate, provider, envelope, execute, validatePlan } from './assistant-provider.js';
import { prisma } from './prisma';
import { blocked } from './module-policy';
import { ensure } from './work-time';
import { databaseTime } from './database-time';
import { effectiveModules } from './effective';
const count = (n) => z.number().int().min(0).max(n);
export const limitsSchema = z.strictObject({
  enabled: z.boolean(),
  requests: count(100000),
  tokens: count(1000000000),
  micros: count(10000000000),
  concurrency: count(20),
  maxOutput: count(1024).min(128),
});
export const policySchema = z.strictObject({
  enabled: z.boolean(),
  languages: z
    .array(z.enum(['en', 'ar']))
    .min(1)
    .max(2),
  about: z.string().trim().max(300),
  contact: z.string().trim().max(100),
  priority: z.enum(['FEATURED', 'PRICE']),
  notes: z.boolean(),
  retention: z.enum(['NONE', 'SESSION']),
});
export const defaults = {
  policy: {
    enabled: false,
    languages: ['en', 'ar'],
    about: '',
    contact: '',
    priority: 'FEATURED',
    notes: false,
    retention: 'NONE',
  },
  limits: { enabled: false, requests: 100, tokens: 500000, micros: 0, concurrency: 2, maxOutput: 384 },
  version: 0,
};
async function lock(tx, id) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${'assistant:' + id},0))`;
  return (await tx.assistantSetting.findUnique({ where: { restaurantId: id } })) || defaults;
}
export async function configure(tx, restaurantId, actorId, scope, body) {
  const platform = scope === 'limits';
  const parsed = z
    .strictObject({ version: count(2147483646), [scope]: platform ? limitsSchema : policySchema })
    .parse(body);
  const current = await lock(tx, restaurantId);
  ensure(parsed.version === current.version, 'Refresh settings');
  const { policy, limits } = current;
  const data = { policy, limits, [scope]: parsed[scope], version: current.version + 1 };
  await tx.assistantSetting.upsert({ where: { restaurantId }, create: { restaurantId, ...data }, update: data });
  await tx.assistantAudit.create({
    data: { restaurantId, actorId, action: platform ? 'ALLOWANCE' : 'POLICY', version: data.version },
  });
  return { version: data.version };
}
export async function monitor(tx, page) {
  const now = await databaseTime(tx),
    month = now.toISOString().slice(0, 7);
  const tenants = await tx.restaurant.findMany({
    orderBy: { id: 'asc' },
    skip: page * 15,
    take: 16,
    select: { name: true, id: true, status: true },
  });
  const entries = [];
  for (const row of tenants.slice(0, 15)) {
    const restaurantId = row.id;
    const { version, limits, policy } =
      (await tx.assistantSetting.findUnique({ where: { restaurantId } })) || defaults;
    const stats =
      await tx.$queryRaw`SELECT state,provider,model,category,pricing->>'revision' AS revision,measured,count(*)::int AS requests,sum(input)::text AS input,sum(output)::text AS output,sum(micros)::text AS micros FROM "AssistantUsage" WHERE "restaurantId"=${restaurantId} AND month=${month} GROUP BY 1,2,3,4,5,6 ORDER BY 1,2,3,4 LIMIT 100`;
    const audit = await tx.assistantAudit.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    entries.push({
      ...row,
      version,
      limits,
      optedIn: policy.enabled,
      stats,
      audit,
      entitled: (await effectiveModules(tx, restaurantId)).has('AI_ORDERING'),
    });
  }
  return { entries, more: tenants.length > 15, month, provider: provider() };
}
const failure = (status, message) => Object.assign(Error(message), { status });
export async function lockAllowance(tx) {
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended('assistant:shared:global',0))`;
}
export async function reserve(tx, restaurantId, category, language, prepare, reasoning) {
  await lockAllowance(tx);
  const current = await lock(tx, restaurantId);
  const { limits, policy } = current,
    config = provider();
  if (!config || !policy.enabled || !limits.enabled || !policy.languages.includes(language))
    throw failure(503, 'Assistant unavailable');
  const now = await databaseTime(tx),
    month = now.toISOString().slice(0, 7);
  await tx.assistantUsage.updateMany({
    where: { restaurantId, state: 'RESERVED', expiresAt: { lte: now } },
    data: { state: 'UNKNOWN' },
  });
  const [used] =
    await tx.$queryRaw`SELECT count(*) FILTER(WHERE month=${month} AND state<>'LIMITED')::int AS requests,
 coalesce(sum(input+output) FILTER(WHERE month=${month}),0)::text AS tokens,coalesce(sum(micros) FILTER(WHERE month=${month}),0)::text AS cost,
 count(*) FILTER(WHERE state='RESERVED')::int AS concurrent,
 count(*) FILTER(WHERE "createdAt">${new Date(+now - 60000)})::int AS recent
 FROM "AssistantUsage" WHERE "restaurantId"=${restaurantId} AND (month=${month} OR state='RESERVED' OR "createdAt">${new Date(+now - 60000)})`;
  const base = { restaurantId, category, ...config, month, createdAt: now, expiresAt: new Date(+now + 30000) };
  const limited = async () => {
    if (used.recent < 100)
      await tx.assistantUsage.create({ data: { ...base, state: 'LIMITED', input: 0, output: 0, micros: 0n } });
    return null;
  };
  if (used.requests >= limits.requests || used.concurrent >= limits.concurrency || used.recent >= 60)
    return limited();
  if (reasoning && (used.requests >= reasoning.cap.requests || used.concurrent >= reasoning.cap.concurrency))
    return limited();
  const gate = await tx.coordinationGate.findUnique({ where: { scope: '*' } });
  const ceiling = gate?.limits;
  if (ceiling) {
    const [total] =
      await tx.$queryRaw`SELECT count(*) FILTER(WHERE month=${month} AND state<>'LIMITED')::int requests,
    coalesce(sum(input+output) FILTER(WHERE month=${month}),0)::text tokens,coalesce(sum(micros) FILTER(WHERE month=${month}),0)::text cost,
    count(*) FILTER(WHERE state='RESERVED' AND "expiresAt">${now})::int concurrent FROM "AssistantUsage"
    WHERE month=${month} OR (state='RESERVED' AND "expiresAt">${now})`;
    if (total.requests >= ceiling.requests || total.concurrent >= ceiling.concurrency) return limited();
    ceiling.remainingTokens = ceiling.tokens - Number(total.tokens);
    ceiling.remainingMicros = BigInt(ceiling.micros) - BigInt(total.cost);
  }
  const prompt = await prepare(policy);
  const output = limits.maxOutput,
    body = JSON.stringify((reasoning?.envelope || envelope)(config, prompt, output));
  const input = Buffer.byteLength(body) + 1024;
  if (input > 24000) throw failure(400, 'Narrow search');
  const micros = estimate(input, output, config.pricing);
  if (Number(used.tokens) + input + output > limits.tokens || BigInt(used.cost) + micros > BigInt(limits.micros))
    return limited();
  if (ceiling && (input + output > ceiling.remainingTokens || micros > ceiling.remainingMicros)) return limited();
  if (
    reasoning &&
    (Number(used.tokens) + input + output > reasoning.cap.tokens ||
      BigInt(used.cost) + micros > BigInt(reasoning.cap.micros) ||
      input + output > reasoning.tokens ||
      micros > BigInt(reasoning.micros) ||
      !gate?.reasoning ||
      config.provider !== 'fixture')
  )
    return limited();
  if(reasoning?.passId){
    if(!await withinPass(tx,reasoning.passId,input,output,micros))return limited();
    base.passId=reasoning.passId;
  }
  base.pricing = {
    ...config.pricing,
    reservedInput: input,
    reservedOutput: output,
    reservedMicros: String(micros),
  };
  const usage = await tx.assistantUsage.create({ data: { ...base, state: 'RESERVED', input, output, micros } });
  return { id: usage.id, version: current.version, policy, prompt, body, config, output, reasoning };
}
export async function complete(ticket, signal, recheck) {
  if (!ticket) throw failure(429, 'Assistant allowance reached');
  const { id, prompt, config, body, output } = ticket;
  let state = 'UNKNOWN',
    meters = {};
  try {
    const response = ticket.reasoning
      ? await ticket.reasoning.execute(ticket, signal)
      : await execute(config, prompt, body, signal);
    meters = {
      input: response.input,
      output: response.output,
      measured: config.provider !== 'fixture',
      micros: estimate(response.input, response.output, config.pricing),
    };
    state = 'INVALID';
    if (!withinReservation(response.input, response.output, Buffer.byteLength(body) + 1024, output)) throw failure(503, 'Invalid response');
    const plan = ticket.reasoning
      ? ticket.reasoning.validate(response.raw, prompt)
      : validatePlan(response.raw, prompt.allowed, prompt.menu);
    state = 'DENIED';
    signal.throwIfAborted();
    const data = await recheck(plan);
    signal.throwIfAborted();
    state = 'SUCCESS';
    return { ...data, synthetic: config.provider === 'fixture', retention: ticket.policy.retention };
  } catch (error) {
    if (signal.aborted) state = 'CANCELLED';
    if (error.code === 'FORBIDDEN' || error.status === 409) throw error;
    throw failure(503, 'Assistant unavailable');
  } finally {
    // Unknown outcomes keep their full reservation. Never retry an ambiguous charge.
    const done = await prisma.assistantUsage.updateMany({
      where: { id, state: 'RESERVED' },
      data: { state, ...meters },
    });
    ensure(done.count === 1, 'Refresh request');
  }
}
