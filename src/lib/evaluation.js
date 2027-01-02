import { z } from 'zod';
import { databaseTime } from './database-time';
import { ensure } from './work-time';
import results from './evaluation-results.json';
import { observationFields, periods, outcomes } from './pilot-fields';
const scope = 'PILOT98',
  category = 'OBSERVATION';
const base = { scope, category };
const ref = z.string().regex(/^[A-F0-9]{32}$/);
const fields = (list, schema) => Object.fromEntries(Object.keys(list).map((key) => [key, schema]));
const entry = z.strictObject({
  op: z.literal('OBSERVE'),
  protocol: ref,
  evidence: ref,
  service: z.enum(results.services.map((r) => r.kind + '/' + r.mode)),
  outcome: z.enum(Object.keys(outcomes)),
  ...fields(periods, z.iso.date()),
  ...fields(observationFields, z.int().nonnegative().max(100000000)),
});
export async function observe(tx, actor, raw) {
  const { op, evidence, ...data } =
    raw.op === 'OBSERVE'
      ? entry.parse(raw)
      : z.strictObject({ op: z.enum(['VERIFY_OBSERVATION', 'REJECT_OBSERVATION']), evidence: ref }).parse(raw);
  const createdAt = await databaseTime(tx);
  await tx.$queryRaw`SELECT 1 locked FROM pg_advisory_xact_lock(hashtextextended(${'pilot:' + evidence},0))`;
  const prior = await tx.stewardRecord.findMany({
    where: { ...base, data: { path: ['evidence'], equals: evidence } },
    select: { actor: true, kind: true },
    take: 2,
  });
  if (op === 'OBSERVE') {
    ensure(
      !prior.length &&
        data.start <= data.end &&
        data.end < data.from &&
        data.from <= data.to &&
        data.to < createdAt.toISOString().slice(0, 10) &&
        data.verified <= data.accepted
    );
  } else ensure(prior.length === 1 && prior[0].kind === 'OBSERVE' && prior[0].actor !== actor);
  return tx.stewardRecord.create({
    data: { ...base, kind: op, actor, data: { ...data, evidence }, createdAt },
    select: { id: true },
  });
}
export async function evaluation(tx, actor) {
  const records = await tx.$queryRaw`SELECT o.data,o.actor<>${actor} AS independent,v.kind AS decision
 FROM "StewardRecord" o LEFT JOIN "StewardRecord" v ON v.scope='PILOT98' AND v.category='OBSERVATION'
 AND v.kind IN ('VERIFY_OBSERVATION','REJECT_OBSERVATION') AND v.data->>'evidence'=o.data->>'evidence'
 WHERE o.scope='PILOT98' AND o.category='OBSERVATION' AND o.kind='OBSERVE'
 ORDER BY (v.id IS NULL) DESC,o."createdAt" DESC LIMIT 50`;
  return { ...results, records };
}
