-- Fixed aggregate checks shared by the pre-deployment CLI and the write gate.
-- No row values, owner IDs or customer identifiers are returned.
CREATE VIEW "TenantIntegrityCounts" AS
SELECT 'Restaurant.invalid_status' AS check_name, count(*) AS affected
FROM  "Restaurant" WHERE status NOT IN ('DEMO','ACTIVE','PAUSED','ARCHIVED') OR (status='DEMO' AND id <> 'demo-restaurant')
UNION ALL
SELECT 'Restaurant.invalid_demo' AS check_name, count(*) AS affected
FROM  "Restaurant" WHERE (slug='demo-restaurant') <> (id='demo-restaurant')
UNION ALL
SELECT 'MenuCategory.null_owner' AS check_name, count(*) AS affected
FROM "MenuCategory" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'MenuCategory.missing_restaurant' AS check_name, count(*) AS affected
FROM "MenuCategory" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'MenuItem.null_owner' AS check_name, count(*) AS affected
FROM "MenuItem" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'MenuItem.missing_restaurant' AS check_name, count(*) AS affected
FROM "MenuItem" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'GalleryCategory.null_owner' AS check_name, count(*) AS affected
FROM "GalleryCategory" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'GalleryCategory.missing_restaurant' AS check_name, count(*) AS affected
FROM "GalleryCategory" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'Photo.null_owner' AS check_name, count(*) AS affected
FROM "Photo" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'Photo.missing_restaurant' AS check_name, count(*) AS affected
FROM "Photo" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'Reservation.null_owner' AS check_name, count(*) AS affected
FROM "Reservation" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'Reservation.missing_restaurant' AS check_name, count(*) AS affected
FROM "Reservation" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'Order.null_owner' AS check_name, count(*) AS affected
FROM "Order" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'Order.missing_restaurant' AS check_name, count(*) AS affected
FROM "Order" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'OrderRecipeConsumption.null_owner' AS check_name, count(*) AS affected
FROM "OrderRecipeConsumption" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'OrderRecipeConsumption.missing_restaurant' AS check_name, count(*) AS affected
FROM "OrderRecipeConsumption" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'OrderItem.null_owner' AS check_name, count(*) AS affected
FROM "OrderItem" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'OrderItem.missing_restaurant' AS check_name, count(*) AS affected
FROM "OrderItem" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'RestaurantUser.null_owner' AS check_name, count(*) AS affected
FROM "RestaurantUser" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'RestaurantUser.missing_restaurant' AS check_name, count(*) AS affected
FROM "RestaurantUser" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'RestaurantAuditLog.null_owner' AS check_name, count(*) AS affected
FROM "RestaurantAuditLog" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'RestaurantAuditLog.missing_restaurant' AS check_name, count(*) AS affected
FROM "RestaurantAuditLog" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'RestaurantSettings.null_owner' AS check_name, count(*) AS affected
FROM "RestaurantSettings" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'RestaurantSettings.missing_restaurant' AS check_name, count(*) AS affected
FROM "RestaurantSettings" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'RestaurantProfile.null_owner' AS check_name, count(*) AS affected
FROM "RestaurantProfile" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'RestaurantProfile.missing_restaurant' AS check_name, count(*) AS affected
FROM "RestaurantProfile" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'RestaurantTable.null_owner' AS check_name, count(*) AS affected
FROM "RestaurantTable" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'RestaurantTable.missing_restaurant' AS check_name, count(*) AS affected
FROM "RestaurantTable" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'InventoryItem.null_owner' AS check_name, count(*) AS affected
FROM "InventoryItem" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'InventoryItem.missing_restaurant' AS check_name, count(*) AS affected
FROM "InventoryItem" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'MenuItemIngredient.null_owner' AS check_name, count(*) AS affected
FROM "MenuItemIngredient" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'MenuItemIngredient.missing_restaurant' AS check_name, count(*) AS affected
FROM "MenuItemIngredient" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'InventoryMovement.null_owner' AS check_name, count(*) AS affected
FROM "InventoryMovement" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'InventoryMovement.missing_restaurant' AS check_name, count(*) AS affected
FROM "InventoryMovement" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'Supplier.null_owner' AS check_name, count(*) AS affected
FROM "Supplier" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'Supplier.missing_restaurant' AS check_name, count(*) AS affected
FROM "Supplier" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'PurchaseRequest.null_owner' AS check_name, count(*) AS affected
FROM "PurchaseRequest" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'PurchaseRequest.missing_restaurant' AS check_name, count(*) AS affected
FROM "PurchaseRequest" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'PurchaseRequestLine.null_owner' AS check_name, count(*) AS affected
FROM "PurchaseRequestLine" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'PurchaseRequestLine.missing_restaurant' AS check_name, count(*) AS affected
FROM "PurchaseRequestLine" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'PurchaseInvoice.null_owner' AS check_name, count(*) AS affected
FROM "PurchaseInvoice" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'PurchaseInvoice.missing_restaurant' AS check_name, count(*) AS affected
FROM "PurchaseInvoice" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'PurchaseInvoiceLine.null_owner' AS check_name, count(*) AS affected
FROM "PurchaseInvoiceLine" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'PurchaseInvoiceLine.missing_restaurant' AS check_name, count(*) AS affected
FROM "PurchaseInvoiceLine" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'PurchaseInvoicePayment.null_owner' AS check_name, count(*) AS affected
FROM "PurchaseInvoicePayment" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'PurchaseInvoicePayment.missing_restaurant' AS check_name, count(*) AS affected
FROM "PurchaseInvoicePayment" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'PaymentProviderEvent.unattributed' AS check_name, count(*) AS affected
FROM "PaymentProviderEvent" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'PaymentProviderEvent.missing_restaurant' AS check_name, count(*) AS affected
FROM "PaymentProviderEvent" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'Announcement.null_owner' AS check_name, count(*) AS affected
FROM "Announcement" WHERE "restaurantId" IS NULL
UNION ALL
SELECT 'Announcement.missing_restaurant' AS check_name, count(*) AS affected
FROM "Announcement" c LEFT JOIN "Restaurant" r ON r.id=c."restaurantId" WHERE c."restaurantId" IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'MenuItem.categoryId.orphan' AS check_name, count(*) AS affected
FROM "MenuItem" c LEFT JOIN "MenuCategory" p ON p.id=c."categoryId" WHERE c."categoryId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'MenuItem.categoryId.ownership' AS check_name, count(*) AS affected
FROM "MenuItem" c JOIN "MenuCategory" p ON p.id=c."categoryId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'Photo.categoryId.orphan' AS check_name, count(*) AS affected
FROM "Photo" c LEFT JOIN "GalleryCategory" p ON p.id=c."categoryId" WHERE c."categoryId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'Photo.categoryId.ownership' AS check_name, count(*) AS affected
FROM "Photo" c JOIN "GalleryCategory" p ON p.id=c."categoryId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'Order.tableId.orphan' AS check_name, count(*) AS affected
FROM "Order" c LEFT JOIN "RestaurantTable" p ON p.id=c."tableId" WHERE c."tableId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'Order.tableId.ownership' AS check_name, count(*) AS affected
FROM "Order" c JOIN "RestaurantTable" p ON p.id=c."tableId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'OrderRecipeConsumption.orderId.orphan' AS check_name, count(*) AS affected
FROM "OrderRecipeConsumption" c LEFT JOIN "Order" p ON p.id=c."orderId" WHERE c."orderId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'OrderRecipeConsumption.orderId.ownership' AS check_name, count(*) AS affected
FROM "OrderRecipeConsumption" c JOIN "Order" p ON p.id=c."orderId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'OrderItem.menuItemId.orphan' AS check_name, count(*) AS affected
FROM "OrderItem" c LEFT JOIN "MenuItem" p ON p.id=c."menuItemId" WHERE c."menuItemId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'OrderItem.menuItemId.ownership' AS check_name, count(*) AS affected
FROM "OrderItem" c JOIN "MenuItem" p ON p.id=c."menuItemId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'OrderItem.orderId.orphan' AS check_name, count(*) AS affected
FROM "OrderItem" c LEFT JOIN "Order" p ON p.id=c."orderId" WHERE c."orderId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'OrderItem.orderId.ownership' AS check_name, count(*) AS affected
FROM "OrderItem" c JOIN "Order" p ON p.id=c."orderId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'MenuItemIngredient.menuItemId.orphan' AS check_name, count(*) AS affected
FROM "MenuItemIngredient" c LEFT JOIN "MenuItem" p ON p.id=c."menuItemId" WHERE c."menuItemId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'MenuItemIngredient.menuItemId.ownership' AS check_name, count(*) AS affected
FROM "MenuItemIngredient" c JOIN "MenuItem" p ON p.id=c."menuItemId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'MenuItemIngredient.inventoryItemId.orphan' AS check_name, count(*) AS affected
FROM "MenuItemIngredient" c LEFT JOIN "InventoryItem" p ON p.id=c."inventoryItemId" WHERE c."inventoryItemId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'MenuItemIngredient.inventoryItemId.ownership' AS check_name, count(*) AS affected
FROM "MenuItemIngredient" c JOIN "InventoryItem" p ON p.id=c."inventoryItemId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'InventoryMovement.itemId.orphan' AS check_name, count(*) AS affected
FROM "InventoryMovement" c LEFT JOIN "InventoryItem" p ON p.id=c."itemId" WHERE c."itemId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'InventoryMovement.itemId.ownership' AS check_name, count(*) AS affected
FROM "InventoryMovement" c JOIN "InventoryItem" p ON p.id=c."itemId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseRequest.supplierId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseRequest" c LEFT JOIN "Supplier" p ON p.id=c."supplierId" WHERE c."supplierId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseRequest.supplierId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseRequest" c JOIN "Supplier" p ON p.id=c."supplierId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseRequestLine.purchaseRequestId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseRequestLine" c LEFT JOIN "PurchaseRequest" p ON p.id=c."purchaseRequestId" WHERE c."purchaseRequestId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseRequestLine.purchaseRequestId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseRequestLine" c JOIN "PurchaseRequest" p ON p.id=c."purchaseRequestId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseRequestLine.inventoryItemId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseRequestLine" c LEFT JOIN "InventoryItem" p ON p.id=c."inventoryItemId" WHERE c."inventoryItemId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseRequestLine.inventoryItemId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseRequestLine" c JOIN "InventoryItem" p ON p.id=c."inventoryItemId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseInvoice.supplierId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseInvoice" c LEFT JOIN "Supplier" p ON p.id=c."supplierId" WHERE c."supplierId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseInvoice.supplierId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseInvoice" c JOIN "Supplier" p ON p.id=c."supplierId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseInvoice.purchaseRequestId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseInvoice" c LEFT JOIN "PurchaseRequest" p ON p.id=c."purchaseRequestId" WHERE c."purchaseRequestId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseInvoice.purchaseRequestId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseInvoice" c JOIN "PurchaseRequest" p ON p.id=c."purchaseRequestId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseInvoiceLine.purchaseInvoiceId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseInvoiceLine" c LEFT JOIN "PurchaseInvoice" p ON p.id=c."purchaseInvoiceId" WHERE c."purchaseInvoiceId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseInvoiceLine.purchaseInvoiceId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseInvoiceLine" c JOIN "PurchaseInvoice" p ON p.id=c."purchaseInvoiceId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseInvoiceLine.inventoryItemId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseInvoiceLine" c LEFT JOIN "InventoryItem" p ON p.id=c."inventoryItemId" WHERE c."inventoryItemId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseInvoiceLine.inventoryItemId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseInvoiceLine" c JOIN "InventoryItem" p ON p.id=c."inventoryItemId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'PurchaseInvoicePayment.purchaseInvoiceId.orphan' AS check_name, count(*) AS affected
FROM "PurchaseInvoicePayment" c LEFT JOIN "PurchaseInvoice" p ON p.id=c."purchaseInvoiceId" WHERE c."purchaseInvoiceId" IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'PurchaseInvoicePayment.purchaseInvoiceId.ownership' AS check_name, count(*) AS affected
FROM "PurchaseInvoicePayment" c JOIN "PurchaseInvoice" p ON p.id=c."purchaseInvoiceId" WHERE c."restaurantId" IS DISTINCT FROM p."restaurantId"
UNION ALL
SELECT 'InventoryItem.sku.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "InventoryItem" WHERE "sku" IS NOT NULL GROUP BY "restaurantId", "sku" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'RestaurantTable.slug.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "RestaurantTable" WHERE "slug" IS NOT NULL GROUP BY "restaurantId", "slug" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'PurchaseRequest.reference.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "PurchaseRequest" WHERE "reference" IS NOT NULL GROUP BY "restaurantId", "reference" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'PurchaseInvoice.invoiceNumber.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "PurchaseInvoice" WHERE "invoiceNumber" IS NOT NULL GROUP BY "restaurantId", "invoiceNumber" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'RestaurantUser.email.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "RestaurantUser" WHERE "email" IS NOT NULL GROUP BY "restaurantId", "email" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'RestaurantSettings.owner.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "RestaurantSettings"  GROUP BY "restaurantId" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'RestaurantProfile.owner.duplicate_groups' AS check_name, count(*) AS affected
FROM (SELECT 1 FROM "RestaurantProfile"  GROUP BY "restaurantId" HAVING count(*)>1) duplicates
UNION ALL
SELECT 'OrderItem.corroborated_null_owner' AS check_name, count(*) AS affected
FROM  "OrderItem" c JOIN "Order" o ON o.id=c."orderId"
JOIN "MenuItem" i ON i.id=c."menuItemId" AND i."restaurantId"=o."restaurantId"
JOIN "Restaurant" r ON r.id=o."restaurantId" WHERE c."restaurantId" IS NULL
UNION ALL
SELECT 'MenuItemIngredient.corroborated_null_owner' AS check_name, count(*) AS affected
FROM  "MenuItemIngredient" c JOIN "MenuItem" m ON m.id=c."menuItemId"
JOIN "InventoryItem" i ON i.id=c."inventoryItemId" AND i."restaurantId"=m."restaurantId"
JOIN "Restaurant" r ON r.id=m."restaurantId" WHERE c."restaurantId" IS NULL;
