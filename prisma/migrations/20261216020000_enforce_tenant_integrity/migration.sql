-- PostgreSQL 15+ supports field-specific SET NULL on composite foreign keys.
-- One transaction with writers excluded between the audit and validation.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE "Restaurant",
  "Announcement",
  "GalleryCategory",
  "InventoryItem",
  "InventoryMovement",
  "MenuCategory",
  "MenuItem",
  "MenuItemIngredient",
  "Order",
  "OrderItem",
  "OrderRecipeConsumption",
  "PaymentProviderEvent",
  "Photo",
  "PurchaseInvoice",
  "PurchaseInvoiceLine",
  "PurchaseInvoicePayment",
  "PurchaseRequest",
  "PurchaseRequestLine",
  "Reservation",
  "RestaurantAuditLog",
  "RestaurantProfile",
  "RestaurantSettings",
  "RestaurantTable",
  "RestaurantUser",
  "Supplier" IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
  IF current_setting('server_version_num')::integer < 150000 THEN
    RAISE EXCEPTION 'Tenant integrity requires PostgreSQL 15 or later';
  END IF;
  IF EXISTS (SELECT FROM "TenantIntegrityCounts"
             WHERE affected > 0 AND check_name <> 'PaymentProviderEvent.unattributed') THEN
    RAISE EXCEPTION 'Reconcile ownership before migration. Run npm run tenant:audit';
  END IF;
END $$;

ALTER TABLE "MenuCategory"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "MenuCategory_restaurantId_fkey",
  ADD CONSTRAINT "MenuCategory_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MenuItem"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "MenuItem_restaurantId_fkey",
  ADD CONSTRAINT "MenuItem_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GalleryCategory"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "GalleryCategory_restaurantId_fkey",
  ADD CONSTRAINT "GalleryCategory_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Photo"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "Photo_restaurantId_fkey",
  ADD CONSTRAINT "Photo_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "Reservation_restaurantId_fkey",
  ADD CONSTRAINT "Reservation_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "Order_restaurantId_fkey",
  ADD CONSTRAINT "Order_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrderRecipeConsumption"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "OrderRecipeConsumption_restaurantId_fkey",
  ADD CONSTRAINT "OrderRecipeConsumption_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrderItem"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "OrderItem_restaurantId_fkey",
  ADD CONSTRAINT "OrderItem_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RestaurantSettings"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "RestaurantSettings_restaurantId_fkey",
  ADD CONSTRAINT "RestaurantSettings_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RestaurantProfile"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "RestaurantProfile_restaurantId_fkey",
  ADD CONSTRAINT "RestaurantProfile_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RestaurantTable"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "RestaurantTable_restaurantId_fkey",
  ADD CONSTRAINT "RestaurantTable_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryItem"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "InventoryItem_restaurantId_fkey",
  ADD CONSTRAINT "InventoryItem_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MenuItemIngredient"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "MenuItemIngredient_restaurantId_fkey",
  ADD CONSTRAINT "MenuItemIngredient_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "InventoryMovement_restaurantId_fkey",
  ADD CONSTRAINT "InventoryMovement_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Announcement"
  ALTER COLUMN "restaurantId" SET NOT NULL,
  DROP CONSTRAINT "Announcement_restaurantId_fkey",
  ADD CONSTRAINT "Announcement_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RestaurantUser"
  DROP CONSTRAINT "RestaurantUser_restaurantId_fkey",
  ADD CONSTRAINT "RestaurantUser_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentProviderEvent"
  DROP CONSTRAINT "PaymentProviderEvent_restaurantId_fkey",
  ADD CONSTRAINT "PaymentProviderEvent_restaurantId_fkey" FOREIGN KEY ("restaurantId")
  REFERENCES "Restaurant"(id) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Parent keys also cover tenant-only lookups.
