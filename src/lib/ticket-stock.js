import { blocked } from './module-policy';
export function conflict(message) {
  throw Object.assign(Error(message), { status: 409 });
}
export function evidence(tx, staff, kind, data = {}) {
  return tx.serviceEvent.create({
    data: { restaurantId: staff.restaurantId, actorId: staff.demo ? null : staff.id, kind, ...data },
  });
}
export function units(value) {
  // Tolerate only binary tails from historical Float arithmetic, never round a seventh decimal.
  const scaled = Math.round(value * 1000000) / 1000000;
  const raw = String(Math.abs(value - scaled) <= Number.EPSILON * Math.abs(value) * 2 ? scaled : value);
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(raw)) conflict('Review ingredient precision');
  const [a, b = ''] = raw.split('.');
  return BigInt(a + b.padEnd(6, '0'));
}
export function stock(value) {
  const result = Number(value) / 1000000;
  if (units(result) !== value) conflict('Review stock precision');
  return result;
}
export async function snapshot(tx, restaurantId, lines) {
  const quantities = new Map(lines.map((line) => [line.itemId, line.quantity]));
  const ingredients = await tx.menuItemIngredient.findMany({
    where: { restaurantId, menuItemId: { in: [...quantities.keys()] } },
    select: { menuItemId: true, inventoryItemId: true, quantity: true, unit: true },
    take: 2001,
  });
  if (ingredients.length > 2000) conflict('Recipe exceeds ticket limits');
  const totals = new Map();
  for (const item of ingredients) {
    const id = item.inventoryItemId,
      previous = totals.get(id);
    if (previous && previous.unit !== item.unit) conflict('Conflicting recipe units');
    const need = units(item.quantity) * BigInt(quantities.get(item.menuItemId));
    if (!need) conflict('Empty ingredient');
    totals.set(id, { id, unit: item.unit, micros: String(BigInt(previous?.micros || 0) + need) });
  }
  return [...totals.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}
export async function lockedTicket(tx, restaurantId, id) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE "restaurantId"=${restaurantId} AND id=${id} FOR UPDATE`;
  return tx.order.findFirstOrThrow({ where: { id, restaurantId } });
}
// Caller holds the ticket lock. A single APPLIED row arbitrates manual and automatic paths.
export async function consume(tx, staff, order, mode, reason) {
  const { restaurantId, id: orderId } = order;
  const where = { restaurantId, orderId };
  if (staff.restaurantId !== restaurantId) throw blocked();
  const entries = await tx.orderRecipeConsumption.findMany({ where });
  const prior = entries.find((e) => e.status === 'APPLIED');
  const reverse = mode === 'RETURN';
  if (reverse) {
    if (
      order.status !== 'CANCELLED' ||
      !prior ||
      entries.some((e) => e.status === 'RETURNED') ||
      !reason ||
      !(await tx.serviceEvent.findFirst({ where: { ...where, kind: 'CONSUMED' } }))
    )
      conflict('No reversible stock');
  } else if (prior) {
    if (mode === 'AUTO') return {};
    conflict('Stock already accounted for');
  } else if (order.status === 'CANCELLED') conflict('Order cancelled');
  const lines = order.recipeSnapshot;
  if (!lines?.length) {
    if (mode === 'AUTO') return {};
    conflict('No snapshotted ingredients');
  }
  const pending = [];
  for (const line of lines) {
    const [item] =
      await tx.$queryRaw`SELECT id,unit,"currentStock","isActive" FROM "InventoryItem" WHERE "restaurantId"=${restaurantId} AND id=${line.id} FOR UPDATE`;
    let need = BigInt(line.micros);
    if (reverse) {
      const used = await tx.inventoryMovement.aggregate({
        where: { restaurantId, orderId, itemId: line.id, disposition: 'REUSE' },
        _sum: { quantityMicros: true },
      });
      need -= BigInt(String(used._sum.quantityMicros ?? 0));
      if (need < 0n) conflict('Review returns');
      if (!need) continue;
    }
    if (!item?.isActive || line.unit !== item.unit || (!reverse && units(item.currentStock) < need)) {
      await evidence(tx, staff, 'SHORTAGE', { orderId, subject: line.id });
      if (mode === 'AUTO' && reason && ['OWNER', 'MANAGER'].includes(staff.role) && !staff.demo) {
        await tx.orderRecipeConsumption.create({
          data: { ...where, status: 'APPLIED', notes: 'Bypassed with approval' },
        });
        await evidence(tx, staff, 'OVERRIDE', { orderId, reason });
        return {};
      }
      return { shortage: true };
    }
    pending.push({
      itemId: line.id,
      quantity: stock(need),
      currentStock: stock(units(item.currentStock) + (reverse ? need : -need)),
    });
  }
  const appliedConsumption = await tx.orderRecipeConsumption.create({
    data: {
      ...where,
      status: reverse ? 'RETURNED' : 'APPLIED',
      notes: reason || mode,
      appliedByAdminId: staff.id,
      appliedByAdminEmail: staff.email,
    },
  });
  const updatedItems = [],
    movements = [];
  for (const p of pending) {
    updatedItems.push(
      await tx.inventoryItem.update({
        where: { restaurantId, id: p.itemId },
        data: { currentStock: p.currentStock },
      })
    );
    movements.push(
      await tx.inventoryMovement.create({
        data: {
          restaurantId,
          itemId: p.itemId,
          type: reverse ? 'STOCK_IN' : 'STOCK_OUT',
          quantity: p.quantity,
          orderId,
          quantityMicros: String(units(p.quantity)),
          disposition: reverse ? 'REUSE' : 'CONSUME',
          afterMicros: String(units(p.currentStock)),
          beforeMicros: String(units(p.currentStock) + (reverse ? -1n : 1n) * units(p.quantity)),
          source: reverse ? 'RECIPE_RETURN' : 'ORDER_RECIPE_CONSUMPTION',
          reason: order.reference,
          createdByAdminId: staff.id,
          createdByAdminEmail: staff.email,
        },
      })
    );
  }
  await evidence(tx, staff, reverse ? 'RETURNED' : 'CONSUMED', { orderId, reason: reason || mode });
  return { order, consumption: { lines }, appliedConsumption, movements, updatedItems };
}

// Exact tickets store aggregate quantities, independent of today's recipe.
export function previewSnapshot(order, inventory) {
  const lines = order.recipeSnapshot.map((line) => {
    const item = inventory.get(line.id);
    return {
      inventoryItemId: line.id,
      inventoryItemName: item?.name,
      unit: line.unit,
      currentStock: item?.currentStock ?? null,
      totalRequiredQuantity: stock(BigInt(line.micros)),
      menuItemName: order.reference,
      aggregate: true,
      stockStatusLabel: !item?.isActive || item.unit !== line.unit ? 'Check unit or stock item' : null,
    };
  });
  return {
    reference: order.reference,
    lines,
    missingMappings: [],
    hasMissingMappings: false,
    totalLines: lines.length,
  };
}
