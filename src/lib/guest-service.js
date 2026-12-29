import { z } from 'zod';
import { blocked } from './module-policy';
import { ensure, localDay } from './work-time';
import { guestAccess, id, date, topic, issue, severe, synthetic, lockGuest } from './guest-policy';
import { databaseTime } from './database-time';
import { minor, currencies, displayMinor } from './money';
import { checkSlot } from './booking';
import { instant } from './wall-time';
import { snapshot, units } from './ticket-stock';
import { orderTax } from './order-tax';
import { marketingTarget } from './operational-notices';

const scopes = {
  WAIT: 'RECEPTION',
  SLOT: 'RECEPTION',
  HANDOFF: 'DIGITAL_WAITER',
  CASE: 'GUEST_SUPPORT',
  FEEDBACK: 'REPUTATION',
  PLAN: 'MARKETING',
  CAMPAIGN: 'MARKETING',
  PROGRAM: 'LOYALTY',
  EVENT: 'CATERING',
  ESTIMATE: 'CATERING',
  NOTE: 'MENU_ANALYST',
};
const whole = (max, min = 1) => z.coerce.number().int().min(min).max(max);
const slot = { date, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), guests: whole(1000) };
const objective = z.enum(['DISCOVERY', 'QUIET_HOURS', 'RETURN']);
const schemas = {
  WAIT: { ...slot, request: z.enum(['BOOK', 'RESCHEDULE']) },
  CASE: { topic: issue },
  FEEDBACK: { topic, synthetic: z.boolean(), text: z.string().trim().min(1).max(300) },
  PLAN: {
    objective,
    from: date,
    to: date,
    currency: z.enum(currencies),
    budget: id,
    audience: z.enum(['en', 'ar']),
  },
  PROGRAM: { threshold: whole(99) },
  EVENT: {
    ...slot,
    item: id,
    quantity: whole(1000),
    staff: whole(200),
    prep: whole(1440),
    service: z.enum(['ONSITE', 'PICKUP', 'OFFSITE']),
    equipment: z.enum(['NEEDED', 'READY']),
    logistics: z.enum(['NEEDED', 'READY']),
  },
};
const nowPlus = (now, days) => new Date(+now + days * 86400000);
const expires = (now, parent, days = 30) =>
  new Date(Math.min(+nowPlus(now, days), +(parent?.expiresAt || Infinity)));
