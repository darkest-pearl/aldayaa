import { ensure } from './work-time.js';
import { round } from './pay-engine.js';
const digits = (n) => BigInt(String(n));
function micros(quantity) {
  const s = String(quantity);
  ensure(/^\d+(\.\d{1,6})?$/.test(s), 'Review invoice quantity');
  const [whole, fraction = ''] = s.split('.');
  const value = BigInt(whole + fraction.padEnd(6, '0'));
  ensure(value > 0n);
  return value;
}
// Called under the tenant posting lock both at preparation and approval.
// A void releases its original allocation without editing a receipt.
export async function allocateInvoice(tx, restaurantId, d, currency, rounding) {
  const request = await tx.purchaseRequest.findFirst({
    where: { restaurantId, id: d.request, currency },
    select: { status: true, supplierId: true },
  });
  ensure(
    request &&
      ['RECEIVED', 'PARTIAL', 'PARTIALLY_RECEIVED', 'CLOSED', 'ORDERED'].includes(request.status) &&
      (!d.supplier || request.supplierId === d.supplier),
    'Check purchase request'
  );
  const rows = await tx.$queryRaw`SELECT j.id,j.kind,j.snapshot->'meta' AS meta FROM "BookJournal" j
 WHERE j."restaurantId"=${restaurantId} AND j.currency=${currency} AND j.state='POSTED' AND j.kind IN ('STOCK','INVOICE')
 AND j.snapshot#>>'{meta,request}'=${d.request}
 AND NOT EXISTS(SELECT FROM "BookJournal" v WHERE v."restaurantId"=j."restaurantId" AND v."linkId"=j.id AND v.state='POSTED' AND v.kind='VOID_INVOICE')
 ORDER BY j.day,j."postedAt",j.id LIMIT 1001`;
  ensure(rows.length <= 1000, 'Review receipt volume');
  const receipts = rows
    .filter((x) => x.kind === 'STOCK')
    .map((x) => ({ ...x, amount: digits(x.meta.stock.change), remaining: digits(x.meta.quantity) }));
  for (const { meta } of rows.filter((x) => x.kind === 'INVOICE')) {
    ensure(meta.allocations, 'Previous consolidated invoice');
    for (const part of meta.allocations) {
      const r = receipts.find((x) => x.id === part.receipt);
      ensure(r, 'Receipt missing');
      r.amount -= digits(part.cost);
      r.remaining -= digits(part.quantity);
      ensure(r.remaining >= 0n && r.amount >= 0n);
    }
  }
  const lines = await tx.purchaseInvoiceLine.findMany({
    where: { restaurantId, purchaseInvoiceId: d.invoice },
    select: { id: true, inventoryItemId: true, unit: true, quantity: true },
    orderBy: { id: 'asc' },
    take: 101,
  });
  ensure(lines.length && lines.length <= 100);
  const allocations = [];
  let cleared = 0n;
  for (const line of lines) {
    let left = micros(line.quantity);
    for (const r of receipts) {
      if (!left) break;
      if (!r.remaining || r.meta.uom !== line.unit || r.meta.stock.itemId !== line.inventoryItemId) continue;
      const n = left < r.remaining ? left : r.remaining;
      const cost = round(r.amount * n, r.remaining, rounding);
      r.amount -= cost;
      r.remaining -= n;
      left -= n;
      cleared += cost;
      allocations.push({
        invoiceLine: line.id,
        receipt: r.id,
        movement: r.meta.record,
        quantity: String(n),
        unit: line.unit,
        cost: String(cost),
        remaining: String(r.remaining),
      });
    }
    ensure(left === 0n, 'Insufficient uninvoiced receipt quantity');
  }
  return { allocations, cleared };
}

// Invoice rows serialize payment, void and credit decisions. Credits reduce the
// payable without releasing received quantities or recording a second expense.
export async function credited(tx, restaurantId, invoiceIds) {
  if (!invoiceIds.length) return new Map();
  const rows = await tx.$queryRaw`SELECT j.snapshot#>>'{meta,record}' invoice,
 sum((c.snapshot#>>'{meta,amount}')::numeric)::text amount FROM "BookJournal" j
 JOIN "BookJournal" c ON c."restaurantId"=j."restaurantId" AND c."linkId"=j.id AND c.kind='SUPPLIER_CREDIT' AND c.state='POSTED'
 WHERE j."restaurantId"=${restaurantId} AND j.kind='INVOICE' AND j.state='POSTED' AND j."sourceKey"=ANY(${invoiceIds.map((id) => 'INVOICE:' + id)}::text[]) GROUP BY 1`;
  return new Map(rows.map((x) => [x.invoice, BigInt(x.amount)]));
}

// Exact purchasing requests also enforce remaining deliveries at operational
// capture. Older manual requests have no measured receipt allocation evidence.
export async function validateReceived(tx, restaurantId, invoice) {
  const { purchaseRequestId: id, status } = invoice;
  if (!id || status !== 'RECORDED') return;
  const lines = await tx.purchaseRequestLine.findMany({
    where: { restaurantId, purchaseRequestId: id },
    select: { orderedMicros: true },
  });
  if (!lines.some((x) => x.orderedMicros != null)) return;
  const request = await tx.purchaseRequest.update({
    where: { restaurantId, id },
    data: { updatedAt: new Date() },
    select: { currency: true, supplierId: true },
  });
  ensure(
    request.currency === invoice.currency && (!invoice.supplierId || invoice.supplierId === request.supplierId),
    'Receipt mismatch'
  );
  const excess = await tx.$queryRaw`WITH received AS (
 SELECT "inventoryItemId",unit,sum("receivedMicros") quantity FROM "PurchaseRequestLine"
 WHERE "restaurantId"=${restaurantId} AND "purchaseRequestId"=${id} AND "orderedMicros" IS NOT NULL GROUP BY 1,2
 ), recorded AS (
 SELECT l."inventoryItemId",l.unit,sum(l.quantity::text::numeric*1000000) quantity FROM "PurchaseInvoice" p
 JOIN "PurchaseInvoiceLine" l ON l."restaurantId"=p."restaurantId" AND l."purchaseInvoiceId"=p.id
 WHERE p."restaurantId"=${restaurantId} AND p."purchaseRequestId"=${id} AND p.status='RECORDED' GROUP BY 1,2
 ) SELECT 1 FROM recorded i LEFT JOIN received r USING ("inventoryItemId",unit)
 WHERE r.quantity IS NULL OR i.quantity>r.quantity OR i.quantity<>trunc(i.quantity) LIMIT 1`;
  ensure(!excess.length, 'Check uninvoiced receipt quantities');
}

// Attach posted credit amounts separately so cash totals remain payments only.
export async function withCredits(db, restaurantId, rows) {
  const amounts = await credited(
    db,
    restaurantId,
    rows.map((x) => x.id)
  );
  return rows.map((row) => ({ ...row, creditedMinor: String(amounts.get(row.id) ?? 0n) }));
}

export async function withCredit(db, restaurantId, row) {
  return (await withCredits(db, restaurantId, [row]))[0];
}
