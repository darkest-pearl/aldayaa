import { drawer } from './drawer';
import { supplyBoard } from './supply';
import { noticeBoard } from './notice-management';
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
  const collections =
    await tx.$queryRaw`SELECT currency,method,sum(net)::text AS net FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND "createdAt">=${since} GROUP BY 1,2 LIMIT 50`;
  return { tickets, collections, events, inventory, bookings, historical, menuReview };
}
export async function board(tx, staff, modules, section, params) {
  const reference = params.get('reference')?.slice(0, 100),
    q = (params.get('q') || '').slice(0, 80);
  const offset = (key, limit) => Math.min(10000, Math.max(0, parseInt(params.get(key), 10) || 0)) * limit;
  const poll = params.get('poll') === '1' && ['WAITER', 'CASHIER'].includes(section);
  const { restaurantId, role, permissions } = staff;
  if (!sectionsFor(modules, role, permissions).includes(section)) throw blocked();
  const manager = ['OWNER', 'MANAGER'].includes(role),
    where = { restaurantId };
  if (section === 'DRAWER') return drawer(tx, staff, manager, offset('page', 15));
  if (['STOCK', 'PROCUREMENT'].includes(section))
    return supplyBoard(tx, staff, manager, modules, section, offset('page', 20), q, offset('requests', 10));
  if (['NOTICES', 'BULLETIN'].includes(section))
    return noticeBoard(tx, staff, modules, section, offset('page', 25));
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
    !poll &&
    (section === 'MENU' ||
      section === 'WAITER' ||
      (section === 'CASHIER' && modules.has('WAITER_ASSISTED_ORDERING')))
  ) {
    const menu = await tx.menuItem.findMany({
      where: {
        restaurantId,
        name: { contains: (params.get('dish') || '').slice(0, 80), mode: 'insensitive' },
        ...(section !== 'MENU' && {
          isAvailable: true,
          OR: [{ unavailableUntil: null }, { unavailableUntil: { lte: new Date() } }],
        }),
      },
      select: {
        id: true,
        name: true,
        isAvailable: true,
        unavailableUntil: true,
        ...(section !== 'WAITER' && { price: true }),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: offset('dishes', 40),
      take: 41,
    });
    data.moreMenu = menu.length > 40;
    data.menu = menu.slice(0, 40);
    if (section === 'MENU') {
      if (recipes)
        data.warnings =
          await tx.$queryRaw`SELECT DISTINCT r."menuItemId" FROM "MenuItemIngredient" r JOIN "InventoryItem" i ON i.id=r."inventoryItemId" AND i."restaurantId"=r."restaurantId"
 WHERE r."restaurantId"=${restaurantId} AND r."menuItemId"=ANY(${data.menu.map((m) => m.id)}::text[]) AND (NOT i."isActive" OR i.unit<>r.unit OR i."currentStock"<r.quantity OR i."currentStock"<=i."reorderLevel") LIMIT 300`;
      return data;
    }
  }
  if (!poll && (section === 'WAITER' || section === 'TABLES')) {
    const tables = await tx.$queryRaw`SELECT t.id,t.label,t."isActive",s.id AS session,
 CASE WHEN s."waiterId"=${staff.id} THEN 'mine' WHEN s."waiterId" IS NOT NULL THEN 'other' END assigned
 FROM "RestaurantTable" t LEFT JOIN "TableSession" s ON s."restaurantId"=t."restaurantId" AND s."tableId"=t.id AND s."closedAt" IS NULL
 WHERE t."restaurantId"=${restaurantId} AND (t."isActive" OR s.id IS NOT NULL) AND t.label ILIKE ${'%' + (params.get('table') || '').slice(0, 80) + '%'}
 ORDER BY t.label,t.id LIMIT 41 OFFSET ${offset('tables', 40)}`;
    data.tables = tables.slice(0, 40);
    data.moreTables = tables.length > 40;
  }
  if (section === 'TABLES') return data;
  const cash = section === 'CASHIER';
  const scope = cash
    ? { status: 'COMPLETED', totalMinor: { not: null } }
    : section === 'WAITER'
      ? { tableId: params.get('tableId') || { not: null }, status: { in: active } }
      : { status: { in: active } };
  const orders = await tx.order.findMany({
    where: { restaurantId, ...scope, ...(reference ? { reference } : {}) },
    orderBy: [{ createdAt: cash ? 'desc' : 'asc' }, { id: 'asc' }],
    skip: offset('page', 40),
    take: 41,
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
  data.more = orders.length > 40;
  orders.splice(40);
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
    const shift =
      modules.has('CASH_RECONCILIATION') &&
      (await tx.cashShift.findFirst({ where: { restaurantId, cashierId: staff.id, state: 'OPEN' } }));
    const rows = await tx.$queryRaw`SELECT "orderId",total,entries FROM (
      SELECT "orderId", sum(net)::text total,coalesce(jsonb_agg(jsonb_build_object('id',id,'method',method,'net',net::text) ORDER BY "createdAt") FILTER(WHERE "shiftId"=${shift?.id ?? null} AND net>0),'[]'::jsonb) entries
      FROM "NetCollection" WHERE "restaurantId"=${restaurantId} AND "orderId"=ANY(${orders.map((o) => o.id)}::text[]) GROUP BY "orderId") totals`;
    data.reconcile = modules.has('CASH_RECONCILIATION');
    data.open = shift?.register;
    for (const o of orders) {
      const sums = rows.find((c) => c.orderId === o.id);
      o.collected = sums?.total ?? '0';
      o.entries = sums?.entries ?? [];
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
