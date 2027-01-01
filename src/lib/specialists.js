import { recordTypes, managerTypes, specialists } from './specialist-contract.js';
import { command, parseRecord } from './specialist-input.js';
import { ensure, localDay } from './work-time.js';
import { databaseTime } from './database-time.js';
import { blocked } from './module-policy.js';

const allow = (ok) => {
  if (!ok) throw blocked();
};
const current = async (tx, r, category, code) =>
  tx.opsEntry.findFirst({
    where: { restaurantId: r, category, code, state: 'APPROVED' },
    orderBy: { revision: 'desc' },
  });
async function validate(tx, r, category, code, b, allowed) {
  const related = async (c, id) => {
    const record = await tx.opsEntry.findFirstOrThrow({
      where: { restaurantId: r, id, category: c, state: 'APPROVED' },
    });
    ensure(record.id === (await current(tx, r, c, record.code))?.id);
    return record.data;
  };
  if (b.menu) await tx.menuItem.findFirstOrThrow({ where: { restaurantId: r, id: b.menu }, select: { id: true } });
  if (b.item)
    await tx.inventoryItem.findFirstOrThrow({
      where: { restaurantId: r, id: b.item, isActive: true },
      select: { id: true },
    });
  if (b.equipment) await related('EQUIPMENT', b.equipment);
  if (category === 'PREP') {
    const [row] =
      await tx.$queryRaw`SELECT id FROM ops_live WHERE "restaurantId"=${r} AND category='PREP' AND code<>${code}
 AND (data->>'start')::int<${b.end} AND (data->>'end')::int>${b.start}
 AND (data->>'menu'=${b.menu} OR (data->>'equipment'=${b.equipment} AND
 ((data->>'capacity')::int<>${b.capacity} OR (data->>'start')::int<>${b.start} OR (data->>'end')::int<>${b.end}))) LIMIT 1`;
    ensure(!row);
  }
  if (category === 'FAULT') {
    const [open] =
      await tx.$queryRaw`SELECT id FROM ops_live f WHERE "restaurantId"=${r} AND category='FAULT' AND data->>'equipment'=${b.equipment} AND
 (f.data->>'since'>${b.since} OR NOT EXISTS(SELECT FROM ops_live s WHERE s."restaurantId"=f."restaurantId" AND s.category='SERVICE' AND s.data->>'fault'=f.id AND s.data->>'completed'<=${b.since})) LIMIT 1`;
    ensure(!open);
  }
  if (category === 'SERVICE') {
    ensure((await related('FAULT', b.fault)).since <= b.completed);
    ensure(
      !(await tx.opsEntry.count({
        where: { restaurantId: r, category, state: 'APPROVED', data: { path: ['fault'], equals: b.fault } },
      }))
    );
  }
  if (category === 'CHECK') {
    const rule = await related('RULE', b.rule);
    ensure(
      rule.effective <= b.day && b.day <= rule.until && (rule.category === 'TEMPERATURE') === (b.readingC !== null)
    );
  }
  if (category === 'CORRECT') ensure((await related('CHECK', b.check)).day <= b.day);
  if (category === 'DOCUMENT') ensure((await related('DUTY', b.duty)).effective <= b.reviewed);
  if (category === 'LIMITS') ensure(code === 'LOSS');
  if (category === 'BILL') {
    const [overlap] =
      await tx.$queryRaw`SELECT id FROM ops_live WHERE "restaurantId"=${r} AND category='BILL' AND code<>${code}
 AND (data->>'invoice'=${b.invoice} OR (data->>'meter'=${b.meter} AND data->>'utility'=${b.utility}
 AND data->>'from'<=${b.to} AND data->>'to'>=${b.from})) LIMIT 1`;
    ensure(!overlap);
  }
  if (b.currency && category === 'SERVICE')
    ensure(
      b.currency ===
        (await tx.restaurantProfile.findUniqueOrThrow({ where: { restaurantId: r }, select: { currency: true } }))
          .currency
    );
  if (category === 'PREP') allow(allowed.includes('MAINTENANCE'));
}
async function decide(tx, staff, b, allowed) {
  const r = staff.restaurantId;
  const [task] =
    await tx.$queryRaw`SELECT a.kind,t.id,t.output FROM "AgentTask" t JOIN "AgentInstance" a ON a.id=t.principal AND a."restaurantId"=t."restaurantId"
 WHERE t.id=${b.taskId} AND t."restaurantId"=${r} AND t.state='DONE' AND a.version=6 AND agent_current(t) AND agent_allowed(a.id)`;
  ensure(task && allowed.includes(task.kind));
  const responsible = await tx.restaurantUser.findFirstOrThrow({
    where: { id: b.responsible, restaurantId: r, isActive: true, role: { in: ['OWNER', 'MANAGER'] } },
    select: { id: true, role: true },
  });
  if (responsible.role !== 'OWNER')
    allow(
      await tx.opsAssignment.count({
        where: { restaurantId: r, kind: task.kind, userId: responsible.id, enabled: true },
      })
    );
  const prev = await tx.opsReview.findFirst({
    where: { restaurantId: r, taskId: b.taskId },
    orderBy: { version: 'desc' },
  });
  ensure((prev?.version || 0) === b.version);
  if (!prev) {
    ensure(b.finding === undefined && ['ACCEPTED', 'REJECTED'].includes(b.outcome));
    if (b.outcome === 'ACCEPTED' && task.kind === 'PRODUCTION')
      ensure(task.output.rows.every((row) => row.priority === 'REVIEW'));
    const changed = await tx.agentAction.updateMany({
      where: { restaurantId: r, taskId: b.taskId, type: 'SPECIAL', state: 'OPEN' },
      data: { state: b.outcome, decided: new Date(), reviewer: staff.id, note: b.evidence },
    });
    ensure(changed.count === 1);
  } else if (task.kind === 'LOSS') {
    ensure(
      prev.outcome !== 'REJECTED' &&
        ['CONFIRMED', 'DISMISSED'].includes(b.outcome) &&
        b.finding !== undefined &&
        b.finding < task.output.rows.length
    );
    ensure(!(await tx.opsReview.count({ where: { restaurantId: r, taskId: b.taskId, finding: b.finding } })));
  } else ensure(b.finding === undefined && prev.outcome === 'ACCEPTED' && b.outcome === 'FOLLOWED');
  const { op, ...fields } = b;
  return tx.opsReview.create({
    data: { ...fields, restaurantId: r, actor: staff.id, version: b.version + 1 },
    select: { id: true },
  });
}
export async function specialistDesk(tx, staff, modules, raw, page) {
  const r = staff.restaurantId,
    owner = staff.role === 'OWNER';
  allow((owner || staff.role === 'MANAGER') && modules.has('WEBSITE'));
  if (raw) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'specialist:' + r},0))`;
  const definitions = await tx.agentDefinition.findMany({ where: { version: 6 } });
  const grants = await tx.opsAssignment.findMany({
    where: { restaurantId: r, ...(!owner && { userId: staff.id }) },
  });
  const allowed = definitions
    .filter(
      (x) =>
        x.requires.every((k) => modules.has(k)) && (owner || grants.some((g) => g.kind === x.kind && g.enabled))
    )
    .map((x) => x.kind);
  const zone = (
    await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r }, select: { timeZone: true } })
  ).timeZone;
  const now = await databaseTime(tx),
    today = localDay(now, zone);
  if (!raw) {
    const visibleKinds = owner ? allowed : allowed.filter((k) => ['MAINTENANCE', 'SAFETY'].includes(k));
    const entries = await tx.opsEntry.findMany({
      where: {
        restaurantId: r,
        kind: { in: visibleKinds },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      skip: page * 50,
    });
    const users = owner
      ? await tx.restaurantUser.findMany({
          where: { restaurantId: r, isActive: true, role: { in: ['OWNER', 'MANAGER'] } },
          select: { id: true, name: true, role: true },
          take: 100,
        })
      : [];
    const menus = allowed.includes('PRODUCTION') || allowed.includes('WASTE');
    const links =
      await tx.$queryRaw`SELECT id,category,code FROM ops_live WHERE "restaurantId"=${r} AND kind=ANY(${visibleKinds}::text[]) AND category IN ('EQUIPMENT','RULE','FAULT','CHECK','DUTY') ORDER BY "createdAt" DESC,id LIMIT 500`;
    return {
      owner,
      today,
      zone,
      entries,
      grants,
      allowed,
      users,
      links,
      menu:
        owner && menus
          ? await tx.menuItem.findMany({ where: { restaurantId: r }, select: { name: true, id: true }, take: 500 })
          : [],
      item:
        owner && allowed.includes('WASTE')
          ? await tx.inventoryItem.findMany({
              where: { restaurantId: r, isActive: true },
              select: { name: true, id: true },
              take: 500,
            })
          : [],
    };
  }
  const { action, ...body } = raw,
    b = command.parse(body);
  if (!owner) allow(b.op === 'RECORD' && managerTypes.includes(b.category));
  if (b.op === 'ASSIGN') {
    allow(specialists.includes(b.kind) && allowed.includes(b.kind));
    await tx.restaurantUser.findFirstOrThrow({
      where: { id: b.userId, restaurantId: r, role: 'MANAGER', isActive: true },
      select: { id: true },
    });
    const key = { restaurantId: r, kind: b.kind, userId: b.userId };
    const data = { enabled: b.enabled, revision: b.revision + 1 };
    if (b.revision)
      ensure((await tx.opsAssignment.updateMany({ where: { ...key, revision: b.revision }, data })).count === 1);
    else await tx.opsAssignment.create({ data: { ...key, ...data } });
    return tx.agentAudit.create({
      data: {
        actor: staff.id,
        operation: 'ASSIGN',
        scope: r,
        revision: data.revision,
        snapshot: { ...key, ...data },
      },
      select: { id: true },
    });
  }
  if (b.op === 'DECISION') return decide(tx, staff, b, allowed);
  if (b.op === 'REVIEW') {
    const prev = await tx.opsEntry.findFirstOrThrow({ where: { restaurantId: r, id: b.id, state: 'PENDING' } });
    allow(allowed.includes(prev.kind));
    if (b.approve) {
      if (['SERVICE', 'CORRECT'].includes(prev.category)) {
        allow(
          prev.author !== staff.id &&
            (await tx.restaurantUser.count({
              where: { restaurantId: r, id: prev.author, role: 'MANAGER', isActive: true },
            })) &&
            (await tx.opsAssignment.count({
              where: { restaurantId: r, kind: prev.kind, userId: prev.author, enabled: true },
            }))
        );
      }
      await validate(tx, r, prev.category, prev.code, prev.data, allowed);
    }
    const change = await tx.opsEntry.update({
      where: { id: b.id, state: 'PENDING' },
      data: { state: b.approve ? 'APPROVED' : 'REJECTED', reviewed: now, reviewer: staff.id },
      select: { id: true },
    });
    await tx.agentAudit.create({
      data: { actor: staff.id, scope: r, operation: 'REGISTER_REVIEW', revision: prev.revision, snapshot: b },
    });
    return change;
  }
  const { category, code } = b,
    kind = recordTypes[category][0];
  allow(allowed.includes(kind));
  if (['CORRECT', 'SERVICE'].includes(category)) allow(!owner);
  const data = parseRecord(category, b.data, today);
  const prior = await tx.opsEntry.findFirst({
    where: { restaurantId: r, category, code },
    orderBy: { revision: 'desc' },
  });
  ensure((prior?.revision || 0) === b.revision && prior?.state !== 'PENDING');
  if (prior) ensure(!['EQUIPMENT', 'FAULT', 'CHECK', 'SERVICE', 'CORRECT'].includes(category));
  await validate(tx, r, category, code, data, allowed);
  return tx.opsEntry.create({
    data: {
      restaurantId: r,
      kind,
      author: staff.id,
      category,
      code,
      revision: b.revision + 1,
      data,
      state: ['CHECK', 'FAULT'].includes(category) ? 'APPROVED' : 'PENDING',
    },
    select: { id: true },
  });
}
