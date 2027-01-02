import { z } from 'zod';
import { ensure } from './work-time';
import { blocked } from './module-policy';
import { approved } from './payment-boundary';
import { createHash } from 'node:crypto';
import { databaseTime } from './database-time';

const categories = {
  TASK: 'agentTask',
  FEED: 'syncBatch',
  APPLICANT: 'applicant',
  GUEST: 'guestWork',
  GUIDE: 'guideRevision',
  NOTICE: 'operationalNotice',
  DOCUMENT: 'opsEntry',
  USAGE: 'assistantUsage',
  AUDIT: 'financeAudit',
  EMPLOYEE: 'employee',
  FINANCE: 'bookJournal',
  CONTRACT: 'servicePass',
};
const day = z.iso.date(),
  id = z.string().min(1).max(100),
  days = z.int().min(1).max(36500);
const version = z.int().nonnegative();
const actions = {
  BOUNDARY: { min: days, max: days, effective: day, version, test: z.boolean() },
  POLICY: { days, version, boundary: id, effective: day },
  HOLD: { reason: z.enum(['LEGAL', 'INVESTIGATION']) },
  RELEASE: { id },
  REQUEST: { type: z.enum(['ACCESS', 'EXPORT', 'DELETE']) },
  REVIEW: { id, result: z.enum(['REFER', 'DENY', 'PRESERVE']) },
  ASSESS: { policy: id },
  EXECUTE: { assessment: id },
};
const schema = z.discriminatedUnion(
  'op',
  Object.entries(actions).map(([op, fields]) =>
    z.strictObject({
      action: z.literal('GOVERN'),
      category: z.enum(Object.keys(categories)),
      op: z.literal(op),
      ...fields,
    })
  )
);
const latest = async (tx, scope, kind, category) =>
  tx.stewardRecord.findFirst({
    where: { scope, category, kind },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
export async function stewardView(tx, scope) {
  const history = await tx.stewardRecord.findMany({
    where: { scope: { in: [scope, '*'] }, category: { in: Object.keys(categories) } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 60,
    omit: { actor: true },
  });
  const policies = await tx.stewardRecord.findMany({
    where: { scope: { in: [scope, '*'] }, kind: { in: ['BOUNDARY', 'POLICY'] } },
    distinct: ['scope', 'category'],
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    omit: { actor: true },
  });
  const open =
    await tx.$queryRaw`SELECT id,category,kind,data FROM "StewardRecord" s WHERE scope=${scope} AND kind IN ('HOLD','REQUEST')
 AND NOT EXISTS(SELECT FROM "StewardRecord" t WHERE t.scope=s.scope AND t.category=s.category AND t.kind IN ('RELEASE','REVIEW') AND t.data->>'id'=s.id) ORDER BY s."createdAt" LIMIT 51`;
  return { categories: Object.keys(categories), policies, history, open, synthetic: !!(await approved(tx))?.port };
}
export async function govern(tx, scope, actor, raw) {
  const { op: kind, category, action, ...x } = schema.parse(raw);
  const platform = scope === '*';
  if (platform !== (kind === 'BOUNDARY')) throw blocked();
  await tx.$queryRaw`SELECT 1 held FROM pg_advisory_xact_lock(hashtextextended(${'policy:' + category},0))`;
  const now = await databaseTime(tx),
    today = now.toISOString().slice(0, 10);
  const save = async (data) =>
    tx.stewardRecord.create({
      data: { scope, actor, category, kind, data, createdAt: now },
      select: { id: true, data: true },
    });
  const boundary = await latest(tx, '*', 'BOUNDARY', category);
  if (platform) {
    ensure(x.min <= x.max && x.version === (boundary?.data.version || 0) && x.effective >= today);
    if (x.test && (!(await approved(tx))?.port || category !== 'APPLICANT')) throw blocked();
    return save({ ...x, version: x.version + 1 });
  }
  if (['HOLD', 'REQUEST'].includes(kind)) return save(x);
  if (['RELEASE', 'REVIEW'].includes(kind)) {
    const ref = await tx.stewardRecord.findFirstOrThrow({
      where: { scope, category, id: x.id, kind: kind === 'RELEASE' ? 'HOLD' : 'REQUEST' },
    });
    ensure(
      !(await tx.stewardRecord.count({ where: { scope, category, kind, data: { path: ['id'], equals: ref.id } } }))
    );
    return save(x);
  }
  const policy = await latest(tx, scope, 'POLICY', category);
  ensure(boundary);
  if (kind === 'POLICY') {
    ensure(
      x.version === (policy?.data.version || 0) &&
        x.boundary === boundary.id &&
        x.days >= boundary.data.min &&
        x.days <= boundary.data.max &&
        x.effective >= today &&
        x.effective >= boundary.data.effective
    );
    return save({ ...x, version: x.version + 1 });
  }
  ensure(policy && policy.data.boundary === boundary.id && policy.data.effective <= today);
  const [hold] =
    await tx.$queryRaw`SELECT 1 held FROM "StewardRecord" h WHERE h.scope=${scope} AND h.category=${category} AND h.kind='HOLD'
 AND NOT EXISTS(SELECT FROM "StewardRecord" s WHERE s.scope=h.scope AND s.category=h.category AND s.kind='RELEASE' AND s.data->>'id'=h.id) LIMIT 1`;
  const field = category === 'FEED' ? 'observed' : 'createdAt',
    cut = new Date(+now - policy.data.days * 86400000);
  const permitted = category === 'APPLICANT' && boundary.data.test && !!(await approved(tx))?.port;
  const where = {
    restaurantId: scope,
    [field]: { lt: cut },
    ...(permitted && { retainUntil: { lte: now }, hiredBy: null, state: 'CLOSED' }),
  };
  const rows = await tx[categories[category]].findMany({
    where,
    select: { id: true, ...(permitted && { revision: true }) },
    orderBy: { id: 'asc' },
    take: 26,
  });
  const batch = rows.slice(0, 25);
  const result = {
    policy: policy.id,
    count: batch.length,
    more: rows.length > 25,
    status: hold ? 'HELD' : permitted ? 'TEST_ONLY' : 'REVIEW',
    digest: createHash('sha256').update(JSON.stringify(batch)).digest('hex'),
  };
  if (kind === 'ASSESS') {
    ensure(policy.id === x.policy);
    return save(result);
  }
  if (!permitted) throw blocked();
  const assessment = await tx.stewardRecord.findFirstOrThrow({
    where: { scope, category, kind: 'ASSESS', actor, id: x.assessment },
  });
  ensure(
    !hold &&
      batch.length &&
      assessment.data.policy === policy.id &&
      assessment.data.digest === result.digest &&
      assessment.data.status === 'TEST_ONLY' &&
      +now - +assessment.createdAt <= 900000
  );
  ensure(
    !(await tx.stewardRecord.count({
      where: {
        scope,
        category,
        OR: [
          { kind: 'HOLD', createdAt: { gte: assessment.createdAt } },
          { kind: 'EXECUTE', data: { path: ['assessment'], equals: assessment.id } },
        ],
      },
    }))
  );
  await tx.$queryRaw`SELECT set_config('app.synthetic_batch',${assessment.id},true)`;
  const { count } = await tx.applicant.deleteMany({ where: { ...where, OR: batch } });
  ensure(count === batch.length);
  return save({ ...result, ...x, status: 'TEST_DELETED' });
}
