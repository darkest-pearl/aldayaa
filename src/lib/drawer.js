import { z } from 'zod';
import { minor } from './money';
import { blocked } from './module-policy';
import { conflict, evidence, lockedTicket } from './ticket-stock';

const id = z.string().min(1).max(100),
  amount = z.string().max(24),
  currency = z.string().length(3),
  reason = z.string().trim().min(3).max(300),
  submissionKey = z.uuid();
const schema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('LATE'), id, amount, reason, reference: id }),
  z.strictObject({ op: z.enum(['ACKNOWLEDGE', 'DECLINE']), id, reason }),
  z.strictObject({
    op: z.literal('OPEN'),
    register: z.string().trim().min(1).max(45),
    currency,
    amount,
    submissionKey,
  }),
  z.strictObject({ op: z.enum(['IN', 'OUT']), id, amount, reason, submissionKey }),
  z.strictObject({ op: z.literal('SUBMIT'), id, amount }),
  z.strictObject({ op: z.enum(['APPROVE', 'REJECT', 'SIGN']), id, reason }),
]);
export async function collected(tx, restaurantId, orderId) {
  const [r] =
    await tx.$queryRaw`SELECT coalesce(sum(net),0)::text AS balance FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND "orderId"=${orderId}`;
  return BigInt(r.balance);
}
async function lock(tx, restaurantId, id) {
  const [row] =
    await tx.$queryRaw`SELECT * FROM "CashShift" WHERE "restaurantId"=${restaurantId} AND id=${id} FOR UPDATE`;
  if (!row) throw blocked();
  return row;
}
async function totals(tx, s) {
  const [r] = await tx.$queryRaw`SELECT
 coalesce(sum("amountMinor") FILTER(WHERE kind='COLLECT' AND method='CASH'),0)::text AS gross,
 coalesce(sum("deltaMinor") FILTER(WHERE kind='REVERSAL'),0)::text AS corrections,
 coalesce(sum("deltaMinor") FILTER(WHERE kind IN ('IN','OUT')),0)::text AS movements,
 coalesce(sum(coalesce("amountMinor","deltaMinor")) FILTER(WHERE kind IN ('COLLECT','REVERSAL') AND method='CASH'),0)::text AS cash,
 coalesce(sum(coalesce("amountMinor","deltaMinor")) FILTER(WHERE kind IN ('COLLECT','REVERSAL') AND method='EXTERNAL_TERMINAL'),0)::text AS terminal
 FROM "ServiceEvent" WHERE "restaurantId"=${s.restaurantId} AND "shiftId"=${s.id}`;
  return { ...r, expected: String(BigInt(String(s.opening)) + BigInt(r.cash) + BigInt(r.movements)) };
}
export async function drawer(tx, staff, manager, skip) {
  const { restaurantId } = staff;
  const shifts = await tx.cashShift.findMany({
    where: { restaurantId, ...(!manager && { cashierId: staff.id }) },
    orderBy: [{ openedAt: 'desc' }, { id: 'asc' }],
    skip,
    take: 16,
  });
  const more = shifts.length > 15;
  for (const s of shifts.slice(0, 15)) {
    Object.assign(s, await totals(tx, s), { mine: s.cashierId === staff.id });
    if (s.counted != null) s.difference = String(BigInt(String(s.counted)) - BigInt(s.expected));
  }
  const requests = manager
    ? await tx.$queryRaw`SELECT e.id,e."originalId",e.reason,e.subject,e.kind,e.currency,e."deltaMinor",e.method,e."shiftId",o.reference FROM "ServiceEvent" e
 JOIN "Order" o ON o.id=e."orderId" AND o."restaurantId"=e."restaurantId"
 WHERE e."restaurantId"=${restaurantId} AND e.kind IN ('LATE','CORRECTION','VOID') AND e."originalId" IS NOT NULL AND e."actorId"<>${staff.id}
 AND NOT EXISTS(SELECT 1 FROM "ServiceEvent" d WHERE d."restaurantId"=e."restaurantId" AND d."requestId"=e.id)
 ORDER BY e."createdAt" LIMIT 50`
    : [];
  const history = await tx.serviceEvent.findMany({
    where: {
      restaurantId,
      shiftId: { in: shifts.slice(0, 15).map((s) => s.id) },
      kind: { in: ['LATE', 'ACKNOWLEDGE', 'DECLINE', 'REVERSAL', 'REJECT', 'IN', 'OUT'] },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const closed = manager
    ? await tx.$queryRaw`SELECT c.id,c."shiftId",c.net::text,c.currency,o.reference
 FROM "NetCollection" c JOIN "Order" o ON o.id=c."orderId" AND o."restaurantId"=c."restaurantId"
 WHERE c."restaurantId"=${restaurantId} AND c.net>0 AND c."shiftId"=ANY(${shifts.filter((s) => s.state === 'APPROVED').map((s) => s.id)}::text[])
 ORDER BY c.id LIMIT 100`
    : [];
  return { manager, closed, shifts: shifts.slice(0, 15), more, requests, history };
}
async function ticket(tx, restaurantId, id) {
  const row = await tx.order.findFirstOrThrow({
    where: { restaurantId, id },
    select: { tableId: true, serviceSessionId: true },
  });
  if (row.serviceSessionId) {
    await tx.$queryRaw`SELECT id FROM "RestaurantTable" WHERE "restaurantId"=${restaurantId} AND id=${row.tableId} FOR UPDATE`;
    if (!(await tx.tableSession.findFirst({ where: { restaurantId, id: row.serviceSessionId, closedAt: null } })))
      conflict('Session closed');
  }
  const order = await lockedTicket(tx, restaurantId, id);
  if (order.totalMinor == null || order.status !== 'COMPLETED' || order.paidOnline) throw blocked();
  return order;
}
export async function collect(tx, staff, b, reconcile) {
  const { restaurantId } = staff,
    { id, action, submissionKey, reason, originalId } = b;
  const order = await ticket(tx, restaurantId, id),
    currency = order.currency;
  const take = action === 'COLLECT';
  if (take && currency !== b.currency) conflict('Currency mismatch');
  const value = action === 'VOID' ? null : String(minor(b.amount, currency, true));
  const prior = await tx.serviceEvent.findFirst({ where: { restaurantId, submissionKey } });
  if (prior) {
    if (
      prior.actorId !== staff.id ||
      prior.kind !== action ||
      prior.orderId !== id ||
      prior.originalId !== (originalId ?? null) ||
      prior.reason !== (reason ?? null) ||
      (take
        ? prior.method !== b.method || String(prior.amountMinor) !== value
        : value && String(prior.deltaMinor) !== '-' + value)
    )
      conflict('Submission key reused');
    return { recorded: true };
  }
  const [shift] =
    await tx.$queryRaw`SELECT id,currency FROM "CashShift" WHERE "restaurantId"=${restaurantId} AND "cashierId"=${staff.id} AND state='OPEN' FOR UPDATE`;
  if ((reconcile && (!shift || shift.currency !== currency)) || (!reconcile && shift))
    conflict('Check open shift and currency');
  const base = { orderId: id, currency, submissionKey, shiftId: shift?.id };
  if (take) {
    if (BigInt(value) + (await collected(tx, restaurantId, id)) > BigInt(String(order.totalMinor)))
      conflict('Exceeds balance');
    await evidence(tx, staff, action, { ...base, amountMinor: value, method: b.method });
  } else {
    if (!reconcile) throw blocked();
    const [c] =
      await tx.$queryRaw`SELECT method,net::text FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND id=${originalId} AND "orderId"=${id} AND "shiftId"=${shift.id}`;
    if (!c) throw blocked();
    const delta = BigInt(value ?? c.net);
    if (delta <= 0n || delta > BigInt(c.net)) conflict('Exceeds collection');
    await evidence(tx, staff, action, {
      ...base,
      originalId,
      reason,
      method: c.method,
      deltaMinor: String(-delta),
    });
  }
  return { recorded: true };
}
export async function drawerAction(tx, staff, manager, raw) {
  const b = schema.parse(raw),
    { op, id, submissionKey, reason } = b,
    { restaurantId } = staff;
  if (['LATE', 'ACKNOWLEDGE', 'DECLINE'].includes(op)) {
    if (!manager) throw blocked();
    const file = op === 'LATE';
    const row = await tx.serviceEvent.findFirstOrThrow({
      where: { restaurantId, id, kind: file ? 'COLLECT' : 'LATE' },
    });
    const { shiftId, currency, orderId, method } = row,
      originalId = file ? id : row.originalId;
    if (!shiftId || (await lock(tx, restaurantId, shiftId)).state !== 'APPROVED') throw blocked();
    if (!file && staff.id === row.actorId) throw blocked();
    if (!file && (await tx.serviceEvent.findFirst({ where: { restaurantId, requestId: id } })))
      conflict('Already decided');
    const deltaMinor = file ? String(-minor(b.amount, currency, true)) : String(row.deltaMinor);
    const [c] =
      await tx.$queryRaw`SELECT net::text FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND id=${originalId} AND "shiftId"=${shiftId}`;
    const [reserved] = await tx.$queryRaw`SELECT coalesce(-sum(e."deltaMinor"),0)::text AS n FROM "ServiceEvent" e
      WHERE e."restaurantId"=${restaurantId} AND e."originalId"=${originalId} AND e.kind='LATE' AND e.id<>${id}
      AND NOT EXISTS (SELECT 1 FROM "ServiceEvent" d WHERE d."restaurantId"=e."restaurantId" AND d."requestId"=e.id AND d.kind='DECLINE')`;
    if (op !== 'DECLINE' && (!c || BigInt(c.net) < BigInt(reserved.n) - BigInt(deltaMinor)))
      conflict('Review remaining amount');
    if (
      file &&
      (await tx.serviceEvent.findFirst({ where: { restaurantId, originalId, kind: 'LATE', subject: b.reference } }))
    )
      conflict('Key reused');
    // Exception evidence only. Neither recognition nor a refund nor a drawer movement.
    await evidence(tx, staff, op, {
      shiftId,
      currency,
      orderId,
      method,
      originalId,
      reason,
      subject: file ? b.reference : row.subject,
      requestId: file ? null : id,
      deltaMinor,
    });
    return;
  }
  if (op === 'OPEN') {
    const opening = String(minor(b.amount, b.currency));
    const prior = await tx.cashShift.findFirst({ where: { restaurantId, submissionKey } });
    if (prior) {
      if (
        prior.cashierId !== staff.id ||
        prior.register !== b.register ||
        prior.currency !== b.currency ||
        String(prior.opening) !== opening
      )
        conflict('Key reused');
      return;
    }
    await tx.cashShift.create({
      data: {
        cashierId: staff.id,
        restaurantId,
        submissionKey,
        opening,
        currency: b.currency,
        register: b.register,
      },
    });
    return;
  }
  if (op === 'APPROVE' || op === 'REJECT') {
    if (!manager) throw blocked();
    const req = await tx.serviceEvent.findFirstOrThrow({
      where: { restaurantId, id, kind: { in: ['CORRECTION', 'VOID'] }, originalId: { not: null } },
    });
    if (req.actorId === staff.id) throw blocked();
    const { orderId, originalId, shiftId, currency, method } = req;
    await ticket(tx, restaurantId, orderId);
    if (
      (await lock(tx, restaurantId, shiftId)).state !== 'OPEN' ||
      (await tx.serviceEvent.findFirst({ where: { restaurantId, requestId: id } }))
    )
      conflict('Already decided');
    const [c] =
      await tx.$queryRaw`SELECT net::text FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND id=${originalId} AND "orderId"=${orderId} AND "shiftId"=${shiftId}`;
    const approve = op === 'APPROVE';
    if (
      approve &&
      (!c ||
        BigInt(c.net) < -BigInt(String(req.deltaMinor)) ||
        (req.kind === 'VOID' && BigInt(c.net) !== -BigInt(String(req.deltaMinor))))
    )
      conflict('Review remaining amount');
    await evidence(tx, staff, approve ? 'REVERSAL' : 'REJECT', {
      orderId,
      originalId,
      shiftId,
      requestId: id,
      reason,
      currency,
      method,
      deltaMinor: approve ? req.deltaMinor : null,
    });
    return;
  }
  const s = await lock(tx, restaurantId, id),
    now = new Date(),
    where = { restaurantId, id };
  if (op === 'SIGN') {
    if (!manager || s.cashierId === staff.id) throw blocked();
    if (s.state !== 'SUBMITTED') conflict('Not submitted');
    await tx.cashShift.update({
      where,
      data: { state: 'APPROVED', approverId: staff.id, approvedAt: now, reason },
    });
    return;
  }
  if (s.state !== 'OPEN') conflict('Shift closed');
  const { currency } = s;
  if (op === 'SUBMIT') {
    if (s.cashierId !== staff.id) throw blocked();
    const [pending] =
      await tx.$queryRaw`SELECT 1 FROM "ServiceEvent" e WHERE e."restaurantId"=${restaurantId} AND e."shiftId"=${id} AND e.kind IN ('CORRECTION','VOID')
 AND NOT EXISTS (SELECT FROM "ServiceEvent" d WHERE d."restaurantId"=e."restaurantId" AND d."requestId"=e.id) LIMIT 1`;
    if (pending) conflict('Resolve requests first');
    const { expected } = await totals(tx, s);
    await tx.cashShift.update({
      where,
      data: { state: 'SUBMITTED', expected, counted: String(minor(b.amount, currency)), submittedAt: now },
    });
  } else {
    if (!manager) throw blocked();
    const deltaMinor = String(minor(b.amount, currency, true) * (op === 'IN' ? 1n : -1n));
    const prior = await tx.serviceEvent.findFirst({ where: { restaurantId, submissionKey } });
    if (prior) {
      if (
        prior.actorId !== staff.id ||
        prior.shiftId !== id ||
        prior.reason !== reason ||
        String(prior.deltaMinor) !== deltaMinor
      )
        conflict('Key reused');
      return;
    }
    if (BigInt((await totals(tx, s)).expected) + BigInt(deltaMinor) < 0n) conflict('Insufficient float');
    await evidence(tx, staff, op, { shiftId: id, deltaMinor, reason, submissionKey, currency, method: 'CASH' });
  }
}