async function log(tx, row, actorId) {
  const { restaurantId, id: workId, state, revision } = row;
  await tx.guestChange.create({ data: { restaurantId, workId, actorId, state, revision } });
  return { id: workId, revision };
}
async function create(tx, r, actorId, kind, data, extras = {}, parent, days = 30) {
  const now = await databaseTime(tx);
  if (parent) ensure(parent.restaurantId === r && parent.expiresAt > now);
  const row = await tx.guestWork.create({
    data: {
      restaurantId: r,
      actorId,
      kind,
      data,
      state: 'OPEN',
      expiresAt: expires(now, parent, days),
      parentId: parent?.id,
      ...extras,
    },
  });
  return log(tx, row, actorId);
}
async function change(tx, w, actorId, state, changes = {}) {
  const { restaurantId, id, revision } = w;
  const row = await tx.guestWork.update({
    where: { id, restaurantId, revision, expiresAt: { gt: await databaseTime(tx) } },
    data: { state, revision: { increment: 1 }, ...changes },
  });
  return log(tx, row, actorId);
}
const history = (tx, r, now) => tx.guestWork.deleteMany({ where: { restaurantId: r, expiresAt: { lte: now } } });
async function approveProgram(tx, r, actorId, data) {
  if (!synthetic()) throw blocked();
  const current = await tx.guestWork.findFirst({
    where: { restaurantId: r, kind: 'PROGRAM', state: 'ACTIVE', expiresAt: { gt: await databaseTime(tx) } },
  });
  if (current) await change(tx, current, actorId, 'RETIRED');
  return create(
    tx,
    r,
    actorId,
    'PROGRAM',
    { ...data, version: (current?.data.version || 0) + 1 },
    { state: 'ACTIVE' },
    null,
    90
  );
}
// Reference and phone have already been checked under the locked source row.
// Each participation is explicitly limited to one completed customer order.
export const guestRequest = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('CASE'), topic: issue }),
  z.strictObject({ op: z.literal('FEEDBACK'), topic, text: z.string().trim().min(1).max(300) }),
  z.strictObject({ op: z.literal('TERMS') }),
  z.strictObject({ op: z.literal('JOIN'), program: id, confirm: z.literal(true) }),
  z.strictObject({ op: z.literal('EXIT') }),
]);
export async function intake(tx, row, order, b, modules) {
  const r = row.restaurantId,
    now = await databaseTime(tx);
  const link = order ? { orderId: row.id } : { reservationId: row.id };
  if (b.op === 'CASE' || b.op === 'FEEDBACK') {
    if (!['WEBSITE', 'MENU', 'ONLINE_ORDERING', 'RESERVATIONS'].every((k) => modules.has(k))) throw blocked();
    const urgent = severe(b.topic);
    const data =
      b.op === 'CASE'
        ? { topic: b.topic, verified: true }
        : { topic: b.topic, text: b.text, synthetic: synthetic(), verified: true };
    await create(tx, r, null, b.op, data, { ...link, state: urgent ? 'ESCALATED' : 'OPEN' });
    return { saved: true, urgent };
  }
  if (!synthetic() || !order) throw blocked();
  const member = await tx.guestWork.findFirst({
    where: { restaurantId: r, kind: 'MEMBER', expiresAt: { gt: now }, ...link },
  });
  if (b.op === 'EXIT') {
    if (member && member.state !== 'WITHDRAWN') await change(tx, member, null, 'WITHDRAWN');
    return { saved: true };
  }
  const program = await tx.guestWork.findFirst({
    where: { restaurantId: r, kind: 'PROGRAM', state: 'ACTIVE', expiresAt: { gt: now } },
  });
  if (!program || row.status !== 'COMPLETED') throw blocked();
  if (b.op === 'TERMS')
    return { program: program.id, threshold: program.data.threshold, version: program.data.version };
  ensure(b.program === program.id);
  if (member) {
    ensure(member.state === 'ACTIVE' && member.parentId === program.id && member.expiresAt > now);
    return { saved: true };
  }
  const points = (
    await tx.orderItem.aggregate({ where: { restaurantId: r, orderId: row.id }, _sum: { quantity: true } })
  )._sum.quantity;
  ensure(points > 0);
  const enrolled = await create(
    tx,
    r,
    null,
    'MEMBER',
    { version: program.data.version },
    { ...link, state: 'ACTIVE', dedup: 'member:' + row.id },
    program,
    90
  );
  const parent = await tx.guestWork.findUniqueOrThrow({ where: { id: enrolled.id, restaurantId: r } });
  await create(
    tx,
    r,
    null,
    'ACTIVITY',
    { version: row.version, points },
    { ...link, state: 'RECORDED', dedup: 'activity:' + row.id },
    parent,
    90
  );
  return { saved: true };
}
// No recipient transport exists. This evaluates synthetic LOCAL consents under
// the same locks used by preference changes. No target digest leaves the service.
async function simulate(tx, w, staff, now) {
  if (!synthetic() || w.kind !== 'CAMPAIGN' || w.state !== 'APPROVED') throw blocked();
  const r = w.restaurantId;
  const zone = (await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r } })).timeZone;
  const day = localDay(now, zone);
  ensure(w.data.from <= day && w.data.to >= day);
  const ids = await tx.$queryRaw`SELECT o.id,o.phone FROM "Order" o WHERE o."restaurantId"=${r}
 AND o."orderSource"='CUSTOMER' AND o.status='COMPLETED' AND EXISTS(SELECT FROM "NoticeConsent" c WHERE c."restaurantId"=${r} AND c."orderId"=o.id AND c.purpose='MARKETING')
 ORDER BY o.id LIMIT 501 FOR UPDATE`;
  ensure(ids.length <= 500);
  let simulated = 0,
    suppressed = 0,
    duplicates = 0;
  const choices = await tx.$queryRaw`SELECT DISTINCT ON ("orderId") * FROM "NoticeConsent"
    WHERE "restaurantId"=${r} AND "orderId"=ANY(${ids.map((x) => x.id)}::text[]) AND purpose='MARKETING'
    ORDER BY "orderId",sequence DESC`;
  const byOrder = new Map(choices.map((c) => [c.orderId, c]));
  for (const row of ids) {
    const c = byOrder.get(row.id);
    const token = c && marketingTarget({ ...row, restaurantId: r }, c);
    if (!token || c.locale !== w.data.audience || +c.createdAt < +now - 30 * 86400000) {
      suppressed++;
      continue;
    }
    const inserted =
      await tx.$executeRaw`INSERT INTO "GuestFrequency" ("restaurantId",token,until) VALUES (${r},${token},${nowPlus(now, 7)})
 ON CONFLICT ("restaurantId",token) DO UPDATE SET until=excluded.until WHERE "GuestFrequency".until<=${now}`;
    if (inserted) simulated++;
    else duplicates++;
  }
  await change(tx, w, staff.id, 'SIMULATED', { data: { ...w.data, simulated, suppressed, duplicates } });
  return { simulated, suppressed, duplicates };
}

