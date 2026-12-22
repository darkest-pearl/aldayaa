BEGIN;
-- AlterTable
ALTER TABLE "RestaurantSettings" ADD COLUMN     "approvalCurrency" TEXT,
ADD COLUMN     "approvalMinor" DECIMAL(15,0),
ADD COLUMN     "bulletin" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "noticePolicy" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "preferredSupplierId" TEXT;

-- AlterTable
ALTER TABLE "InventoryMovement" ADD COLUMN     "afterMicros" DECIMAL(15,0),
ADD COLUMN     "beforeMicros" DECIMAL(15,0),
ADD COLUMN     "disposition" TEXT,
ADD COLUMN     "orderId" TEXT,
ADD COLUMN     "quantityMicros" DECIMAL(15,0),
ADD COLUMN     "submissionKey" TEXT;

-- AlterTable
ALTER TABLE "PurchaseRequest" ADD COLUMN     "currency" TEXT;

-- AlterTable
ALTER TABLE "PurchaseRequestLine" ADD COLUMN     "orderedMicros" DECIMAL(15,0),
ADD COLUMN     "receivedMicros" DECIMAL(15,0) NOT NULL DEFAULT 0,
ADD COLUMN     "unitMinor" DECIMAL(15,0);

-- AlterTable
ALTER TABLE "ServiceEvent" ADD COLUMN     "deltaMinor" DECIMAL(15,0),
ADD COLUMN     "originalId" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "shiftId" TEXT;

-- AlterTable
ALTER TABLE "OperationalNotice" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'LOCAL',
ADD COLUMN     "consentId" TEXT,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "finishedAt" TIMESTAMP(3),
ADD COLUMN     "keyVersion" TEXT NOT NULL DEFAULT 'legacy',
ADD COLUMN     "lastCode" TEXT,
ADD COLUMN     "lease" TEXT,
ADD COLUMN     "leaseUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CashShift" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "cashierId" TEXT NOT NULL,
    "register" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "opening" DECIMAL(15,0) NOT NULL,
    "counted" DECIMAL(15,0),
    "expected" DECIMAL(17,0),
    "state" TEXT NOT NULL DEFAULT 'OPEN',
    "submissionKey" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approverId" TEXT,
    "reason" TEXT,

    CONSTRAINT "CashShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "received" DECIMAL(15,0) NOT NULL,
    "damaged" DECIMAL(15,0) NOT NULL,
    "reason" TEXT,
    "submissionKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeConsent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "orderId" TEXT,
    "reservationId" TEXT,
    "purpose" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "keyVersion" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "sequence" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoticeConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CashShift_restaurantId_openedAt_id_idx" ON "CashShift"("restaurantId", "openedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashShift_restaurantId_id_key" ON "CashShift"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashShift_restaurantId_submissionKey_key" ON "CashShift"("restaurantId", "submissionKey");

