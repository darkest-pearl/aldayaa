// Run only inside the authorized tenant read transaction. Counts may overlap.
export async function historical(tx, r, modules, pay) {
  const counts = {};
  if (modules.has('ONLINE_ORDERING'))
    Object.assign(
      counts,
      (
        await tx.$queryRaw`SELECT
 count(*) FILTER(WHERE "totalMinor" IS NULL OR currency IS NULL)::int AS "unknownOrderAmount",
 count(*) FILTER(WHERE "taxSnapshot" IS NULL)::int AS "noTaxPolicy",
 count(*) FILTER(WHERE status='COMPLETED' AND NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='SALE' AND e."recordId"=o.id))::int AS "legacySales"
 FROM "Order" o WHERE "restaurantId"=${r}`
      )[0]
    );
  for (const [module, kind, sql] of [
    [
      'CASH_RECONCILIATION',
      'legacyCollections',
      () =>
        tx.$queryRaw`SELECT count(*)::int n FROM "ServiceEvent" s WHERE s."restaurantId"=${r} AND s.kind='COLLECT' AND (s."amountMinor" IS NULL OR s.currency IS NULL OR NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='COLLECT' AND e."recordId"=s.id))`,
    ],
    [
      'INVENTORY',
      'missingQuantity',
      () =>
        tx.$queryRaw`SELECT count(*)::int n FROM "InventoryMovement" WHERE "restaurantId"=${r} AND ("quantityMicros" IS NULL OR "beforeMicros" IS NULL OR "afterMicros" IS NULL)`,
    ],
    [
      'INVENTORY',
      'unvaluedStock',
      () =>
        tx.$queryRaw`SELECT count(*)::int n FROM "InventoryItem" i WHERE i."restaurantId"=${r} AND i."currentStock"<>0 AND NOT EXISTS(SELECT FROM "StockValue" s WHERE s."restaurantId"=${r} AND s."itemId"=i.id)`,
    ],
    [
      'INVOICE_TRACKING',
      'legacyInvoices',
      () =>
        tx.$queryRaw`SELECT count(*)::int n FROM "PurchaseInvoice" i WHERE i."restaurantId"=${r} AND i.status='RECORDED' AND (i."purchaseRequestId" IS NULL OR NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='INVOICE' AND e."recordId"=i.id))`,
    ],
    [
      'INVOICE_TRACKING',
      'legacyPayments',
      () =>
        tx.$queryRaw`SELECT count(*)::int n FROM "PurchaseInvoicePayment" i WHERE i."restaurantId"=${r} AND i.status='RECORDED' AND NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='VENDOR_PAYMENT' AND e."recordId"=i.id)`,
    ],
    [
      'PAYROLL',
      'legacyPay',
      () =>
        tx.$queryRaw`SELECT count(*)::int n FROM "PayLine" p WHERE p."restaurantId"=${r} AND (p.snapshot->'amounts' IS NULL OR NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='PAY' AND e."recordId"=p.id))`,
    ],
  ])
    if (modules.has(module) && (module !== 'PAYROLL' || pay)) counts[kind] = (await sql())[0].n;
  return counts;
}

export async function historicalCases(tx, r, modules, pay, index) {
  const rows = await tx.$queryRaw`SELECT issue, reference FROM (
 SELECT 'unknownOrderAmount' AS issue, id AS reference FROM  "Order" o WHERE "restaurantId"=${r} AND ("totalMinor" IS NULL OR currency IS NULL) AND ${modules.has('ONLINE_ORDERING')}
 UNION ALL
 SELECT 'noTaxPolicy' AS issue, id AS reference FROM  "Order" o WHERE "restaurantId"=${r} AND ("taxSnapshot" IS NULL) AND ${modules.has('ONLINE_ORDERING')}
 UNION ALL
 SELECT 'legacySales' AS issue, id AS reference FROM  "Order" o WHERE "restaurantId"=${r} AND (status='COMPLETED' AND NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='SALE' AND e."recordId"=o.id)) AND ${modules.has('ONLINE_ORDERING')}
 UNION ALL
 SELECT 'legacyCollections' AS issue, id AS reference FROM "ServiceEvent" s WHERE s."restaurantId"=${r} AND s.kind='COLLECT' AND (s."amountMinor" IS NULL OR s.currency IS NULL OR NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='COLLECT' AND e."recordId"=s.id)) AND ${modules.has('CASH_RECONCILIATION')}
 UNION ALL
 SELECT 'missingQuantity' AS issue, id AS reference FROM "InventoryMovement" WHERE "restaurantId"=${r} AND ("quantityMicros" IS NULL OR "beforeMicros" IS NULL OR "afterMicros" IS NULL) AND ${modules.has('INVENTORY')}
 UNION ALL
 SELECT 'unvaluedStock' AS issue, id AS reference FROM "InventoryItem" i WHERE i."restaurantId"=${r} AND i."currentStock"<>0 AND NOT EXISTS(SELECT FROM "StockValue" s WHERE s."restaurantId"=${r} AND s."itemId"=i.id) AND ${modules.has('INVENTORY')}
 UNION ALL
 SELECT 'legacyInvoices' AS issue, id AS reference FROM "PurchaseInvoice" i WHERE i."restaurantId"=${r} AND i.status='RECORDED' AND (i."purchaseRequestId" IS NULL OR NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='INVOICE' AND e."recordId"=i.id)) AND ${modules.has('INVOICE_TRACKING')}
 UNION ALL
 SELECT 'legacyPayments' AS issue, id AS reference FROM "PurchaseInvoicePayment" i WHERE i."restaurantId"=${r} AND i.status='RECORDED' AND NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='VENDOR_PAYMENT' AND e."recordId"=i.id) AND ${modules.has('INVOICE_TRACKING')}
 UNION ALL
 SELECT 'legacyPay' AS issue, id AS reference FROM "PayLine" p WHERE p."restaurantId"=${r} AND (p.snapshot->'amounts' IS NULL OR NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=${r} AND e.kind='PAY' AND e."recordId"=p.id)) AND ${modules.has('PAYROLL') && pay}
 ) cases ORDER BY issue,reference LIMIT 26 OFFSET ${index * 25}`;
  return { cases: rows.slice(0, 25), more: rows.length > 25 };
}