async function inspect(tx, r, b) {
  try {
    const { date, duration } = await checkSlot(tx, r, b);
    return {
      capacity: 'CHECKED',
      date: b.date,
      time: b.time,
      guests: b.guests,
      instant: date.toISOString(),
      duration: duration / 60000,
    };
  } catch (e) {
    if (e.status !== 409) throw e;
    return { capacity: 'CONFLICT', date: b.date, time: b.time, guests: b.guests };
  }
}
async function estimate(tx, r, b) {
  const timing = await inspect(tx, r, b);
  const settings = await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r } });
  const start = instant(b.date, b.time, settings.timeZone);
  const prep = new Date(+start - b.prep * 60000);
  const end = new Date(+start + settings.bookingMinutes * 60000);
  const shifts =
    await tx.$queryRaw`SELECT count(DISTINCT e.id)::int n FROM "WorkShift" s JOIN "Employee" e ON e."restaurantId"=${r} AND e.id=s."employeeId"
 JOIN "ShiftTemplate" t ON t."restaurantId"=${r} AND t.id=s."templateId" AND NOT t.rest
 WHERE s."restaurantId"=${r} AND s.state='PUBLISHED' AND s.override IS NULL AND e.status='ACTIVE'
 AND e."startDate"<=${localDay(prep, settings.timeZone)} AND (e."endDate" IS NULL OR e."endDate">=${localDay(end, settings.timeZone)})
 AND s."startAt"<=${prep} AND s."endAt">=${end} AND NOT EXISTS(SELECT FROM "WorkforceRequest" q WHERE q."restaurantId"=${r} AND q."employeeId"=e.id AND q.state='APPROVED'
 AND ((q.kind='ABSENCE' AND q.day BETWEEN ${localDay(prep, settings.timeZone)} AND ${localDay(end, settings.timeZone)})
 OR (q.kind='LEAVE' AND (q.payload->>'startAt')::timestamptz<${end}::timestamp AT TIME ZONE 'UTC' AND (q.payload->>'endAt')::timestamptz>${prep}::timestamp AT TIME ZONE 'UTC')))`;
  const staff = shifts[0].n;
  const { currency } = await tx.restaurantProfile.findUniqueOrThrow({ where: { restaurantId: r } });
  const result = {
    ...b,
    ...timing,
    scheduled: staff,
    currency,
    staffShort: staff < b.staff,
    stock: 'UNKNOWN',
    tax: 'UNKNOWN',
    extras: 'UNPRICED',
    price: 'UNKNOWN',
  };
  const item = await tx.menuItem.findFirst({
    where: {
      restaurantId: r,
      id: b.item,
      isAvailable: true,
      OR: [{ unavailableUntil: null }, { unavailableUntil: { lte: new Date() } }],
    },
  });
  if (
    !item ||
    item.priceCurrency !== currency ||
    item.priceMinor === null ||
    String(item.priceMinor) !== String(minor(item.price, currency))
  )
    return result;
  const line = { itemId: item.id, unitMinor: String(item.priceMinor), quantity: b.quantity };
  result.price = displayMinor(BigInt(line.unitMinor) * BigInt(line.quantity), currency);
  try {
    const tax = await orderTax(tx, r, currency, [line]);
    if (tax) {
      result.tax = displayMinor(tax.tax, currency);
      result.total = displayMinor(tax.total, currency);
      result.taxDay = tax.day;
    }
  } catch (e) {
    if (![400, 409].includes(e.status)) throw e;
  }
  try {
    const needs = await snapshot(tx, r, [line]);
    if (needs.length) {
      const stock = await tx.inventoryItem.findMany({
        where: { restaurantId: r, id: { in: needs.map((x) => x.id) }, isActive: true },
      });
      result.stock = needs.every((n) =>
        stock.some((i) => i.id === n.id && i.unit === n.unit && units(i.currentStock) >= BigInt(n.micros))
      )
        ? 'CHECKED'
        : 'SHORT';
    }
  } catch (e) {
    if (e.status !== 409) throw e;
  }
  return result;
}
const command = z.strictObject({
  op: z.enum(['CLOSE', 'ASSIGN', 'ESCALATE', 'APPROVE', 'SIMULATE', 'ERASE', 'LINK', 'CHECK']),
  id,
  revision: whole(100000),
  caseId: id.optional(),
});
export async function guestBoard(tx, staff, modules, raw, write) {
  const { restaurantId: r, id: actor } = staff;
  const can = (kind) => guestAccess(modules, staff, scopes[kind]);
  if (write) await lockGuest(tx, r);
  const now = await databaseTime(tx);
  if (!write) {
    const page = whole(5000, 0).parse(raw.page || 0);
    const kinds = Object.keys(scopes).filter(can);
    if (can('CASE') && can('FEEDBACK')) kinds.push('RESPONSE');
    if (!kinds.length) throw blocked();
    const records =
      await tx.$queryRaw`SELECT id,kind,state,revision,data,"assignedId","orderId","reservationId","parentId","expiresAt"
      FROM "GuestWork" WHERE "restaurantId"=${r} AND kind=ANY(${kinds}::text[]) AND "expiresAt">${now}
      ORDER BY state='ESCALATED' DESC,"updatedAt" DESC,id LIMIT 50 OFFSET ${page * 50}`;
    const history = await tx.guestChange.findMany({
      where: { restaurantId: r, workId: { in: records.map((x) => x.id) } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const urgent = can('CASE')
      ? await tx.guestWork.count({
          where: { restaurantId: r, kind: 'CASE', state: 'ESCALATED', expiresAt: { gt: now } },
        })
      : 0;
    const menu = can('EVENT')
      ? await tx.menuItem.findMany({
          where: { restaurantId: r, isAvailable: true },
          select: { name: true, id: true },
          orderBy: { id: 'asc' },
          take: 300,
        })
      : [];
    return { kinds, records, history, urgent, menu, local: synthetic(), owner: staff.role === 'OWNER' };
  }
  const { action, op, ...args } = raw;
  if (action !== 'GUEST') throw blocked();
  if (op === 'PURGE') {
    if (staff.role !== 'OWNER') throw blocked();
    await tx.guestFrequency.deleteMany({ where: { restaurantId: r, until: { lte: now } } });
    return history(tx, r, now);
  }
  if (op === 'CREATE') {
    const { kind, ...values } = args;
    if (!Object.hasOwn(schemas, kind) || !can(kind)) throw blocked();
    const data = z.strictObject(schemas[kind]).parse(values);
    if (kind === 'PROGRAM') return approveProgram(tx, r, actor, data);
    if (kind === 'FEEDBACK' && data.synthetic && !synthetic()) throw blocked();
    if (kind === 'PLAN') {
      ensure(data.from <= data.to && Date.parse(data.to) - Date.parse(data.from) <= 90 * 86400000);
      data.budget = displayMinor(minor(data.budget, data.currency), data.currency);
    }
    if (kind === 'EVENT') ensure(await tx.menuItem.count({ where: { restaurantId: r, id: data.item } }));
    return create(
      tx,
      r,
      actor,
      kind,
      data,
      { state: kind === 'PLAN' ? 'APPROVED' : severe(data.topic) ? 'ESCALATED' : 'OPEN' },
      null,
      kind === 'PLAN' ? 180 : 60
    );
  }
  const b = command.parse({ op, ...args });
  const w = await tx.guestWork.findFirst({ where: { restaurantId: r, id: b.id, expiresAt: { gt: now } } });
  if (!w || !(w.kind === 'RESPONSE' ? can('CASE') && can('FEEDBACK') : can(w.kind))) throw blocked();
  ensure(w.revision === b.revision);
  if (op === 'ERASE') {
    if (staff.role !== 'OWNER') throw blocked();
    await tx.guestWork.delete({ where: { id: w.id, restaurantId: r } });
    return { erased: true };
  }
  if (op === 'APPROVE' || op === 'SIMULATE') {
    ensure(w.kind === 'CAMPAIGN' && w.parentId);
    const plan = await tx.guestWork.findFirst({
      where: { restaurantId: r, id: w.parentId, kind: 'PLAN', state: 'APPROVED', expiresAt: { gt: now } },
    });
    ensure(plan && Object.entries(plan.data).every(([k, v]) => w.data[k] === v));
    const { timeZone } = await tx.restaurantSettings.findUniqueOrThrow({ where: { restaurantId: r } });
    ensure(plan.data.to >= localDay(now, timeZone));
  }
  if (op === 'SIMULATE') return simulate(tx, w, staff, now);
  if (op === 'APPROVE') {
    ensure(w.kind === 'CAMPAIGN' && w.state === 'DRAFT');
    return change(tx, w, actor, 'APPROVED');
  }
  if (op === 'CHECK') {
    ensure(['WAIT', 'EVENT'].includes(w.kind) && w.state !== 'CLOSED');
    return w.kind === 'WAIT' ? inspect(tx, r, w.data) : estimate(tx, r, w.data);
  }
  if (op === 'LINK') {
    ensure(w.kind === 'FEEDBACK' && w.data.verified && b.caseId && w.state === 'OPEN');
    const linked = await tx.guestWork.findFirst({
      where: {
        restaurantId: r,
        id: b.caseId,
        kind: 'CASE',
        orderId: w.orderId,
        reservationId: w.reservationId,
        expiresAt: { gt: now },
      },
    });
    if (!linked) throw blocked();
    return change(tx, w, actor, 'LINKED', { data: { ...w.data, linked: linked.id } });
  }
  if (op === 'CLOSE') {
    ensure(!['CLOSED', 'RETIRED', 'SIMULATED'].includes(w.state));
    return change(tx, w, actor, 'CLOSED');
  }
  ensure(w.kind === 'CASE' && w.state !== 'CLOSED');
  if (op === 'ESCALATE') return change(tx, w, actor, 'ESCALATED');
  ensure(op === 'ASSIGN');
  return change(tx, w, actor, w.state === 'ESCALATED' ? 'ESCALATED' : 'ASSIGNED', { assignedId: actor });
}
export async function guestConvert(tx, staff, x, job) {
  const r = staff.restaurantId,
    d = x.detail;
  const w = d.record
    ? await tx.guestWork.findFirstOrThrow({
        where: { restaurantId: r, id: d.record, revision: d.revision, expiresAt: { gt: await databaseTime(tx) } },
      })
    : null;
  const save = (kind, data, fields = {}) =>
    create(tx, r, staff.id, kind, data, { dedup: kind + ':' + x.id, ...fields }, w);
  switch (x.type) {
    case 'SLOT_REVIEW': {
      const result = await inspect(tx, r, w.data);
      ensure(result.capacity === 'CHECKED');
      return save('SLOT', { ...result, request: w.data.request }, { state: 'DRAFT' });
    }
    case 'CASE_REPLY':
    case 'FEEDBACK_REPLY':
      return save('RESPONSE', { template: d.template }, { state: 'DRAFT' });
    case 'CAMPAIGN_DRAFT':
      return save('CAMPAIGN', { ...w.data, template: d.template }, { state: 'DRAFT', dedup: 'plan:' + w.id });
    case 'EVENT_ESTIMATE': {
      const proposal = await estimate(tx, r, w.data);
      ensure(proposal.currency === job.output.currency);
      return save('ESTIMATE', proposal, { state: 'DRAFT' });
    }
    case 'TABLE_HANDOFF':
      return save('HANDOFF', { reason: d.reason }, { orderId: d.id, dedup: 'handoff:' + d.id + ':' + d.version });
    case 'MENU_NOTE':
      return save('NOTE', {
        item: d.id,
        reason: d.reason,
        from: job.output.from,
        to: job.output.to,
        currency: job.output.currency,
      });
    case 'POINT_REVIEW':
      return null;
    default:
      throw blocked();
  }
}