-- CreateIndex
CREATE INDEX "GoodsReceipt_restaurantId_requestId_lineId_idx" ON "GoodsReceipt"("restaurantId", "requestId", "lineId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_restaurantId_createdAt_id_idx" ON "GoodsReceipt"("restaurantId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_restaurantId_submissionKey_key" ON "GoodsReceipt"("restaurantId", "submissionKey");

-- CreateIndex
CREATE UNIQUE INDEX "NoticeConsent_sequence_key" ON "NoticeConsent"("sequence");

-- CreateIndex
CREATE INDEX "NoticeConsent_restaurantId_orderId_reservationId_sequence_idx" ON "NoticeConsent"("restaurantId", "orderId", "reservationId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "NoticeConsent_restaurantId_id_key" ON "NoticeConsent"("restaurantId", "id");

-- CreateIndex
CREATE INDEX "MenuItem_restaurantId_name_id_idx" ON "MenuItem"("restaurantId", "name", "id");

-- CreateIndex
CREATE INDEX "Order_restaurantId_reference_idx" ON "Order"("restaurantId", "reference");

-- CreateIndex
CREATE INDEX "RestaurantTable_restaurantId_label_id_idx" ON "RestaurantTable"("restaurantId", "label", "id");

-- CreateIndex
CREATE INDEX "InventoryItem_restaurantId_name_id_idx" ON "InventoryItem"("restaurantId", "name", "id");

-- CreateIndex
CREATE INDEX "InventoryMovement_restaurantId_orderId_itemId_idx" ON "InventoryMovement"("restaurantId", "orderId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryMovement_restaurantId_submissionKey_key" ON "InventoryMovement"("restaurantId", "submissionKey");

-- CreateIndex
CREATE INDEX "PurchaseRequest_restaurantId_createdAt_id_idx" ON "PurchaseRequest"("restaurantId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "PurchaseRequestLine_restaurantId_inventoryItemId_idx" ON "PurchaseRequestLine"("restaurantId", "inventoryItemId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequestLine_restaurantId_id_key" ON "PurchaseRequestLine"("restaurantId", "id");

-- CreateIndex
CREATE INDEX "ServiceEvent_restaurantId_shiftId_kind_idx" ON "ServiceEvent"("restaurantId", "shiftId", "kind");

-- CreateIndex
CREATE INDEX "ServiceEvent_restaurantId_originalId_idx" ON "ServiceEvent"("restaurantId", "originalId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceEvent_restaurantId_id_key" ON "ServiceEvent"("restaurantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceEvent_restaurantId_requestId_key" ON "ServiceEvent"("restaurantId", "requestId");

-- CreateIndex
CREATE INDEX "OperationalNotice_state_nextAttempt_idx" ON "OperationalNotice"("state", "nextAttempt");

-- CreateIndex
CREATE INDEX "OperationalNotice_restaurantId_createdAt_id_idx" ON "OperationalNotice"("restaurantId", "createdAt", "id");

ALTER TABLE "CashShift"
 ADD FOREIGN KEY ("restaurantId","cashierId") REFERENCES "RestaurantUser"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","approverId") REFERENCES "RestaurantUser"("restaurantId",id),
 ADD CHECK (opening>=0 AND (counted IS NULL OR counted>=0) AND currency ~ '^[A-Z]{3}$'),
 ADD CHECK ((state='OPEN' AND "submittedAt" IS NULL AND expected IS NULL AND counted IS NULL)
 OR (state IN ('SUBMITTED','APPROVED') AND "submittedAt" IS NOT NULL AND expected IS NOT NULL AND counted IS NOT NULL)),
 ADD CHECK ((state='APPROVED' AND "approvedAt" IS NOT NULL AND "approverId" IS NOT NULL AND "approverId"<>"cashierId")
 OR (state<>'APPROVED' AND "approvedAt" IS NULL AND "approverId" IS NULL));
CREATE UNIQUE INDEX open_register ON "CashShift"("restaurantId",lower(register)) WHERE state='OPEN';
CREATE UNIQUE INDEX active_cashier ON "CashShift"("restaurantId","cashierId") WHERE state='OPEN';
CREATE FUNCTION shift_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.state='OPEN' AND NEW.state='SUBMITTED' AND
 (to_jsonb(NEW)-ARRAY['state','expected','counted','submittedAt'])=(to_jsonb(OLD)-ARRAY['state','expected','counted','submittedAt']))
 OR (OLD.state='SUBMITTED' AND NEW.state='APPROVED' AND
 (to_jsonb(NEW)-ARRAY['state','approvedAt','approverId','reason'])=(to_jsonb(OLD)-ARRAY['state','approvedAt','approverId','reason'])) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Closed shift or invalid transition';
END $$;
CREATE TRIGGER shift_check BEFORE UPDATE OR DELETE ON "CashShift" FOR EACH ROW EXECUTE FUNCTION shift_transition();
ALTER TABLE "ServiceEvent"
 ADD FOREIGN KEY ("restaurantId","shiftId") REFERENCES "CashShift"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","originalId") REFERENCES "ServiceEvent"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","requestId") REFERENCES "ServiceEvent"("restaurantId",id),
 ADD CHECK (kind<>'REVERSAL' OR ("requestId" IS NOT NULL AND "originalId" IS NOT NULL AND "deltaMinor" IS NOT NULL AND "deltaMinor"<0)),
 ADD CHECK (kind NOT IN ('IN','OUT') OR ("shiftId" IS NOT NULL AND "deltaMinor" IS NOT NULL AND "deltaMinor"<>0));
CREATE VIEW "NetCollection" AS
 SELECT c.id,c."restaurantId",c."orderId",c."shiftId",c.method,c.currency,c."createdAt",
 c."amountMinor"+coalesce((SELECT sum(r."deltaMinor") FROM "ServiceEvent" r
 WHERE r."restaurantId"=c."restaurantId" AND r."originalId"=c.id AND r.kind='REVERSAL'),0) AS net
 FROM "ServiceEvent" c WHERE c.kind='COLLECT';
ALTER TABLE "InventoryItem" ADD FOREIGN KEY ("restaurantId","preferredSupplierId") REFERENCES "Supplier"("restaurantId",id);
ALTER TABLE "InventoryMovement" ADD FOREIGN KEY ("restaurantId","orderId") REFERENCES "Order"("restaurantId",id),
 ADD CHECK ("quantityMicros" IS NULL OR ("quantityMicros">=0 AND "beforeMicros">=0 AND "afterMicros">=0));
ALTER TABLE "PurchaseRequestLine" ADD UNIQUE ("restaurantId","purchaseRequestId",id),
 ADD CHECK ("receivedMicros">=0 AND ("orderedMicros" IS NULL OR ("orderedMicros">0 AND "orderedMicros">="receivedMicros")));
ALTER TABLE "GoodsReceipt"
 ADD FOREIGN KEY ("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","requestId","lineId") REFERENCES "PurchaseRequestLine"("restaurantId","purchaseRequestId",id),
 ADD CHECK (received>=0 AND damaged>=0 AND received+damaged>0 AND (damaged=0 OR reason IS NOT NULL));
CREATE TRIGGER preserve_receipt BEFORE UPDATE OR DELETE ON "GoodsReceipt" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER preserve_exact_stock BEFORE UPDATE OR DELETE ON "InventoryMovement" FOR EACH ROW WHEN (OLD."quantityMicros" IS NOT NULL) EXECUTE FUNCTION preserve_ticket();
ALTER TABLE "NoticeConsent"
 ADD FOREIGN KEY ("restaurantId","orderId") REFERENCES "Order"("restaurantId",id),
 ADD FOREIGN KEY ("restaurantId","reservationId") REFERENCES "Reservation"("restaurantId",id),
 ADD CHECK (num_nonnulls("orderId","reservationId")=1 AND locale IN ('en','ar') AND purpose IN ('TRANSACTIONAL','MARKETING') AND channel IN ('LOCAL','EMAIL','SMS','WHATSAPP'));
ALTER TABLE "OperationalNotice" DROP CONSTRAINT "OperationalNotice_check",
 ADD CHECK (num_nonnulls("orderId","reservationId")=1 AND locale IN ('en','ar') AND state IN ('PENDING','SIMULATED','SUPPRESSED','FAILED','SENDING','UNCERTAIN','DELIVERED')),
 ADD FOREIGN KEY ("restaurantId","consentId") REFERENCES "NoticeConsent"("restaurantId",id);
CREATE INDEX notice_retention ON "OperationalNotice"("finishedAt");
CREATE INDEX order_queue ON "Order"("restaurantId","createdAt",id);
CREATE INDEX supply_lines ON "PurchaseRequestLine"("restaurantId","purchaseRequestId");
CREATE FUNCTION public.expire_notices() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 DELETE FROM public."OperationalNotice" WHERE id IN (SELECT id FROM public."OperationalNotice"
 WHERE state IN ('SUPPRESSED','SIMULATED','DELIVERED','FAILED') AND coalesce("finishedAt","createdAt")<now()-interval '90 days'
 AND "lastCode" IS DISTINCT FROM 'UNKNOWN' ORDER BY "createdAt" LIMIT 500 FOR UPDATE SKIP LOCKED);
 GET DIAGNOSTICS n=ROW_COUNT;
 DELETE FROM public."NoticeConsent" WHERE id IN (SELECT c.id FROM public."NoticeConsent" c
 WHERE c."createdAt"<now()-interval '180 days' AND NOT EXISTS(SELECT FROM public."OperationalNotice" n WHERE n."consentId"=c.id)
 AND EXISTS (SELECT FROM public."NoticeConsent" s WHERE s."restaurantId"=c."restaurantId" AND s."orderId" IS NOT DISTINCT FROM c."orderId" AND s."reservationId" IS NOT DISTINCT FROM c."reservationId" AND s.purpose=c.purpose AND s.sequence>c.sequence) LIMIT 500);
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.expire_notices() FROM PUBLIC;
CREATE INDEX notice_consent_ref ON "OperationalNotice"("consentId");
UPDATE "CommercialModule" SET availability='AVAILABLE',dependencies=ARRAY['ONLINE_ORDERING'],description='Manual drawer shifts, controlled corrections and reconciliation.' WHERE key='CASH_RECONCILIATION' AND availability='PLANNED';
UPDATE "CommercialModule" SET availability='AVAILABLE',description=CASE key WHEN 'ANNOUNCEMENTS' THEN 'Localized public announcement and tenant publishing controls.' ELSE 'Customer-initiated WhatsApp contact links only.' END WHERE key IN ('ANNOUNCEMENTS','CONTACT_WHATSAPP') AND availability='DEMO_ONLY' AND dependencies=ARRAY['WEBSITE'];
COMMIT;
