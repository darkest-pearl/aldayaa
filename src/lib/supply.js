import { credited } from './receipt-allocation.js';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { blocked } from './module-policy';
import { minor, bounded } from './money';
import { conflict, evidence, units, stock, lockedTicket } from './ticket-stock';
const id = z.string().trim().min(1).max(100),
  reason = z.string().trim().min(3).max(300),
  submissionKey = z.uuid(),
  qty = z.string().regex(/^\d{1,9}(\.\d{1,6})?$/),
  amount = z.string().max(24),
  currency = z.string().length(3);
const stockSchema = z.strictObject({
  op: z.enum(['COUNT', 'WASTE', 'SPOILAGE', 'DAMAGE', 'REUSE', 'ADD', 'REMOVE']),
  id,
  quantity: qty,
  reason,
  submissionKey,
  orderId: id.optional(),
});
const purchasing = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('PREFER'), id, supplierId: id.nullable() }),
  z.strictObject({ op: z.literal('LIMIT'), currency, amount }),
  z.strictObject({ op: z.literal('DRAFT'), id, quantity: qty }),
  z.strictObject({ op: z.enum(['REQUESTED', 'ORDERED']), id }),
  z.strictObject({
    op: z.literal('APPROVED'),
    id,
    currency,
    prices: z.array(z.strictObject({ id, amount })).min(1).max(100),
  }),
  z.strictObject({ op: z.enum(['CANCELLED', 'CLOSED']), id, reason }),
  z.strictObject({
    op: z.literal('RECEIVE'),
    id,
    lineId: id,
    quantity: qty,
    damaged: qty,
    submissionKey,
    reason: reason.optional(),
  }),
]);
const digits = (value) => BigInt(value?.toString() ?? 0);
async function lockedItem(tx, restaurantId, id) {
  const [item] =
    await tx.$queryRaw`SELECT * FROM "InventoryItem" WHERE "restaurantId"=${restaurantId} AND id=${id} FOR UPDATE`;
  if (!item?.isActive) conflict('Inactive or missing item');
  return item;
}
async function adjust(tx, staff, item, delta, disposition, reason, submissionKey, orderId) {
  const { restaurantId } = staff,
    before = units(item.currentStock),
    after = before + delta;
  if (after < 0n) conflict('Insufficient stock');
  const change = delta < 0n ? -delta : delta;
  const updated = await tx.inventoryItem.update({
    where: { restaurantId, id: item.id },
    data: { currentStock: stock(after) },
  });
  const movement = await tx.inventoryMovement.create({
    data: {
      restaurantId,
      itemId: item.id,
      quantity: stock(change),
      type: delta < 0n ? 'STOCK_OUT' : 'STOCK_IN',
      source: disposition === 'RECEIPT' ? 'PURCHASE_REQUEST_RECEIVE' : 'CONTROL',
      reason,
      disposition,
      orderId,
      submissionKey,
      quantityMicros: String(change),
      beforeMicros: String(before),
      afterMicros: String(after),
      createdByAdminId: staff.id,
      createdByAdminEmail: staff.email,
    },
  });
  return { updated, movement };
}
async function control(tx, staff, manager, modules, b) {
  const { restaurantId } = staff,
    { id, op, reason, submissionKey, orderId } = b;
  const value = units(b.quantity);
  if ((op === 'REUSE') !== !!orderId || (!manager && !['WASTE', 'SPOILAGE', 'DAMAGE'].includes(op)))
    throw blocked();
  if (!value && op !== 'COUNT') conflict('Positive quantity required');
  if (orderId && !modules.has('RECIPE_CONSUMPTION')) throw blocked();
  const order = orderId ? await lockedTicket(tx, restaurantId, orderId) : null;
  const item = await lockedItem(tx, restaurantId, id);
  const prior = await tx.inventoryMovement.findFirst({ where: { restaurantId, submissionKey } });
  if (prior) {
    if (
      prior.itemId !== id ||
      prior.createdByAdminId !== staff.id ||
      prior.orderId !== (orderId ?? null) ||
      prior.reason !== reason ||
      prior.disposition !== op ||
      digits(op === 'COUNT' ? prior.afterMicros : prior.quantityMicros) !== value
    )
      conflict('Key reused');
    return;
  }
  if (order) {
    const line = order.recipeSnapshot?.find((x) => x.id === id);
    if (
      order.status !== 'CANCELLED' ||
      !line ||
      line.unit !== item.unit ||
      !(await tx.serviceEvent.findFirst({ where: { restaurantId, orderId, kind: 'CONSUMED' } })) ||
      (await tx.orderRecipeConsumption.findFirst({ where: { restaurantId, orderId, status: 'RETURNED' } }))
    )
      conflict('No reversible stock');
    const returned = await tx.inventoryMovement.aggregate({
      where: { restaurantId, orderId, itemId: id, disposition: 'REUSE' },
      _sum: { quantityMicros: true },
    });
    if (digits(returned._sum.quantityMicros) + value > BigInt(line.micros)) conflict('Exceeds consumption');
  }
  const delta = op === 'COUNT' ? value - units(item.currentStock) : ['REUSE', 'ADD'].includes(op) ? value : -value;
  await adjust(tx, staff, item, delta, op, reason, submissionKey, orderId);
}
async function lockedRequest(tx, restaurantId, id) {
  await tx.$queryRaw`SELECT id FROM "PurchaseRequest" WHERE "restaurantId"=${restaurantId} AND id=${id} FOR UPDATE`;
  const req = await tx.purchaseRequest.findFirstOrThrow({
    where: { restaurantId, id },
    include: { lines: { take: 101, orderBy: [{ inventoryItemId: 'asc' }, { id: 'asc' }] } },
  });
  if (req.lines.some((x) => x.restaurantId !== restaurantId) || !req.lines.length || req.lines.length > 100)
    conflict('Review request lines');
  return req;
}
async function receive(tx, staff, r, b) {
  const { restaurantId, id: requestId } = r,
    { submissionKey, lineId, reason } = b;
  const received = units(b.quantity),
    damaged = units(b.damaged);
  const prior = await tx.goodsReceipt.findFirst({ where: { restaurantId, submissionKey } });
  if (prior) {
    if (
      prior.lineId !== lineId ||
      prior.requestId !== requestId ||
      prior.actorId !== staff.id ||
      digits(prior.received) !== received ||
      digits(prior.damaged) !== damaged ||
      prior.reason !== (reason ?? null)
    )
      conflict('Key reused');
    return;
  }
  const line = r.lines.find((x) => x.id === lineId);
  if (
    !['ORDERED', 'PARTIAL'].includes(r.status) ||
    !line?.orderedMicros ||
    !r.currency ||
    received + damaged === 0n ||
    (damaged && !reason)
  )
    conflict('Check delivery');
  const total = digits(line.receivedMicros) + received;
  if (total + damaged > digits(line.orderedMicros)) conflict('Excess receipt');
  const item = await lockedItem(tx, restaurantId, line.inventoryItemId);
  if (item.unit !== line.unit) conflict('Review units');
  const receipt = await tx.goodsReceipt.create({
    data: {
      restaurantId,
      requestId,
      lineId,
      submissionKey,
      actorId: staff.id,
      reason,
      received: String(received),
      damaged: String(damaged),
    },
  });
  const result = received ? await adjust(tx, staff, item, received, 'RECEIPT', receipt.id, submissionKey) : null;
  await tx.purchaseRequestLine.update({
    where: { restaurantId, id: lineId },
    data: { receivedMicros: String(total) },
  });
  line.receivedMicros = String(total);
  const status = r.lines.every((x) => x.orderedMicros && digits(x.orderedMicros) === digits(x.receivedMicros))
    ? 'RECEIVED'
    : 'PARTIAL';
  await tx.purchaseRequest.update({ where: { restaurantId, id: requestId }, data: { status } });
  r.status = status;
  return result;
}
export async function receiveAll(tx, staff, id) {
  const { restaurantId } = staff,
    r = await lockedRequest(tx, restaurantId, id),
    movements = [],
    updatedItems = [];
  if (!['ORDERED', 'PARTIAL'].includes(r.status)) conflict('Approval and order required');
  for (const line of r.lines) {
    const rest = digits(line.orderedMicros) - digits(line.receivedMicros);
    if (!rest) continue;
    const { updated, movement } = await receive(tx, staff, r, {
      lineId: line.id,
      quantity: String(stock(rest)),
      damaged: '0',
      submissionKey: randomUUID(),
    });
    movements.push(movement);
    updatedItems.push(updated);
  }
  if (!movements.length) conflict('Review historical request');
  const receivedPurchaseRequest = await tx.purchaseRequest.findFirstOrThrow({
    where: { restaurantId, id },
    include: { lines: true, supplier: true },
  });
  return { receivedPurchaseRequest, movements, updatedItems };
}
async function replenishment(tx, restaurantId, items) {
  if (!items.length) return;
  const sums = await tx.$queryRaw`SELECT l."inventoryItemId" id,
 sum(coalesce(l."orderedMicros",l.quantity::numeric*1000000)-l."receivedMicros")::text pending,
 bool_or(l.unit<>i.unit OR (l."orderedMicros" IS NULL AND l.quantity::numeric*1000000<>trunc(l.quantity::numeric*1000000))) review
 FROM "PurchaseRequestLine" l JOIN "PurchaseRequest" r ON r.id=l."purchaseRequestId" AND r."restaurantId"=l."restaurantId"
 JOIN "InventoryItem" i ON i.id=l."inventoryItemId" AND i."restaurantId"=l."restaurantId"
 WHERE r."restaurantId"=${restaurantId} AND l."inventoryItemId"=ANY(${items.map((i) => i.id)}::text[])
 AND r.status NOT IN ('RECEIVED','CANCELLED','CLOSED') GROUP BY l."inventoryItemId"`;
  for (const i of items) {
    const row = sums.find((x) => x.id === i.id);
    try {
      if (row?.review) throw Error();
      const held = BigInt((row?.pending || '0').replace(/\.0+$/, '')),
        level = units(i.reorderLevel ?? 0),
        current = units(i.currentStock);
      i.pending = stock(held);
      const gap = 2n * level - current - held;
      i.suggested = current <= level && gap > 0n ? stock(gap) : 0;
    } catch {
      i.review = true;
    }
  }
}
export async function supplyAction(tx, staff, manager, m, section, input) {
  if (section === 'STOCK') return control(tx, staff, manager, m, stockSchema.parse(input));
  const b = purchasing.parse(input),
    { restaurantId } = staff,
    { id, op } = b;
  if (op === 'LIMIT') {
    if (staff.role !== 'OWNER') throw blocked();
    const amount = String(minor(b.amount, b.currency));
    await tx.restaurantSettings.update({
      where: { restaurantId },
      data: { approvalCurrency: b.currency, approvalMinor: amount },
    });
    await evidence(tx, staff, 'LIMIT', { currency: b.currency, subject: amount });
    return;
  }
  if (op === 'DRAFT' || op === 'PREFER') {
    const item = await lockedItem(tx, restaurantId, id);
    if (op === 'PREFER') {
      if (!manager) throw blocked();
      if (b.supplierId)
        await tx.supplier.findFirstOrThrow({ where: { restaurantId, id: b.supplierId, isActive: true } });
      await tx.inventoryItem.update({ where: { restaurantId, id }, data: { preferredSupplierId: b.supplierId } });
      await evidence(tx, staff, 'PREFER', { subject: id, reason: b.supplierId });
      return;
    }
    await replenishment(tx, restaurantId, [item]);
    if (!item.suggested || units(item.suggested) !== units(b.quantity)) conflict('Refresh suggestion');
    await tx.purchaseRequest.create({
      data: {
        restaurantId,
        reference: 'PR-' + randomUUID(),
        createdByAdminId: staff.id,
        createdByAdminEmail: staff.email,
        supplierId: item.preferredSupplierId,
        lines: {
          create: {
            inventoryItemId: id,
            itemName: item.name,
            unit: item.unit,
            quantity: item.suggested,
            orderedMicros: String(units(item.suggested)),
          },
        },
      },
    });
    return;
  }
  const req = await lockedRequest(tx, restaurantId, id);
  if (op === 'RECEIVE') return receive(tx, staff, req, b);
  const allowed = {
    REQUESTED: ['DRAFT'],
    APPROVED: ['REQUESTED'],
    ORDERED: ['APPROVED'],
    CANCELLED: ['DRAFT', 'REQUESTED', 'APPROVED', 'ORDERED'],
    CLOSED: ['PARTIAL'],
  };
  if (!allowed[op].includes(req.status)) conflict('Invalid purchase transition');
  if (op !== 'REQUESTED' && !manager) throw blocked();
  if (op === 'APPROVED') {
    const [settings] =
      await tx.$queryRaw`SELECT "approvalCurrency","approvalMinor" FROM "RestaurantSettings" WHERE "restaurantId"=${restaurantId} FOR SHARE`;
    if (req.lines.length !== b.prices.length) conflict('Check prices');
    let total = 0n;
    for (const line of req.lines) {
      const price = b.prices.find((x) => x.id === line.id);
      if (!price) conflict('Missing price');
      const cost = minor(price.amount, b.currency, true),
        quantity = units(line.quantity);
      if (!quantity || (quantity * cost) % 1000000n) conflict('Check line precision');
      total = bounded(total + (cost * quantity) / 1000000n);
      await tx.purchaseRequestLine.update({
        where: { restaurantId, id: line.id },
        data: { unitMinor: String(cost), orderedMicros: String(quantity) },
      });
    }
    if (
      staff.role !== 'OWNER' &&
      (settings?.approvalCurrency !== b.currency || total > digits(settings.approvalMinor))
    )
      throw blocked();
  }
  if (op === 'ORDERED') {
    if (!req.currency || req.lines.some((x) => !x.unitMinor || !x.orderedMicros)) conflict('Approval required');
    if (req.supplierId)
      await tx.supplier.findFirstOrThrow({ where: { restaurantId, id: req.supplierId, isActive: true } });
  }
  await tx.purchaseRequest.update({
    where: { restaurantId, id },
    data: { status: op, ...(op === 'APPROVED' && { currency: b.currency }) },
  });
  await evidence(tx, staff, 'PURCHASE_' + op, { subject: id, reason: b.reason });
}

