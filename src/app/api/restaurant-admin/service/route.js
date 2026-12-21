import { z } from 'zod';
import { prisma } from '../../../../lib/prisma';
import { checkOrigin, readBody } from '../../../../lib/request-policy';
import { failure, success, handleApiError } from '../../../../lib/api-response';
import {
  requireRestaurantStaffAccess,
  getRestaurantSlugFromRequest,
} from '../../../../lib/restaurant-staff-access';
import { blocked, sectionsFor } from '../../../../lib/module-policy';
import { lockTenantWrite } from '../../../../lib/tenant-write';
import { policy } from '../../../../lib/booking';
import { simulateNotices } from '../../../../lib/operational-notices';
import { minor } from '../../../../lib/money';
import { place, transition } from '../../../../lib/order-service';
import { lockedTicket, consume, conflict, evidence } from '../../../../lib/ticket-stock';
import { collected, board } from '../../../../lib/service-board';

const id = z.string().trim().min(1).max(100),
  reason = z.string().trim().min(3).max(300),
  submissionKey = z.uuid(),
  version = z.number().int().nonnegative();
const mutation = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('PLACE'),
    source: z.enum(['WAITER', 'CASHIER']),
    tableId: id.optional(),
    submissionKey,
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(
        z.strictObject({
          id,
          quantity: z.number().int().min(1).max(99),
          preparationNotes: z.string().trim().max(240).optional(),
        })
      )
      .min(1)
      .max(100),
  }),
  z.strictObject({
    action: z.literal('MOVE'),
    id,
    version,
    status: z.enum(['ACCEPTED', 'IN_PROGRESS', 'READY', 'COMPLETED', 'CANCELLED']),
    reason: reason.optional(),
  }),
  z.strictObject({ action: z.literal('CANCEL'), id, version, reason }),
  z.strictObject({ action: z.literal('MODIFY'), id, reason }),
  z.strictObject({ action: z.literal('CLOSE'), id, session: id }),
  z.strictObject({ action: z.literal('RETURN'), id, reason }),
  z.strictObject({ action: z.literal('AUTOMATE'), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('SCHEDULE'), policy }),
  z.strictObject({
    action: z.literal('AVAILABILITY'),
    id,
    available: z.boolean(),
    until: z.iso.datetime().nullable(),
    reason,
  }),
  z.strictObject({ action: z.literal('SIMULATE') }),
  z.strictObject({
    action: z.literal('COLLECT'),
    id,
    submissionKey,
    method: z.enum(['CASH', 'EXTERNAL_TERMINAL']),
    amount: z.string().max(24),
    currency: z.string().length(3),
  }),
  z.strictObject({ action: z.enum(['VOID', 'CORRECTION']), id, reason, submissionKey }),
]);
async function apply(tx, staff, m, b) {
  const { restaurantId, role, permissions } = staff;
  const manager = ['OWNER', 'MANAGER'].includes(role);
  const requireSection = (name, admin = false) => {
    if ((admin && !manager) || !sectionsFor(m, role, permissions).includes(name)) throw blocked();
  };
  const { id, action, reason, submissionKey } = b;
  if (action === 'PLACE') {
    requireSection(b.source);
    if ((b.source === 'WAITER') !== !!b.tableId) throw blocked();
    const order = await place(tx, restaurantId, b, b.source, b.tableId ? { id: b.tableId } : null, staff);
    return { reference: order.reference };
  }
  if (action === 'MOVE') {
    requireSection('KITCHEN');
    if (reason && !manager && b.status !== 'CANCELLED') throw blocked();
    const change = await transition(tx, staff, b);
    return change.shortage ? { shortage: true } : { status: change.order.status };
  }
  if (action === 'MODIFY' || action === 'CANCEL') {
    requireSection('WAITER');
    const order = await lockedTicket(tx, restaurantId, id);
    if (
      !order.tableId ||
      (!manager && order.staffActorId !== staff.id) ||
      !['NEW', 'ACCEPTED'].includes(order.status)
    )
      throw blocked();
    if (action === 'CANCEL') await transition(tx, staff, { ...b, status: 'CANCELLED' });
    else await evidence(tx, staff, action, { orderId: id, reason });
  } else if (action === 'CLOSE') {
    requireSection(m.has('WAITER_ASSISTED_ORDERING') ? 'WAITER' : 'TABLES');
    await tx.$queryRaw`SELECT id FROM "RestaurantTable" WHERE "restaurantId"=${restaurantId} AND id=${id} FOR UPDATE`;
    const session = await tx.tableSession.findFirstOrThrow({
      where: { restaurantId, id: b.session, tableId: id, closedAt: null },
    });
    if (!manager && session.waiterId !== staff.id) throw blocked();
    const [pending] =
      await tx.$queryRaw`SELECT 1 FROM "Order" o WHERE o."restaurantId"=${restaurantId} AND "serviceSessionId"=${session.id}
 AND status<>'CANCELLED' AND (status<>'COMPLETED' OR "totalMinor">coalesce((SELECT sum("amountMinor") FROM "ServiceEvent" WHERE "restaurantId"=${restaurantId} AND "orderId"=o.id AND kind='COLLECT'),0)) LIMIT 1`;
    if (pending) conflict('Finish and settle open tickets first');
    await tx.tableSession.update({ where: { restaurantId, id: session.id }, data: { closedAt: new Date() } });
    await evidence(tx, staff, action, { subject: session.id });
  } else if (action === 'RETURN' || action === 'AUTOMATE') {
    requireSection('INVENTORY', true);
    if (!m.has('RECIPE_CONSUMPTION')) throw blocked();
    if (action === 'RETURN') {
      const result = await consume(tx, staff, await lockedTicket(tx, restaurantId, id), 'RETURN', reason);
      if (result.shortage) return { shortage: true };
    } else {
      await tx.restaurantSettings.update({ where: { restaurantId }, data: { automaticConsumption: b.enabled } });
      await evidence(tx, staff, action, { subject: String(b.enabled) });
    }
  } else if (action === 'AVAILABILITY') {
    requireSection('MENU', true);
    await tx.menuItem.update({
      where: { restaurantId, id },
      data: { isAvailable: b.available, unavailableUntil: b.until },
    });
    await evidence(tx, staff, action, { subject: id, reason });
  } else if (action === 'SCHEDULE') {
    requireSection('RESERVATIONS', true);
    await tx.restaurantSettings.update({ where: { restaurantId }, data: b.policy });
    await evidence(tx, staff, action);
  } else if (action === 'SIMULATE') {
    if (!manager || (!m.has('ONLINE_ORDERING') && !m.has('RESERVATIONS'))) throw blocked();
    return simulateNotices(tx, restaurantId);
  } else if (['COLLECT', 'VOID', 'CORRECTION'].includes(action)) {
    requireSection('CASHIER');
    const order = await lockedTicket(tx, restaurantId, id);
    if (order.totalMinor == null || order.status !== 'COMPLETED' || order.paidOnline) throw blocked();
    const prior = await tx.serviceEvent.findFirst({ where: { restaurantId, submissionKey } });
    const amount = action === 'COLLECT' ? minor(b.amount, order.currency, true) : null;
    if (action === 'COLLECT' && order.currency !== b.currency) conflict('Currency mismatch');
    if (prior) {
      if (
        prior.actorId !== staff.id ||
        prior.kind !== action ||
        prior.orderId !== id ||
        prior.method !== (b.method ?? null) ||
        String(prior.amountMinor) !== String(amount) ||
        prior.reason !== (reason ?? null)
      )
        conflict('Submission key reused');
      return { recorded: true };
    }
    if (amount && amount + (await collected(tx, restaurantId, id)) > BigInt(order.totalMinor.toString()))
      conflict('Exceeds balance');
    await evidence(tx, staff, action, {
      orderId: id,
      reason,
      submissionKey,
      ...(amount && { amountMinor: String(amount), method: b.method, currency: order.currency }),
    });
  } else throw blocked();
  return { recorded: true };
}
async function handle(request, write) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), { write });
    const params = new URL(request.url).searchParams;
    const raw = write ? await readBody(request) : null;
    if (raw instanceof Response) return raw;
    const body = write ? mutation.parse(raw) : null;
    const result = await prisma.$transaction(async (tx) => {
      const modules = await lockTenantWrite(tx, staff);
      return write
        ? apply(tx, staff, modules, body)
        : board(tx, staff, modules, params.get('section'), params.get('reference'));
    });
    if (result.shortage) return failure('Stock shortage', 409);
    return success(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return e instanceof z.ZodError ? failure('Check inputs', 400) : handleApiError(e);
  }
}
export async function GET(request) {
  return handle(request, false);
}
export async function POST(request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  return handle(request, true);
}
