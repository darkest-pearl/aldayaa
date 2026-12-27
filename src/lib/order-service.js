import { orderTax, confirmOrder } from './order-tax';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { generateReference } from './reference';
import { ORDER_CONTEXTS, ORDER_SOURCES, canTransitionOrderStatus } from './order-status';
import { bounded, minor, legacyAmount } from './money';
import { blocked } from './module-policy';
import { effectiveModules } from './entitlements';
import { initialConsent, enqueueNotice } from './operational-notices';
import { snapshot, lockedTicket, conflict, consume, evidence } from './ticket-stock';

export const active = ['NEW', 'ACCEPTED', 'IN_PROGRESS', 'READY'];
function invalid() {
  throw Object.assign(Error('One or more menu items or tables are no longer available'), { status: 400 });
}
export async function place(tx, restaurantId, input, source, table, actor) {
  const modules = await effectiveModules(tx, restaurantId);
  const demo = restaurantId === 'demo-restaurant';
  const customer = source === ORDER_SOURCES.CUSTOMER;
  if (
    !modules.has('ONLINE_ORDERING') ||
    (!customer && (!actor || !modules.has('WAITER_ASSISTED_ORDERING'))) ||
    (table && !modules.has('TABLE_QR_ORDERING'))
  )
    throw blocked();
  if (!demo && !customer && actor.restaurantId !== restaurantId) throw blocked();
  const submissionKey = input.submissionKey || randomUUID();
  // Retrying after confirming exclusive tax must find the same frozen receipt.
  const ticketInput = { ...input };
  delete ticketInput.acceptedTax;
  delete ticketInput.submissionKey;
  const submissionDigest = createHash('sha256')
    .update(JSON.stringify([source, actor?.id, table?.id, ticketInput]))
    .digest('hex');
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${restaurantId + ':' + submissionKey},0))`;
  const existing = await tx.order.findFirst({ where: { restaurantId, submissionKey }, include: { items: true } });
  if (existing) {
    const legacyDigest = createHash('sha256')
      .update(
        JSON.stringify([
          source,
          actor?.id,
          table?.id,
          Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'acceptedTax')),
        ])
      )
      .digest('hex');
    if (existing.submissionDigest !== submissionDigest && existing.submissionDigest !== legacyDigest)
      conflict('Submission key reused');
    return existing;
  }
  let session;
  if (table) {
    const [locked] =
      await tx.$queryRaw`SELECT id,slug,label,"qrToken" FROM "RestaurantTable" WHERE id=${table.id} AND "restaurantId"=${restaurantId} AND "isActive" FOR UPDATE`;
    if (
      !locked ||
      (customer && (locked.qrToken !== input.tableToken || locked.slug !== (input.tableSlug || input.table)))
    )
      invalid();
    table = locked;
    if (!demo) {
      const where = { restaurantId, tableId: table.id };
      session = await tx.tableSession.findFirst({ where: { ...where, closedAt: null } });
      const waiterId = source === 'WAITER' ? actor.id : null;
      if (!session) session = await tx.tableSession.create({ data: { ...where, waiterId } });
      else if (waiterId && !session.waiterId)
        await tx.tableSession.update({ where: { id: session.id, restaurantId }, data: { waiterId } });
    }
  }
  const itemIds = [...new Set(input.items.map((i) => i.id))];
  if (!itemIds.length || itemIds.length !== input.items.length || itemIds.length > 100) invalid();
  const menuItems =
    await tx.$queryRaw`SELECT id,name,price,"priceMinor","priceCurrency","isAvailable","unavailableUntil" FROM "MenuItem"
 WHERE "restaurantId"=${restaurantId} AND id IN (${Prisma.join(itemIds)}) ORDER BY id FOR SHARE`;
  const { currency } = await tx.restaurantProfile.findUniqueOrThrow({
    where: { restaurantId },
    select: { currency: true },
  });
  const policy = await tx.restaurantSettings.findUniqueOrThrow({
    where: { restaurantId },
    select: { automaticConsumption: true },
  });
  let total = 0n;
  const orderItems = input.items.map((item) => {
    const menuItem = menuItems.find((m) => m.id === item.id);
    if (
      !menuItem?.isAvailable ||
      menuItem.unavailableUntil > new Date() ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99
    )
      invalid();
    let unit;
    try {
      unit = minor(menuItem.price, currency);
    } catch {
      conflict('Review menu precision');
    }
    if (
      menuItem.priceMinor != null &&
      (menuItem.priceCurrency !== currency || String(menuItem.priceMinor) !== String(unit))
    )
      conflict('Review menu amount');
    total = bounded(total + unit * BigInt(item.quantity));
    return {
      itemId: menuItem.id,
      name: menuItem.name,
      price: legacyAmount(unit, currency),
      unitMinor: String(unit),
      quantity: item.quantity,
      menuItemId: menuItem.id,
      preparationNotes: item.preparationNotes || null,
    };
  });
  const taxSnapshot = await orderTax(tx, restaurantId, currency, orderItems);
  if (taxSnapshot) {
    total = BigInt(taxSnapshot.total);
    orderItems.forEach((item, i) => {
      item.taxSnapshot = taxSnapshot.lines[i];
    });
  }
  confirmOrder(
    {
      restaurantId,
      source,
      actorId: actor?.id,
      tableId: table?.id,
      submissionKey,
      submissionDigest,
      items: orderItems,
      currency,
      tax: taxSnapshot,
      total: String(total),
    },
    input.acceptedTax
  );

  const recipes = modules.has('RECIPE_CONSUMPTION') && modules.has('INVENTORY');
  const order = await tx.order.create({
    data: {
      restaurantId,
      reference: generateReference(),
      submissionKey,
      submissionDigest,
      orderSource: source,
      name: input.name || '',
      phone: input.phone || '',
      deliveryType: input.deliveryType || 'PICKUP',
      address: !table && input.deliveryType === 'DELIVERY' ? input.address.trim() : null,
      notes: input.notes || null,
      paidOnline: false,
      notifyWhenReady: customer && input.notifyWhenReady === true,
      locale: input.locale || 'en',
      totalPrice: legacyAmount(total, currency),
      totalMinor: String(total),
      taxSnapshot,
      currency,
      tableId: table?.id || null,
      tableLabel: table?.label || null,
      tableSlug: table?.slug || null,
      orderContext: table ? ORDER_CONTEXTS.TABLE : ORDER_CONTEXTS.STANDARD,
      serviceSessionId: session?.id,
      staffActorId: !demo ? actor?.id : undefined,
      createdByAdminId: demo ? actor?.id : undefined,
      createdByAdminEmail: demo ? actor?.email : undefined,
      automaticConsumption: recipes && policy.automaticConsumption,
      recipeSnapshot: recipes ? await snapshot(tx, restaurantId, orderItems) : [],
      items: { create: orderItems },
    },
    include: { items: true },
  });
  if (customer) await initialConsent(tx, order, true, input);
  await enqueueNotice(tx, order, 'RECEIVED');
  return order;
}
export function receipt(order) {
  const {
    id,
    reference,
    status,
    totalMinor,
    currency,
    totalPrice,
    paidOnline,
    createdAt,
    deliveryType,
    tableLabel,
    items,
    orderSource,
    orderContext,
  } = order;
  return {
    reference,
    order: {
      id,
      reference,
      status,
      totalMinor,
      currency,
      totalPrice,
      paidOnline,
      createdAt,
      deliveryType,
      tableLabel,
      items,
      orderSource,
      orderContext,
    },
  };
}
export async function transition(tx, staff, input) {
  const { restaurantId } = staff;
  const order = await lockedTicket(tx, restaurantId, input.id);
  const { status, version, reason } = input;
  const exact = order.totalMinor != null;
  if ((exact || version !== undefined) && order.version !== version) conflict('Refresh this ticket');
  if (order.status === status || !canTransitionOrderStatus(order.status, status, exact))
    conflict('Invalid transition');
  if (status === 'IN_PROGRESS' && order.automaticConsumption) {
    const modules = await effectiveModules(tx, restaurantId);
    if (!modules.has('RECIPE_CONSUMPTION') || !modules.has('INVENTORY')) throw blocked();
    const result = await consume(tx, staff, order, 'AUTO', reason);
    if (result.shortage) return result;
  }
  const stamp = {
    ACCEPTED: 'acceptedAt',
    IN_PROGRESS: 'startedAt',
    READY: 'readyAt',
    COMPLETED: 'finishedAt',
    CANCELLED: 'finishedAt',
  }[status];
  const updated = await tx.order.update({
    where: { id: order.id, restaurantId, version: order.version },
    data: { status, [stamp]: new Date(), version: { increment: 1 } },
  });
  if (!staff.demo) await evidence(tx, staff, status, { orderId: order.id, reason });
  if (status === 'CANCELLED') await enqueueNotice(tx, updated, 'ORDER_CANCELLED');
  if (['ACCEPTED', 'READY'].includes(status)) await enqueueNotice(tx, updated, status);
  return { order: updated, beforeStatus: order.status };
}
