import { blocked, sectionsFor } from './module-policy';
import { active } from './order-service';

async function summary(tx, restaurantId) {
  const since = new Date(Date.now() - 30 * 86400000);
  const tickets =
    await tx.$queryRaw`SELECT CASE WHEN "orderSource"='CUSTOMER' THEN CASE WHEN "orderContext"='TABLE' THEN 'QR' ELSE "deliveryType" END ELSE "orderSource" END AS source,
 status,currency,count(*)::int AS tickets,count(*) FILTER(WHERE "totalMinor" IS NULL)::int AS legacy,
 sum(CASE WHEN status='COMPLETED' THEN "totalMinor" ELSE 0 END)::text AS "salesMinor",
 round(avg(extract(epoch FROM "readyAt"-"startedAt")))::int AS "prepSeconds"
 FROM "Order" WHERE "restaurantId"=${restaurantId} AND "createdAt">=${since}
 GROUP BY 1,2,3 ORDER BY 1,2,3 LIMIT 250`;
  const events =
    await tx.$queryRaw`SELECT kind,count(*)::int AS count FROM "ServiceEvent" WHERE "restaurantId"=${restaurantId} AND "createdAt">=${since} GROUP BY kind LIMIT 40`;
  const inventory =
    await tx.$queryRaw`SELECT m."itemId",i.name,i.unit,m.type,sum(m.quantity::numeric)::text AS quantity
 FROM "InventoryMovement" m JOIN "InventoryItem" i ON i."restaurantId"=m."restaurantId" AND i.id=m."itemId"
 WHERE m."restaurantId"=${restaurantId} AND m."createdAt">=${since} AND m.source IN ('ORDER_RECIPE_CONSUMPTION','RECIPE_RETURN')
 GROUP BY 1,2,3,4 ORDER BY 2 LIMIT 100`;
  const bookings = await tx.$queryRaw`SELECT status,count(*)::int AS count,sum(guests)::int AS guests,
 sum(guests*"durationMinutes")::text AS "seatMinutes" FROM "Reservation" WHERE "restaurantId"=${restaurantId}
 AND date>=${since} AND date<=now() GROUP BY status LIMIT 10`;
  const historical = await tx.order.count({ where: { restaurantId, totalMinor: null } });
  const menuReview = await tx.menuItem.count({ where: { restaurantId, priceMinor: null } });
  return { tickets, events, inventory, bookings, historical, menuReview };
}
export async function collected(tx, restaurantId, orderId) {
  const r = await tx.serviceEvent.aggregate({
    where: { restaurantId, orderId, kind: 'COLLECT' },
    _sum: { amountMinor: true },
  });
  return BigInt(String(r._sum.amountMinor ?? 0));
}
export async function board(tx, staff, modules, section, reference) {
  const { restaurantId, role, permissions } = staff;
  if (!sectionsFor(modules, role, permissions).includes(section)) throw blocked();
  const manager = ['OWNER', 'MANAGER'].includes(role),
    where = { restaurantId };
  if (section === 'REPORTS') return summary(tx, restaurantId);
  if (section === 'RESERVATIONS')
    return {
      manager,
      policy: await tx.restaurantSettings.findUniqueOrThrow({
        where,
        select: {
          timeZone: true,
          bookingMinutes: true,
          bookingLead: true,
          bookingCapacity: true,
          bookingBlocks: true,
        },
      }),
    };
  const recipes = modules.has('RECIPE_CONSUMPTION');
  if (section === 'INVENTORY') {
    const low =
      await tx.$queryRaw`SELECT name,unit,"currentStock","reorderLevel" FROM "InventoryItem" WHERE "restaurantId"=${restaurantId} AND "isActive" AND "currentStock"<="reorderLevel" ORDER BY name LIMIT 100`;
    const automaticConsumption =
      recipes &&
      (await tx.restaurantSettings.findUniqueOrThrow({ where, select: { automaticConsumption: true } }))
        .automaticConsumption;
    const returns =
      manager && recipes
        ? await tx.$queryRaw`SELECT o.id,o.reference FROM "Order" o WHERE o."restaurantId"=${restaurantId} AND o.status='CANCELLED' AND EXISTS (SELECT 1 FROM "ServiceEvent" e WHERE e."restaurantId"=o."restaurantId" AND e."orderId"=o.id AND e.kind='CONSUMED') AND NOT EXISTS (SELECT 1 FROM "ServiceEvent" e WHERE e."restaurantId"=o."restaurantId" AND e."orderId"=o.id AND e.kind='RETURNED') ORDER BY o."createdAt" DESC LIMIT 50`
        : [];
    return { manager, low, recipes, automaticConsumption, returns };
  }
  const data = { manager, recipes: manager && recipes };
  if (
    section === 'MENU' ||
    section === 'WAITER' ||
    (section === 'CASHIER' && modules.has('WAITER_ASSISTED_ORDERING'))
  ) {
    const menu = await tx.menuItem.findMany({
      where,
      select: {
        id: true,
        name: true,
        isAvailable: true,
        unavailableUntil: true,
        ...(section !== 'WAITER' && { price: true }),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 300,
    });
    data.menu =
      section === 'MENU'
        ? menu
        : menu.filter((m) => m.isAvailable && (!m.unavailableUntil || m.unavailableUntil <= new Date()));
    if (section === 'MENU') {
      if (recipes)
        data.warnings =
          await tx.$queryRaw`SELECT DISTINCT r."menuItemId" FROM "MenuItemIngredient" r JOIN "InventoryItem" i ON i.id=r."inventoryItemId" AND i."restaurantId"=r."restaurantId"
 WHERE r."restaurantId"=${restaurantId} AND (NOT i."isActive" OR i.unit<>r.unit OR i."currentStock"<r.quantity OR i."currentStock"<=i."reorderLevel") LIMIT 300`;
      return data;
    }
  }
  if (section === 'WAITER' || section === 'TABLES') {
    const sessions = await tx.tableSession.findMany({
      where: { restaurantId, closedAt: null },
      select: { id: true, tableId: true, waiterId: true },
      take: 500,
    });
    data.tables = (
      await tx.restaurantTable.findMany({
        where: { restaurantId, OR: [{ isActive: true }, { id: { in: sessions.map((s) => s.tableId) } }] },
        select: { id: true, label: true, isActive: true },
        orderBy: { label: 'asc' },
        take: 500,
      })
    ).map((t) => {
      const s = sessions.find((row) => row.tableId === t.id);
      return { ...t, session: s?.id, assigned: s?.waiterId === staff.id ? 'mine' : s?.waiterId ? 'other' : null };
    });
  }
  if (section === 'TABLES') return data;
  const cash = section === 'CASHIER';
  const scope = cash
    ? { status: 'COMPLETED', totalMinor: { not: null } }
    : section === 'WAITER'
      ? { tableId: { not: null }, status: { in: active } }
      : { status: { in: active } };
  const orders = await tx.order.findMany({
    where: { restaurantId, ...scope, ...(reference ? { reference } : {}) },
    orderBy: [{ createdAt: cash ? 'desc' : 'asc' }, { id: 'asc' }],
    take: 80,
    select: {
      id: true,
      reference: true,
      status: true,
      version: true,
      submissionKey: !cash,
      createdAt: true,
      startedAt: true,
      orderSource: true,
      deliveryType: true,
      tableLabel: true,
      tableId: true,
      ...(cash
        ? { currency: true, totalMinor: true }
        : {
            ...(section === 'WAITER' && !manager && { staffActorId: true }),
            notes: true,
            items: { select: { name: true, quantity: true, preparationNotes: true } },
          }),
    },
  });
  if (!cash)
    for (const o of orders) {
      o.legacy = !o.submissionKey;
      delete o.submissionKey;
    }
  if (section === 'WAITER')
    for (const o of orders) {
      o.canChange = manager || o.staffActorId === staff.id;
      delete o.staffActorId;
    }
  if (cash) {
    const sums = await tx.serviceEvent.groupBy({
      by: ['orderId'],
      where: { restaurantId, kind: 'COLLECT', orderId: { in: orders.map((o) => o.id) } },
      _sum: { amountMinor: true },
    });
    for (const o of orders) {
      o.collected = String(sums.find((s) => s.orderId === o.id)?._sum.amountMinor ?? 0);
      o.outstanding = String(BigInt(o.totalMinor.toString()) - BigInt(o.collected));
    }
  }
  if (manager && ['WAITER', 'KITCHEN', 'CASHIER'].includes(section)) {
    data.requests = await tx.serviceEvent.findMany({
      where: {
        restaurantId,
        orderId: { in: orders.map((o) => o.id) },
        kind: { in: cash ? ['CORRECTION', 'VOID'] : ['MODIFY'] },
      },
      select: { orderId: true, kind: true, reason: true },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
  }
  return { ...data, orders };
}
