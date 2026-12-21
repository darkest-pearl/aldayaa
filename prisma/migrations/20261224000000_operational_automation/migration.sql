BEGIN;
-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "priceCurrency" TEXT,
ADD COLUMN     "priceMinor" DECIMAL(15,0),
ADD COLUMN     "unavailableUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN     "bookingZone" TEXT NOT NULL DEFAULT 'Asia/Dubai',
ADD COLUMN     "consent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "durationMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "automaticConsumption" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "finishedAt" TIMESTAMP(3),
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "readyAt" TIMESTAMP(3),
ADD COLUMN     "recipeSnapshot" JSONB,
ADD COLUMN     "serviceSessionId" TEXT,
ADD COLUMN     "staffActorId" TEXT,
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "submissionDigest" TEXT,
ADD COLUMN     "submissionKey" TEXT,
ADD COLUMN     "totalMinor" DECIMAL(15,0),
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "preparationNotes" TEXT,
ADD COLUMN     "unitMinor" DECIMAL(15,0);

-- AlterTable
ALTER TABLE "RestaurantUser" ADD COLUMN     "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "RestaurantSettings" ADD COLUMN     "automaticConsumption" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "bookingBlocks" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "bookingCapacity" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "bookingLead" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "bookingMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'Asia/Dubai';

-- AlterTable
ALTER TABLE "RestaurantMedia" ADD COLUMN     "published" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TableSession" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "waiterId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "TableSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "actorId" TEXT,
    "orderId" TEXT,
    "kind" TEXT NOT NULL,
    "subject" TEXT,
    "reason" TEXT,
    "amountMinor" DECIMAL(15,0),
    "currency" TEXT,
    "method" TEXT,
    "submissionKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationalNotice" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "orderId" TEXT,
    "reservationId" TEXT,
    "event" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttempt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationalNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TableSession_restaurantId_closedAt_idx" ON "TableSession"("restaurantId", "closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TableSession_restaurantId_tableId_id_key" ON "TableSession"("restaurantId", "tableId", "id");

