import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { blocked } from './module-policy';
import { ensure, localDay } from './work-time';
import { databaseTime } from './database-time';
import { topics, sharedGuides, targets } from './manager-contract';
const text = (n) => z.string().trim().min(1).max(n);
const date = z.iso.date().regex(/^20/);
const guideCapabilities = [...targets, 'GENERAL_MANAGER'];
const draft = z.strictObject({
  op: z.literal('DRAFT'),
  previous: text(100).optional(),
  topic: z.enum(topics),
  capability: z.enum(guideCapabilities),
  classification: z.enum(['INTERNAL', 'MANAGEMENT']),
  title: text(90),
  body: text(1800),
  attribution: text(140),
  effective: date,
  expiry: date,
});
const transition = z.strictObject({ op: z.enum(['REVIEW', 'APPROVE', 'WITHDRAW', 'ARCHIVE']), id: text(100) });
export async function guideScope(tx, r, modules, role) {
  if (!modules.has('WEBSITE') || !['OWNER', 'MANAGER'].includes(role)) throw blocked();
  const defs = await tx.agentDefinition.findMany();
  const owner = role === 'OWNER';
  return {
    restaurantId: r,
    capability: {
      in: defs
        .filter(
          (d) =>
            (owner ? guideCapabilities : sharedGuides).includes(d.kind) && d.requires.every((m) => modules.has(m))
        )
        .map((d) => d.kind),
    },
    ...(!owner && { classification: 'INTERNAL' }),
  };
}
export async function guideDesk(tx, staff, modules, raw, write) {
  const { restaurantId: r, id: actor, role } = staff;
  const scope = await guideScope(tx, r, modules, role);
  const owner = role === 'OWNER';
  const { timeZone } = await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r } });
  const today = localDay(await databaseTime(tx), timeZone);
  if (!write) {
    const q = text(80)
      .optional()
      .parse(raw.q || undefined);
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(5000)
      .parse(raw.page || 0);
    const rows = await tx.guideRevision.findMany({
      where: {
        ...scope,
        ...(raw.live && { state: 'APPROVED', effective: { lte: today }, expiry: { gte: today } }),
        ...(q && {
          OR: ['title', 'body', 'attribution'].map((k) => ({
            [k]: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' },
          })),
        }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 16,
      skip: page * 15,
    });
    return { today, owner, capabilities: scope.capability.in, rows: rows.slice(0, 15), more: rows.length > 15 };
  }
  const { action, ...input } = raw;
  if (action !== 'GUIDE') throw blocked();
  await tx.$queryRaw`SELECT 1 AS held FROM pg_advisory_xact_lock(hashtextextended(${'guides:' + r},0))`;
  const record = async (row) => {
    await tx.agentAudit.create({
      data: { scope: r, actor, operation: 'GUIDE_' + row.state, revision: row.version, snapshot: { id: row.id } },
    });
    return { id: row.id, state: row.state, version: row.version };
  };
  if (input.op === 'DRAFT') {
    const { op, previous, ...data } = draft.parse(input);
    if (!scope.capability.in.includes(data.capability) || (!owner && data.classification !== 'INTERNAL'))
      throw blocked();
    ensure(data.effective <= data.expiry && data.expiry >= today);
    const prior = previous ? await tx.guideRevision.findFirstOrThrow({ where: { ...scope, id: previous } }) : null;
    if (prior) {
      ensure(prior.capability === data.capability && prior.classification === data.classification);
      ensure(
        !(await tx.guideRevision.count({
          where: { restaurantId: r, series: prior.series, version: { gt: prior.version } },
        }))
      );
    }
    return record(
      await tx.guideRevision.create({
        data: {
          ...data,
          author: actor,
          restaurantId: r,
          series: prior?.series || randomUUID(),
          version: (prior?.version || 0) + 1,
          state: 'DRAFT',
        },
      })
    );
  }
  const b = transition.parse(input);
  const row = await tx.guideRevision.findFirstOrThrow({ where: { ...scope, id: b.id } });
  if (!owner && (b.op !== 'REVIEW' || row.author !== actor)) throw blocked();
  const [allowed, state] = {
    REVIEW: [['DRAFT'], 'REVIEW'],
    APPROVE: [['REVIEW'], 'APPROVED'],
    WITHDRAW: [['REVIEW', 'APPROVED'], 'WITHDRAWN'],
    ARCHIVE: [['DRAFT', 'WITHDRAWN', 'APPROVED'], 'ARCHIVED'],
  }[b.op];
  ensure(allowed.includes(row.state));
  if (b.op === 'APPROVE') {
    ensure(row.expiry >= today);
    ensure(
      !(await tx.guideRevision.count({
        where: { restaurantId: r, series: row.series, version: { gt: row.version } },
      }))
    );
    await tx.guideRevision.updateMany({
      where: { restaurantId: r, series: row.series, state: 'APPROVED' },
      data: { state: 'WITHDRAWN' },
    });
  }
  if (b.op === 'ARCHIVE' && row.state === 'APPROVED') ensure(row.expiry < today);
  return record(
    await tx.guideRevision.update({
      where: { id: row.id, restaurantId: r, state: row.state },
      data: { state, ...(b.op === 'APPROVE' && { reviewer: actor }) },
    })
  );
}