CREATE UNIQUE INDEX "GalleryCategory_restaurantId_id_key" ON "GalleryCategory" ("restaurantId", id);
CREATE UNIQUE INDEX "InventoryItem_restaurantId_id_key" ON "InventoryItem" ("restaurantId", id);
CREATE UNIQUE INDEX "MenuCategory_restaurantId_id_key" ON "MenuCategory" ("restaurantId", id);
CREATE UNIQUE INDEX "MenuItem_restaurantId_id_key" ON "MenuItem" ("restaurantId", id);
CREATE UNIQUE INDEX "Order_restaurantId_id_key" ON "Order" ("restaurantId", id);
CREATE UNIQUE INDEX "PurchaseInvoice_restaurantId_id_key" ON "PurchaseInvoice" ("restaurantId", id);
CREATE UNIQUE INDEX "PurchaseRequest_restaurantId_id_key" ON "PurchaseRequest" ("restaurantId", id);
CREATE UNIQUE INDEX "RestaurantTable_restaurantId_id_key" ON "RestaurantTable" ("restaurantId", id);
CREATE UNIQUE INDEX "Supplier_restaurantId_id_key" ON "Supplier" ("restaurantId", id);
DROP INDEX "GalleryCategory_restaurantId_idx";
DROP INDEX "InventoryItem_restaurantId_idx";
DROP INDEX "MenuCategory_restaurantId_idx";
DROP INDEX "MenuItem_restaurantId_idx";
DROP INDEX "Order_restaurantId_idx";
DROP INDEX "PurchaseInvoice_restaurantId_idx";
DROP INDEX "PurchaseRequest_restaurantId_idx";
DROP INDEX "RestaurantTable_restaurantId_idx";
DROP INDEX "Supplier_restaurantId_idx";
DROP INDEX "RestaurantProfile_restaurantId_idx";
DROP INDEX "RestaurantSettings_restaurantId_idx";
DROP INDEX "RestaurantUser_restaurantId_idx";
CREATE UNIQUE INDEX "InventoryItem_restaurantId_sku_key" ON "InventoryItem" ("restaurantId", "sku");
DROP INDEX "InventoryItem_sku_key";
CREATE UNIQUE INDEX "RestaurantTable_restaurantId_slug_key" ON "RestaurantTable" ("restaurantId", "slug");
DROP INDEX "RestaurantTable_slug_key";

-- Never cascade restaurantId updates from a related business object.
ALTER TABLE "MenuItem"
  DROP CONSTRAINT "MenuItem_categoryId_fkey",
  ADD CONSTRAINT "MenuItem_restaurantId_categoryId_fkey" FOREIGN KEY ("restaurantId", "categoryId")
  REFERENCES "MenuCategory" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "MenuItem_restaurantId_categoryId_idx" ON "MenuItem" ("restaurantId", "categoryId");
ALTER TABLE "Photo"
  DROP CONSTRAINT "Photo_categoryId_fkey",
  ADD CONSTRAINT "Photo_restaurantId_categoryId_fkey" FOREIGN KEY ("restaurantId", "categoryId")
  REFERENCES "GalleryCategory" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "Photo_restaurantId_categoryId_idx" ON "Photo" ("restaurantId", "categoryId");
ALTER TABLE "Order"
  DROP CONSTRAINT "Order_tableId_fkey",
  ADD CONSTRAINT "Order_restaurantId_tableId_fkey" FOREIGN KEY ("restaurantId", "tableId")
  REFERENCES "RestaurantTable" ("restaurantId", id) ON DELETE SET NULL ("tableId") ON UPDATE RESTRICT;
ALTER TABLE "OrderRecipeConsumption"
  DROP CONSTRAINT "OrderRecipeConsumption_orderId_fkey",
  ADD CONSTRAINT "OrderRecipeConsumption_restaurantId_orderId_fkey" FOREIGN KEY ("restaurantId", "orderId")
  REFERENCES "Order" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "OrderItem"
  DROP CONSTRAINT "OrderItem_menuItemId_fkey",
  ADD CONSTRAINT "OrderItem_restaurantId_menuItemId_fkey" FOREIGN KEY ("restaurantId", "menuItemId")
  REFERENCES "MenuItem" ("restaurantId", id) ON DELETE SET NULL ("menuItemId") ON UPDATE RESTRICT;
CREATE INDEX "OrderItem_restaurantId_menuItemId_idx" ON "OrderItem" ("restaurantId", "menuItemId");
ALTER TABLE "OrderItem"
  DROP CONSTRAINT "OrderItem_orderId_fkey",
  ADD CONSTRAINT "OrderItem_restaurantId_orderId_fkey" FOREIGN KEY ("restaurantId", "orderId")
  REFERENCES "Order" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "OrderItem_restaurantId_orderId_idx" ON "OrderItem" ("restaurantId", "orderId");