function match(req,credits) {
  const exceptions = new Set(),
    lines = req.lines;
  for (const l of lines) {
    l.invoiced = '0';
    l.differences = [];
  }
  for (const inv of req.purchaseInvoices) {
    if (inv.supplierId !== req.supplierId || inv.currency !== req.currency) exceptions.add('Supplier or currency');
    if (inv.lines.length > 100 || inv.payments.length > 100) {
      exceptions.add('Review invoice size');
      continue;
    }
    try {
      let due = minor(inv.totalAmount, inv.currency);
      for (const p of inv.payments) {
        if (p.currency !== inv.currency) throw Error();
        due -= minor(p.amount, inv.currency);
      }
      inv.due = String(due-(credits.get(inv.id)||0n));
      for (const x of inv.lines) {
        const candidates = lines.filter((l) => l.inventoryItemId === x.inventoryItemId && l.unit === x.unit);
        if (candidates.length !== 1) {
          exceptions.add('Unmatched line');
          continue;
        }
        const l = candidates[0];
        l.invoiced = String(BigInt(l.invoiced) + units(x.quantity));
        if (req.currency === inv.currency && l.unitMinor != null) {
          const variance = minor(x.unitCost, inv.currency) - digits(l.unitMinor);
          if (variance) {
            l.differences.push(String(variance));
            exceptions.add('Price difference');
          }
        } else exceptions.add('Review price');
      }
    } catch {
      exceptions.add('Review precision');
    }
    delete inv.lines;
    delete inv.payments;
  }
  for(const l of lines)l.uninvoiced=l.receivedMicros==null?null:String(digits(l.receivedMicros)-BigInt(l.invoiced))
  for (const l of lines)
    if (l.orderedMicros && digits(l.receivedMicros) !== BigInt(l.invoiced)) exceptions.add('Receipt mismatch');
  if (req.purchaseInvoices.length > 20) exceptions.add('Review invoice size');
  req.exceptions = [...exceptions];
}
export async function supplyBoard(tx, staff, manager, modules, section, skip, q, requestSkip) {
  const { restaurantId } = staff,
    where = { restaurantId },
    owner = staff.role === 'OWNER';
  const items = await tx.inventoryItem.findMany({
    where: { restaurantId, isActive: true, name: { contains: q, mode: 'insensitive' } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      unit: true,
      currentStock: true,
      reorderLevel: true,
      ...(section === 'PROCUREMENT' && { preferredSupplierId: true }),
    },
    skip,
    take: 21,
  });
  const more = items.length > 20;
  items.splice(20);
  if (section === 'STOCK') {
    const since = new Date(Date.now() - 30 * 86400000);
    const report = await tx.$queryRaw`SELECT i.name,i.unit,coalesce(m.disposition,m.type) kind,i.id,count(*)::int n,
 sum(coalesce(m."afterMicros"-m."beforeMicros",CASE WHEN m.type='STOCK_OUT' THEN -1 ELSE 1 END * m.quantity::numeric*1000000))::text delta
 FROM "InventoryMovement" m JOIN "InventoryItem" i ON i."restaurantId"=m."restaurantId" AND i.id=m."itemId"
 WHERE m."restaurantId"=${restaurantId} AND m."itemId"=ANY(${items.map((i) => i.id)}::text[]) AND m."createdAt">=${since}
 GROUP BY i.id,3 ORDER BY i.name,3 LIMIT 240`;
    const counts = await tx.inventoryMovement.findMany({
      where: { restaurantId, itemId: { in: items.map((i) => i.id) }, disposition: 'COUNT' },
      orderBy: { createdAt: 'desc' },
      select: { itemId: true, afterMicros: true, beforeMicros: true, reason: true, createdAt: true },
      take: 50,
    });
    return { items, more, report, counts, manager, recipes: modules.has('RECIPE_CONSUMPTION') };
  }
  await replenishment(tx, restaurantId, items);
  const financial = manager && modules.has('INVOICE_TRACKING');
  const history = financial
    ? await tx.$queryRaw`SELECT DISTINCT ON (l."inventoryItemId") l."inventoryItemId" id,l."unitCost",l.unit,p.currency,p."invoiceDate",p."supplierId"
 FROM "PurchaseInvoiceLine" l JOIN "PurchaseInvoice" p ON p."restaurantId"=l."restaurantId" AND p.id=l."purchaseInvoiceId"
 WHERE l."restaurantId"=${restaurantId} AND l."inventoryItemId"=ANY(${items.map((i) => i.id)}::text[]) AND p.status='RECORDED'
 ORDER BY l."inventoryItemId",p."invoiceDate" DESC,l.id`
    : [];
  const requests = await tx.purchaseRequest.findMany({
    where,
    skip: requestSkip,
    take: 11,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      reference: true,
      status: true,
      currency: true,
      supplierId: true,
      lines: {
        take: 101,
        orderBy: { id: 'asc' },
        select: {
          id: true,
          itemName: true,
          inventoryItemId: true,
          unit: true,
          quantity: true,
          orderedMicros: true,
          receivedMicros: true,
          ...(manager && { unitMinor: true }),
        },
      },
      ...(financial && {
        purchaseInvoices: {
          where: { status: 'RECORDED' },
          take: 21,
          select: {
            id:true, invoiceNumber: true,
            supplierId: true,
            currency: true,
            totalAmount: true,
            lines: { take: 101, select: { inventoryItemId: true, unit: true, quantity: true, unitCost: true } },
            payments: { take: 101, where: { status: 'RECORDED' }, select: { amount: true, currency: true } },
          },
        },
      }),
    },
  });
  const moreRequests = requests.length > 10;
  requests.splice(10);
  if (financial) {
    const credits=await credited(tx,restaurantId,requests.flatMap(r=>r.purchaseInvoices.map(x=>x.id)))
    for (const r of requests) match(r,credits);
  }
  const receipts = await tx.goodsReceipt.findMany({
    where: { restaurantId, requestId: { in: requests.map((r) => r.id) } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const suppliers = await tx.supplier.findMany({
    where: { restaurantId, isActive: true },
    select: { name: true, id: true },
    take: 100,
    orderBy: { name: 'asc' },
  });
  const limit = manager
    ? await tx.restaurantSettings.findUnique({ where, select: { approvalMinor: true, approvalCurrency: true } })
    : null;
  return { items, more, history, requests, moreRequests, receipts, suppliers, manager, owner, limit };
}
