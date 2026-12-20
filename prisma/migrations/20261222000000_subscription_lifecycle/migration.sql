BEGIN;
-- AlterTable
ALTER TABLE "ModuleGrant" ADD COLUMN     "renewalId" TEXT;

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "anchor" TIMESTAMPTZ(3) NOT NULL,
    "through" TIMESTAMPTZ(3) NOT NULL,
    "currentId" TEXT NOT NULL,
    "proposalId" TEXT,
    "scheduledId" TEXT,
    "setupId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "cancel" BOOLEAN NOT NULL DEFAULT false,
    "stopped" BOOLEAN NOT NULL DEFAULT false,
    "state" TEXT NOT NULL DEFAULT 'ACTIVE',
    "due" TIMESTAMPTZ(3),

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionRevision" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "packageName" TEXT NOT NULL,
    "pricing" JSONB NOT NULL,
    "terms" TEXT NOT NULL,
    "effective" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenewalSetup" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "boundary" TIMESTAMPTZ(3) NOT NULL,
    "customer" TEXT,
    "session" TEXT,
    "intent" TEXT,
    "state" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RenewalSetup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenewalCollection" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "merchant" TEXT NOT NULL,
    "providerMode" TEXT NOT NULL DEFAULT 'TEST',
    "revisionId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'RENEWAL',
    "expected" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "graceUntil" TIMESTAMPTZ(3) NOT NULL,
    "providerIntent" TEXT,
    "state" TEXT NOT NULL DEFAULT 'DUE',
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RenewalCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenewalCapture" (
    "id" TEXT NOT NULL,
    "providerIntent" TEXT NOT NULL,
    "charge" TEXT NOT NULL,
    "captured" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RenewalCapture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RenewalPeriod" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RenewalPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingHold" (
    "id" TEXT NOT NULL,
    "merchant" TEXT NOT NULL,
    "charge" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementObservation" (
    "id" TEXT NOT NULL,
    "merchant" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "fee" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SettlementObservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Subscription_due_idx" ON "Subscription"("due");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionRevision_subscriptionId_id_key" ON "SubscriptionRevision"("subscriptionId", "id");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_subscriptionId_createdAt_idx" ON "SubscriptionEvent"("subscriptionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalSetup_session_key" ON "RenewalSetup"("session");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalSetup_intent_key" ON "RenewalSetup"("intent");

-- CreateIndex
CREATE INDEX "RenewalSetup_state_nextAt_idx" ON "RenewalSetup"("state", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalSetup_subscriptionId_id_key" ON "RenewalSetup"("subscriptionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalCollection_providerIntent_key" ON "RenewalCollection"("providerIntent");

-- CreateIndex
CREATE INDEX "RenewalCollection_nextAt_idx" ON "RenewalCollection"("nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "renewal_scope" ON "RenewalCollection"("merchant", "providerMode", "revisionId", "startsAt", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalCollection_subscriptionId_startsAt_key" ON "RenewalCollection"("subscriptionId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalCapture_providerIntent_key" ON "RenewalCapture"("providerIntent");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalCapture_charge_key" ON "RenewalCapture"("charge");

-- CreateIndex
CREATE UNIQUE INDEX "RenewalPeriod_id_restaurantId_key" ON "RenewalPeriod"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingHold_merchant_charge_kind_reference_key" ON "BillingHold"("merchant", "charge", "kind", "reference");

-- CreateIndex
CREATE INDEX "SettlementObservation_merchant_createdAt_idx" ON "SettlementObservation"("merchant", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementObservation_merchant_reference_kind_status_key" ON "SettlementObservation"("merchant", "reference", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleGrant_renewalId_moduleKey_key" ON "ModuleGrant"("renewalId", "moduleKey");

-- AddForeignKey
ALTER TABLE "ModuleGrant" ADD CONSTRAINT "ModuleGrant_renewalId_restaurantId_fkey" FOREIGN KEY ("renewalId", "restaurantId") REFERENCES "RenewalPeriod"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_id_fkey" FOREIGN KEY ("id") REFERENCES "PaidActivation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionRevision" ADD CONSTRAINT "SubscriptionRevision_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionEvent" ADD CONSTRAINT "SubscriptionEvent_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenewalSetup" ADD CONSTRAINT "RenewalSetup_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenewalCollection" ADD CONSTRAINT "RenewalCollection_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenewalCapture" ADD CONSTRAINT "RenewalCapture_id_fkey" FOREIGN KEY ("id") REFERENCES "RenewalCollection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RenewalPeriod" ADD CONSTRAINT "RenewalPeriod_id_fkey" FOREIGN KEY ("id") REFERENCES "RenewalCapture"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Both upgrades and new activations start with renewal disabled.
CREATE FUNCTION start_subscription(payment text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO "Subscription"(id,anchor,through,"currentId",due)
 SELECT p.id,p."startsAt",p."endsAt",c."revisionId",p."endsAt"
 FROM "ServicePeriod" p JOIN "CheckoutIntent" c USING(id) WHERE p.id=payment;
 INSERT INTO "SubscriptionRevision"(id,"subscriptionId",actor,"packageName",pricing,terms,effective)
 SELECT r.id,c.id,c."customerId",coalesce(v.name,'Custom'),r.pricing,r."termsVersion"||E'\n'||r."termsText",s.anchor
 FROM "Subscription" s JOIN "CheckoutIntent" c USING(id) JOIN "QuoteRevision" r ON r.id=c."revisionId"
 LEFT JOIN "PackageVersion" v ON v.id=r."packageVersionId" WHERE s.id=payment;
 INSERT INTO "SubscriptionEvent"(id,"subscriptionId",actor,action,detail)
 VALUES(payment,payment,'billing-worker','INITIAL_PAID','{}');
END $$;
SELECT start_subscription(id) FROM "PaidActivation";
CREATE FUNCTION subscription_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM start_subscription(NEW.id); RETURN NEW; END $$;
CREATE TRIGGER paid_subscription AFTER INSERT ON "PaidActivation" FOR EACH ROW EXECUTE FUNCTION subscription_trigger();

ALTER TABLE "Subscription"
 ADD FOREIGN KEY (id,"currentId") REFERENCES "SubscriptionRevision"("subscriptionId",id) DEFERRABLE INITIALLY DEFERRED,
 ADD FOREIGN KEY (id,"proposalId") REFERENCES "SubscriptionRevision"("subscriptionId",id),
 ADD FOREIGN KEY (id,"scheduledId") REFERENCES "SubscriptionRevision"("subscriptionId",id),
 ADD FOREIGN KEY (id,"setupId") REFERENCES "RenewalSetup"("subscriptionId",id),
 ADD CHECK (through>anchor AND (NOT enabled OR ("setupId" IS NOT NULL AND NOT stopped AND NOT cancel)));
ALTER TABLE "RenewalSetup" ADD FOREIGN KEY ("subscriptionId","revisionId") REFERENCES "SubscriptionRevision"("subscriptionId",id);
CREATE UNIQUE INDEX one_open_setup ON "RenewalSetup"("subscriptionId") WHERE state='OPEN';
ALTER TABLE "CheckoutIntent" ADD UNIQUE(id,merchant,currency);
ALTER TABLE "RenewalCollection"
 ADD FOREIGN KEY ("subscriptionId","revisionId") REFERENCES "SubscriptionRevision"("subscriptionId",id),
 ADD FOREIGN KEY ("subscriptionId",merchant,currency) REFERENCES "CheckoutIntent"(id,merchant,currency),
 ADD UNIQUE(id,"providerIntent",expected,currency),
 ADD CHECK (kind='RENEWAL' AND "providerMode"='TEST' AND "startsAt"<"endsAt" AND expected BETWEEN 1 AND 99999999);
ALTER TABLE "RenewalCapture" ADD FOREIGN KEY(id,"providerIntent",captured,currency)
 REFERENCES "RenewalCollection"(id,"providerIntent",expected,currency);
ALTER TABLE "BillingHold" ADD FOREIGN KEY(merchant) REFERENCES "PaymentSandbox"(merchant);
ALTER TABLE "SettlementObservation" ADD FOREIGN KEY(merchant) REFERENCES "PaymentSandbox"(merchant);

CREATE FUNCTION check_renewal_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM "RenewalCollection" c JOIN "Subscription" s ON s.id=c."subscriptionId"
 JOIN "PaidActivation" a ON a.id=s.id WHERE c.id=NEW.id AND a."restaurantId"=NEW."restaurantId"
 AND s.through<=c."startsAt" AND NEW."startsAt"=c."startsAt" AND NEW."endsAt"=c."endsAt"
 AND c."revisionId"=coalesce(s."scheduledId",s."currentId") AND s.enabled)
 THEN RAISE EXCEPTION 'Invalid renewal period'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER valid_period BEFORE INSERT ON "RenewalPeriod" FOR EACH ROW EXECUTE FUNCTION check_renewal_period();
DO $$
DECLARE old_check text;
BEGIN
 SELECT conname INTO STRICT old_check FROM pg_constraint WHERE conrelid='"ModuleGrant"'::regclass
 AND contype='c' AND pg_get_constraintdef(oid) LIKE '%SANDBOX%';
 EXECUTE format('ALTER TABLE "ModuleGrant" DROP CONSTRAINT %I',old_check);
END $$;
ALTER TABLE "ModuleGrant" ADD CHECK (source IN ('MANUAL','TRIAL','DEMO','LEGACY','SANDBOX','RENEWAL')
 AND (source='SANDBOX')=("paidActivationId" IS NOT NULL) AND (source='RENEWAL')=("renewalId" IS NOT NULL));
CREATE FUNCTION check_renewal_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (OLD.source='RENEWAL' OR NEW.source='RENEWAL') AND
 (to_jsonb(OLD)-'state'-'updatedAt')<>(to_jsonb(NEW)-'state'-'updatedAt') THEN RAISE EXCEPTION 'Immutable renewal grant'; END IF;
 IF NEW.source='RENEWAL' AND NOT EXISTS (
 SELECT 1 FROM "RenewalPeriod" p JOIN "RenewalCollection" c USING(id)
 JOIN "SubscriptionRevision" r ON r.id=c."revisionId"
 WHERE p.id=NEW."renewalId" AND p."startsAt"=NEW."startsAt" AND p."endsAt"=NEW."expiresAt"
 AND r.pricing->'items' @> jsonb_build_array(jsonb_build_object('key',NEW."moduleKey")))
 THEN RAISE EXCEPTION 'Invalid renewal grant'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER valid_renewal BEFORE INSERT OR UPDATE ON "ModuleGrant" FOR EACH ROW EXECUTE FUNCTION check_renewal_grant();
CREATE FUNCTION renewal_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mutable text[]:=ARRAY['state','nextAt'];
BEGIN
 IF TG_TABLE_NAME='RenewalSetup' THEN
  IF OLD.state<>'OPEN' THEN RAISE EXCEPTION 'Final setup'; END IF;
  IF OLD.session IS NULL THEN mutable:=array_append(mutable,'session'); END IF;
  IF OLD.customer IS NULL THEN mutable:=array_append(mutable,'customer'); END IF;
  IF OLD.intent IS NULL THEN mutable:=array_append(mutable,'intent'); END IF;
 ELSE
  mutable:=array_append(mutable,'attempts');
  IF OLD."providerIntent" IS NULL THEN mutable:=array_append(mutable,'providerIntent'); END IF;
 END IF;
 IF TG_OP='DELETE' OR to_jsonb(NEW)-mutable<>to_jsonb(OLD)-mutable THEN RAISE EXCEPTION 'Immutable billing evidence'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER preserve_setup BEFORE UPDATE OR DELETE ON "RenewalSetup" FOR EACH ROW EXECUTE FUNCTION renewal_evidence();
CREATE TRIGGER preserve_collection BEFORE UPDATE OR DELETE ON "RenewalCollection" FOR EACH ROW EXECUTE FUNCTION renewal_evidence();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "SubscriptionRevision" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "SubscriptionEvent" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "RenewalCapture" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "RenewalPeriod" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "BillingHold" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "SettlementObservation" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
COMMIT;
