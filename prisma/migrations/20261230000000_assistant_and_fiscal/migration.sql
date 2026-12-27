ALTER TABLE "OrderItem" ADD COLUMN "taxSnapshot" JSONB;
CREATE TABLE "AssistantSetting" (
 "restaurantId" TEXT PRIMARY KEY REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
 policy JSONB NOT NULL, limits JSONB NOT NULL, version INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "AssistantUsage" (
 id TEXT PRIMARY KEY, "restaurantId" TEXT NOT NULL REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
 month TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, category TEXT NOT NULL,
 pricing JSONB NOT NULL, input INTEGER NOT NULL CHECK(input>=0), output INTEGER NOT NULL CHECK(output>=0),
 micros BIGINT NOT NULL CHECK(micros>=0), measured BOOLEAN NOT NULL DEFAULT false,
 state TEXT NOT NULL CHECK(state IN ('RESERVED','SUCCESS','INVALID','UNKNOWN','CANCELLED','DENIED','LIMITED')),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "AssistantUsage_restaurantId_month_state_idx" ON "AssistantUsage" ("restaurantId",month,state);
CREATE INDEX "AssistantUsage_restaurantId_state_expiresAt_idx" ON "AssistantUsage" ("restaurantId",state,"expiresAt");
CREATE INDEX "AssistantUsage_restaurantId_createdAt_idx" ON "AssistantUsage" ("restaurantId","createdAt");
CREATE TABLE "AssistantAudit" (
 id TEXT PRIMARY KEY, "restaurantId" TEXT NOT NULL REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
 "actorId" TEXT NOT NULL, action TEXT NOT NULL, version INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AssistantAudit_restaurantId_createdAt_idx" ON "AssistantAudit" ("restaurantId","createdAt");
CREATE TRIGGER preserve_assistant BEFORE UPDATE OR DELETE ON "AssistantAudit" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE FUNCTION protect_assistant_usage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'RESERVED' OR NEW.state='RESERVED' OR
 (to_jsonb(OLD)-ARRAY['state','input','output','micros','measured'])<>(to_jsonb(NEW)-ARRAY['state','input','output','micros','measured'])
 THEN RAISE EXCEPTION 'Immutable assistant evidence'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_usage BEFORE UPDATE OR DELETE ON "AssistantUsage" FOR EACH ROW EXECUTE FUNCTION protect_assistant_usage();
CREATE INDEX "Order_completed_reporting" ON "Order" ("restaurantId",currency,"finishedAt") WHERE status='COMPLETED';
CREATE INDEX "InventoryMovement_assistant" ON "InventoryMovement" ("restaurantId","itemId","createdAt");
CREATE INDEX "BookJournal_receipt_allocations" ON "BookJournal" ("restaurantId", (snapshot#>>'{meta,request}'),day) WHERE state='POSTED' AND kind='INVOICE';

-- Catalog availability only. Existing offers, grants and profiles are untouched.
DO $$ BEGIN
 UPDATE "CommercialModule" SET availability='AVAILABLE',dependencies=ARRAY['WEBSITE','MENU','ONLINE_ORDERING'],description='Guided cart and scoped reports. External model acceptance pending. Disabled until configured.' WHERE key='AI_ORDERING' AND availability='PLANNED';
 IF NOT FOUND THEN RAISE EXCEPTION 'Review existing AI catalog entry'; END IF;
END $$;
