BEGIN;
-- AlterTable
ALTER TABLE "GatewayLead" ADD COLUMN     "indicativePricing" JSONB,
ADD COLUMN     "packageVersionId" TEXT,
ADD COLUMN     "requestedModules" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "CommercialModule" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "availability" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "dependencies" TEXT[],

    CONSTRAINT "CommercialModule_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CommercialPackage" (
    "id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommercialPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageVersion" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "included" TEXT[],
    "options" JSONB NOT NULL,
    "currency" TEXT NOT NULL,
    "setup" BIGINT NOT NULL,
    "monthly" BIGINT NOT NULL,
    "annual" BIGINT NOT NULL,
    "available" BOOLEAN NOT NULL,
    "published" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PackageVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleGrant" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "moduleKey" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "versionId" TEXT,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3),
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialAudit" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommercialAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommercialPackage_archived_updatedAt_idx" ON "CommercialPackage"("archived", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PackageVersion_packageId_number_key" ON "PackageVersion"("packageId", "number");

-- CreateIndex
CREATE INDEX "ModuleGrant_restaurantId_state_moduleKey_startsAt_idx" ON "ModuleGrant"("restaurantId", "state", "moduleKey", "startsAt");

-- CreateIndex
CREATE INDEX "ModuleGrant_restaurantId_createdAt_id_idx" ON "ModuleGrant"("restaurantId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ModuleGrant_moduleKey_idx" ON "ModuleGrant"("moduleKey");

-- CreateIndex
CREATE INDEX "ModuleGrant_versionId_idx" ON "ModuleGrant"("versionId");

-- CreateIndex
CREATE INDEX "CommercialAudit_restaurantId_createdAt_id_idx" ON "CommercialAudit"("restaurantId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "GatewayLead_packageVersionId_idx" ON "GatewayLead"("packageVersionId");

-- AddForeignKey
ALTER TABLE "GatewayLead" ADD CONSTRAINT "GatewayLead_packageVersionId_fkey" FOREIGN KEY ("packageVersionId") REFERENCES "PackageVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageVersion" ADD CONSTRAINT "PackageVersion_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "CommercialPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleGrant" ADD CONSTRAINT "ModuleGrant_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleGrant" ADD CONSTRAINT "ModuleGrant_moduleKey_fkey" FOREIGN KEY ("moduleKey") REFERENCES "CommercialModule"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleGrant" ADD CONSTRAINT "ModuleGrant_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PackageVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialAudit" ADD CONSTRAINT "CommercialAudit_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CommercialModule" ALTER COLUMN dependencies SET NOT NULL,
  ADD CHECK (availability IN ('AVAILABLE','DEMO_ONLY','PLANNED','RETIRED'));
ALTER TABLE "ModuleGrant" ADD CHECK (state IN ('ACTIVE','SUSPENDED','EXPIRED','REVOKED')),
  ADD CHECK (source IN ('MANUAL','TRIAL','DEMO','LEGACY')),
  ADD CHECK ((source='DEMO') = ("restaurantId"='demo-restaurant')),
  ADD CHECK (source <> 'TRIAL' OR "expiresAt" IS NOT NULL),
  ADD CHECK ("expiresAt" IS NULL OR "expiresAt" > "startsAt");
ALTER TABLE "PackageVersion" ALTER COLUMN included SET NOT NULL,
  ADD CHECK (setup >= 0 AND monthly >= 0 AND annual >= 0 AND number > 0),
  ADD CHECK (NOT published OR available);
CREATE FUNCTION commercial_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Commercial history is immutable';
END $$;
CREATE TRIGGER preserve_version BEFORE UPDATE OR DELETE ON "PackageVersion"
FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_commercial_audit BEFORE UPDATE OR DELETE ON "CommercialAudit"
FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
INSERT INTO "CommercialModule" (key,label,description,availability,required,dependencies) VALUES
('WEBSITE','Public website','Customer-facing website pages and basic restaurant presence.','AVAILABLE',true,'{}'),
('MENU','Menu','Public and admin menu management.','AVAILABLE',false,'{WEBSITE}'),
('GALLERY','Gallery','Public photo gallery and gallery admin tools.','AVAILABLE',false,'{WEBSITE}'),
('RESERVATIONS','Reservations','Public table booking and admin reservation management.','AVAILABLE',false,'{WEBSITE}'),
('ONLINE_ORDERING','Online ordering','Customer online ordering flow and order management.','AVAILABLE',false,'{MENU}'),
('ANNOUNCEMENTS','Announcements','Public announcement banner and admin announcement controls.','DEMO_ONLY',false,'{WEBSITE}'),
('CONTACT_WHATSAPP','WhatsApp contact','WhatsApp links and customer contact CTAs.','DEMO_ONLY',false,'{WEBSITE}'),
('TABLE_QR_ORDERING','Table QR ordering','Accept table orders through verified QR links.','AVAILABLE',false,'{ONLINE_ORDERING}'),
('WAITER_ASSISTED_ORDERING','Waiter-assisted ordering','Demo staff order entry.','DEMO_ONLY',false,'{MENU}'),
('KITCHEN_QUEUE','Kitchen queue','Simple active order queue for kitchen and preparation staff.','AVAILABLE',false,'{ONLINE_ORDERING}'),
('INVENTORY','Inventory','Manage stock items, adjustments and movement history.','AVAILABLE',false,'{WEBSITE}'),
('RECIPE_CONSUMPTION','Recipe consumption','Configure recipe ingredients and record manual consumption.','AVAILABLE',false,'{INVENTORY,ONLINE_ORDERING}'),
('SUPPLIER_REQUESTS','Supplier requests','Manage suppliers, requests and stock receiving.','AVAILABLE',false,'{INVENTORY}'),
('INVOICE_TRACKING','Invoice tracking','Track vendor invoices, balances and manual payments.','AVAILABLE',false,'{SUPPLIER_REQUESTS}'),
('CASH_RECONCILIATION','Cash reconciliation','Future cashier closing and cash reconciliation module.','PLANNED',false,'{}'),
('TAX_REPORTS','Tax reports','Future tax reporting and export module.','PLANNED',false,'{}'),
('INSIGHTS','Insights','View tenant operations summaries and period reports.','AVAILABLE',false,'{KITCHEN_QUEUE,RECIPE_CONSUMPTION,INVOICE_TRACKING,RESERVATIONS,TABLE_QR_ORDERING}'),
('EMPLOYEE_MANAGEMENT','Employee management','Future staff profile and employee management module.','PLANNED',false,'{}'),
('ATTENDANCE','Attendance','Future attendance and shift tracking module.','PLANNED',false,'{}'),
('PAYROLL','Payroll','Future payroll preparation module.','PLANNED',false,'{}'),
('AI_ORDERING','AI ordering','Future AI-assisted ordering module.','PLANNED',false,'{}');
COMMIT;
