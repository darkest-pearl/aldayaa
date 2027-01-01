import { specialistDesk } from '../../../../lib/specialists';
import { guideDesk } from '../../../../lib/manager-guides';
import { guestBoard } from '../../../../lib/guest-service';
import { guestDesk } from '../../../../lib/agent-people';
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
import { collect, drawerAction } from '../../../../lib/drawer';
import { supplyAction } from '../../../../lib/supply';
import { noticeAction } from '../../../../lib/notice-management';
import { place, transition } from '../../../../lib/order-service';
import { lockedTicket, consume, conflict, evidence } from '../../../../lib/ticket-stock';
import { board } from '../../../../lib/service-board';

const id = z.string().trim().min(1).max(100),
  reason = z.string().trim().min(3).max(300),
  submissionKey = z.uuid(),
  version = z.number().int().nonnegative();
const mutation = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('PLACE'),
    acceptedTax: z.string().max(100).optional(),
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
  z.strictObject({ action: z.literal('VOID'), id, originalId: id, reason, submissionKey }),
  z.strictObject({
    action: z.literal('CORRECTION'),
    id,
    originalId: id,
    amount: z.string().max(24),
    reason,
    submissionKey,
  }),
  z.strictObject({
    action: z.literal('WORK'),
    section: z.enum(['DRAWER', 'STOCK', 'PROCUREMENT', 'NOTICES', 'BULLETIN']),
    input: z.record(z.string(), z.unknown()),
  }),
]);
async function apply(tx, staff, m, b) {
  const { restaurantId, role, permissions } = staff;
  const manager = ['OWNER', 'MANAGER'].includes(role);
  const requireSection = (name, admin = false) => {
    if ((admin && !manager) || !sectionsFor(m, role, permissions).includes(name)) throw blocked();
  };
  const { id, action, reason } = b;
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
 AND status<>'CANCELLED' AND (status<>'COMPLETED' OR "totalMinor">coalesce((SELECT sum(net) FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND "orderId"=o.id ),0)
 OR EXISTS (SELECT 1 FROM "ServiceEvent" e WHERE e."restaurantId"=o."restaurantId" AND e."orderId"=o.id AND e."originalId" IS NOT NULL AND e.kind IN ('CORRECTION','VOID') AND NOT EXISTS (SELECT FROM "ServiceEvent" d WHERE d."restaurantId"=e."restaurantId" AND d."requestId"=e.id))) LIMIT 1`;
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
    return { dispatch: true };
  } else if (['COLLECT', 'VOID', 'CORRECTION'].includes(action)) {
    requireSection('CASHIER');
    return collect(tx, staff, b, m.has('CASH_RECONCILIATION'));
  } else if (action === 'WORK') {
    requireSection(b.section);
    if (b.section === 'DRAWER') await drawerAction(tx, staff, manager, b.input);
    else if (['STOCK', 'PROCUREMENT'].includes(b.section))
      await supplyAction(tx, staff, manager, m, b.section, b.input);
    else await noticeAction(tx, staff, m, b.section, b.input);
  } else throw blocked();
  return { recorded: true };
}
async function handle(request, write) {
  try {
    const staff = await requireRestaurantStaffAccess(request, getRestaurantSlugFromRequest(request), { write });
    const params = new URL(request.url).searchParams;
    const raw = write ? await readBody(request) : null;
    if (raw instanceof Response) return raw;
    if(write?raw?.action==='SPECIALIST':params.get('section')==='SPECIALISTS'){
      const page=z.coerce.number().int().min(0).max(5000).parse(params.get('page')||0);
      const data=await prisma.$transaction(async tx=>specialistDesk(tx,staff,await lockTenantWrite(tx,staff),raw,page),
        {timeout:12000,...(raw?.op==='DECISION'&&{isolationLevel:'Serializable'})});
      return success(data,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
    }
    if (!sectionsFor(staff.modules,staff.role,staff.permissions).length) throw blocked();
    if (write ? raw?.action === 'GUIDE' : params.get('section') === 'GUIDES') {
      const data = await prisma.$transaction(async (tx) =>
        guideDesk(
          tx,
          staff,
          await lockTenantWrite(tx, staff),
          raw || { page: params.get('page'), q: params.get('q'), live: params.get('live') === '1' },
          write
        )
      );
      return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
    }
    const guest = write ? ['GUEST', 'GUEST_REVIEW'].includes(raw?.action) : params.get('section') === 'GUEST';
    if (guest) {
      const reviews = write ? raw.action === 'GUEST_REVIEW' : params.get('view') === 'AGENTS';
      const data = await prisma.$transaction(
        async (tx) =>
          reviews
            ? guestDesk(tx, staff, write ? raw : { view: 'AGENTS', page: params.get('page') || 0 }, write)
            : guestBoard(
                tx,
                staff,
                await lockTenantWrite(tx, staff),
                write ? raw : { page: params.get('page') },
                write
              ),
        { timeout: 20000, ...(!write && { isolationLevel: 'RepeatableRead' }) }
      );
      return success(data, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
    }
    const body = write ? mutation.parse(raw) : null;
    const result = await prisma.$transaction(async (tx) => {
      const modules = await lockTenantWrite(tx, staff);
      return write ? apply(tx, staff, modules, body) : board(tx, staff, modules, params.get('section'), params);
    });
    if (result.dispatch) return success(await simulateNotices(prisma, staff.restaurantId));
    if (result.shortage) return failure('Stock shortage', 409);
    return success(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    if(e?.code==='P2034'||(e?.code==='P2010'&&['40001','40P01'].includes(e.meta?.code)))return failure('Concurrent review',409);
    if (e?.quote) return failure('Confirm order', 409, { quote: e.quote });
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