ALTER TABLE "MenuItemIngredient"
  DROP CONSTRAINT "MenuItemIngredient_menuItemId_fkey",
  ADD CONSTRAINT "MenuItemIngredient_restaurantId_menuItemId_fkey" FOREIGN KEY ("restaurantId", "menuItemId")
  REFERENCES "MenuItem" ("restaurantId", id) ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "MenuItemIngredient"
  DROP CONSTRAINT "MenuItemIngredient_inventoryItemId_fkey",
  ADD CONSTRAINT "MenuItemIngredient_restaurantId_inventoryItemId_fkey" FOREIGN KEY ("restaurantId", "inventoryItemId")
  REFERENCES "InventoryItem" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "InventoryMovement"
  DROP CONSTRAINT "InventoryMovement_itemId_fkey",
  ADD CONSTRAINT "InventoryMovement_restaurantId_itemId_fkey" FOREIGN KEY ("restaurantId", "itemId")
  REFERENCES "InventoryItem" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PurchaseRequest"
  DROP CONSTRAINT "PurchaseRequest_supplierId_fkey",
  ADD CONSTRAINT "PurchaseRequest_restaurantId_supplierId_fkey" FOREIGN KEY ("restaurantId", "supplierId")
  REFERENCES "Supplier" ("restaurantId", id) ON DELETE SET NULL ("supplierId") ON UPDATE RESTRICT;
ALTER TABLE "PurchaseRequestLine"
  DROP CONSTRAINT "PurchaseRequestLine_purchaseRequestId_fkey",
  ADD CONSTRAINT "PurchaseRequestLine_restaurantId_purchaseRequestId_fkey" FOREIGN KEY ("restaurantId", "purchaseRequestId")
  REFERENCES "PurchaseRequest" ("restaurantId", id) ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "PurchaseRequestLine"
  DROP CONSTRAINT "PurchaseRequestLine_inventoryItemId_fkey",
  ADD CONSTRAINT "PurchaseRequestLine_restaurantId_inventoryItemId_fkey" FOREIGN KEY ("restaurantId", "inventoryItemId")
  REFERENCES "InventoryItem" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PurchaseInvoice"
  DROP CONSTRAINT "PurchaseInvoice_supplierId_fkey",
  ADD CONSTRAINT "PurchaseInvoice_restaurantId_supplierId_fkey" FOREIGN KEY ("restaurantId", "supplierId")
  REFERENCES "Supplier" ("restaurantId", id) ON DELETE SET NULL ("supplierId") ON UPDATE RESTRICT;
ALTER TABLE "PurchaseInvoice"
  DROP CONSTRAINT "PurchaseInvoice_purchaseRequestId_fkey",
  ADD CONSTRAINT "PurchaseInvoice_restaurantId_purchaseRequestId_fkey" FOREIGN KEY ("restaurantId", "purchaseRequestId")
  REFERENCES "PurchaseRequest" ("restaurantId", id) ON DELETE SET NULL ("purchaseRequestId") ON UPDATE RESTRICT;
ALTER TABLE "PurchaseInvoiceLine"
  DROP CONSTRAINT "PurchaseInvoiceLine_purchaseInvoiceId_fkey",
  ADD CONSTRAINT "PurchaseInvoiceLine_restaurantId_purchaseInvoiceId_fkey" FOREIGN KEY ("restaurantId", "purchaseInvoiceId")
  REFERENCES "PurchaseInvoice" ("restaurantId", id) ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "PurchaseInvoiceLine"
  DROP CONSTRAINT "PurchaseInvoiceLine_inventoryItemId_fkey",
  ADD CONSTRAINT "PurchaseInvoiceLine_restaurantId_inventoryItemId_fkey" FOREIGN KEY ("restaurantId", "inventoryItemId")
  REFERENCES "InventoryItem" ("restaurantId", id) ON DELETE SET NULL ("inventoryItemId") ON UPDATE RESTRICT;
ALTER TABLE "PurchaseInvoicePayment"
  DROP CONSTRAINT "PurchaseInvoicePayment_purchaseInvoiceId_fkey",
  ADD CONSTRAINT "PurchaseInvoicePayment_restaurantId_purchaseInvoiceId_fkey" FOREIGN KEY ("restaurantId", "purchaseInvoiceId")
  REFERENCES "PurchaseInvoice" ("restaurantId", id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "Order_restaurantId_createdAt_id_idx" ON "Order" ("restaurantId", "createdAt", id);
CREATE INDEX "InventoryMovement_restaurantId_createdAt_id_idx" ON "InventoryMovement" ("restaurantId", "createdAt", id);
DROP INDEX "Photo_restaurantId_idx";
DROP INDEX "OrderItem_restaurantId_idx";
DROP INDEX "InventoryMovement_restaurantId_idx";
DROP INDEX "MenuItemIngredient_menuItemId_idx";
DROP INDEX "OrderRecipeConsumption_orderId_idx";
COMMIT;