-- CreateIndex
CREATE INDEX "ServiceEvent_restaurantId_orderId_createdAt_idx" ON "ServiceEvent"("restaurantId", "orderId", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceEvent_restaurantId_createdAt_idx" ON "ServiceEvent"("restaurantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceEvent_restaurantId_submissionKey_key" ON "ServiceEvent"("restaurantId", "submissionKey");

-- CreateIndex
CREATE INDEX "OperationalNotice_restaurantId_state_nextAttempt_idx" ON "OperationalNotice"("restaurantId", "state", "nextAttempt");

-- CreateIndex
CREATE UNIQUE INDEX "OperationalNotice_restaurantId_eventKey_key" ON "OperationalNotice"("restaurantId", "eventKey");

-- CreateIndex
CREATE INDEX "Reservation_restaurantId_date_idx" ON "Reservation"("restaurantId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_restaurantId_id_key" ON "Reservation"("restaurantId", "id");

-- CreateIndex
CREATE INDEX "Order_restaurantId_status_createdAt_id_idx" ON "Order"("restaurantId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Order_restaurantId_serviceSessionId_idx" ON "Order"("restaurantId", "serviceSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_restaurantId_submissionKey_key" ON "Order"("restaurantId", "submissionKey");

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantUser_restaurantId_id_key" ON "RestaurantUser"("restaurantId", "id");

-- Existing galleries were published on upload. Only profile references publish other assets.
UPDATE "RestaurantMedia" m SET published=true FROM "Restaurant" r
WHERE m."restaurantId"=r.id AND (m.purpose='gallery' OR EXISTS (
 SELECT 1 FROM "RestaurantProfile" p WHERE p."restaurantId"=r.id AND
 CASE m.purpose WHEN 'logo' THEN p."logoUrl" WHEN 'cover' THEN p."coverUrl" WHEN 'favicon' THEN p."faviconUrl" END
 = '/api/media/'||r.slug||'/'||m.id));

CREATE TRIGGER permissions_revoke BEFORE UPDATE ON "RestaurantUser"
FOR EACH ROW WHEN (OLD.permissions IS DISTINCT FROM NEW.permissions) EXECUTE FUNCTION bump_session_version();
ALTER TABLE "RestaurantUser" ADD CHECK (permissions <@ ARRAY['WAITER','CASHIER','KITCHEN','INVENTORY','PROCUREMENT','RESERVATIONS']);
CREATE UNIQUE INDEX one_open_session ON "TableSession"("restaurantId","tableId") WHERE "closedAt" IS NULL;
ALTER TABLE "TableSession"
 ADD FOREIGN KEY ("restaurantId","tableId") REFERENCES "RestaurantTable"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","waiterId") REFERENCES "RestaurantUser"("restaurantId",id);
ALTER TABLE "Order"
 ADD FOREIGN KEY ("restaurantId","tableId","serviceSessionId") REFERENCES "TableSession"("restaurantId","tableId",id),
 ADD FOREIGN KEY ("restaurantId","staffActorId") REFERENCES "RestaurantUser"("restaurantId",id),
 ADD CHECK ("serviceSessionId" IS NULL OR "tableId" IS NOT NULL),
 ADD CHECK ("totalMinor" IS NULL OR ("totalMinor">=0 AND currency IS NOT NULL AND "submissionKey" IS NOT NULL));
ALTER TABLE "OrderItem" ADD CHECK ("unitMinor" IS NULL OR ("unitMinor">=0 AND quantity BETWEEN 1 AND 99));
ALTER TABLE "MenuItem" ADD CHECK (("priceMinor" IS NULL AND "priceCurrency" IS NULL) OR
 ("priceMinor" IS NOT NULL AND "priceMinor">=0 AND "priceCurrency" IS NOT NULL));
ALTER TABLE "ServiceEvent"
 ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id),
 ADD FOREIGN KEY ("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","orderId") REFERENCES "Order"("restaurantId",id),
 ADD CHECK (CASE WHEN kind='COLLECT' THEN
 "amountMinor" IS NOT NULL AND "amountMinor">0 AND currency IS NOT NULL AND method IS NOT NULL AND
 method IN ('CASH','EXTERNAL_TERMINAL') AND "orderId" IS NOT NULL AND "actorId" IS NOT NULL AND "submissionKey" IS NOT NULL
 ELSE "amountMinor" IS NULL END);
ALTER TABLE "OperationalNotice"
 ADD FOREIGN KEY ("restaurantId","orderId") REFERENCES "Order"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","reservationId") REFERENCES "Reservation"("restaurantId",id),
 ADD CHECK (num_nonnulls("orderId","reservationId")=1 AND locale IN ('en','ar') AND state IN ('PENDING','SIMULATED','SUPPRESSED','FAILED'));

CREATE FUNCTION preserve_ticket() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='Order' THEN
  IF OLD."totalMinor" IS NULL OR (TG_OP='UPDATE' AND
   (to_jsonb(NEW)-ARRAY['status','version','acceptedAt','startedAt','readyAt','finishedAt','notifyWhenReady']) =
   (to_jsonb(OLD)-ARRAY['status','version','acceptedAt','startedAt','readyAt','finishedAt','notifyWhenReady'])) THEN RETURN NEW; END IF;
 ELSIF TG_TABLE_NAME='OrderItem' THEN
  IF OLD."unitMinor" IS NULL OR (TG_OP='UPDATE' AND (to_jsonb(NEW)-'menuItemId')=(to_jsonb(OLD)-'menuItemId')) THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'Immutable operational evidence';
END $$;
CREATE TRIGGER preserve_total BEFORE UPDATE ON "Order" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER preserve_price BEFORE UPDATE ON "OrderItem" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER preserve_event BEFORE UPDATE OR DELETE ON "ServiceEvent" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

-- Availability is not a grant. Do not touch any package, preference or existing tenant grant.
DO $$
BEGIN
 UPDATE "CommercialModule" SET availability='AVAILABLE',dependencies=ARRAY['TABLE_QR_ORDERING'],
 description='Table and counter order entry by authorized restaurant staff.'
 WHERE key='WAITER_ASSISTED_ORDERING' AND availability='DEMO_ONLY' AND dependencies=ARRAY['MENU'];
 IF NOT FOUND THEN RAISE EXCEPTION 'Review assisted ordering catalog drift'; END IF;
END $$;
COMMIT;
