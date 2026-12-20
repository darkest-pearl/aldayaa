BEGIN;
-- DropIndex
DROP INDEX "PaymentProviderEvent_provider_providerMode_providerEventId_key";

-- AlterTable
ALTER TABLE "PaymentProviderEvent" ADD COLUMN     "domain" TEXT NOT NULL DEFAULT 'RESTAURANT',
ADD COLUMN     "merchant" TEXT NOT NULL DEFAULT 'legacy',
ADD COLUMN     "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "tries" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ModuleGrant" ADD COLUMN     "paidActivationId" TEXT;

-- CreateTable
CREATE TABLE "PaymentSandbox" (
    "id" TEXT NOT NULL,
    "merchant" TEXT NOT NULL,
    "databaseName" TEXT NOT NULL,

    CONSTRAINT "PaymentSandbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckoutIntent" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "merchant" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'stripe',
    "providerMode" TEXT NOT NULL DEFAULT 'TEST',
    "domain" TEXT NOT NULL DEFAULT 'PLATFORM',
    "currency" TEXT NOT NULL,
    "expected" BIGINT NOT NULL,
    "interval" TEXT NOT NULL,
    "modules" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckoutIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "providerSession" TEXT,
    "state" TEXT NOT NULL DEFAULT 'CREATING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerifiedPayment" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "providerIntent" TEXT NOT NULL,
    "providerCharge" TEXT NOT NULL,
    "eventId" TEXT,
    "captured" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerifiedPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundRequest" (
    "id" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "requester" TEXT NOT NULL,
    "approver" TEXT,
    "approvedAt" TIMESTAMPTZ(3),
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "state" TEXT NOT NULL DEFAULT 'REQUESTED',
    "providerRefund" TEXT,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundRecord" (
    "id" TEXT NOT NULL,
    "refunded" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "providerRefund" TEXT NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefundRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingException" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMPTZ(3),
    "lastSeen" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BillingException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicePeriod" (
    "id" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServicePeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaidActivation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "modules" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaidActivation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSandbox_merchant_key" ON "PaymentSandbox"("merchant");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSandbox_databaseName_key" ON "PaymentSandbox"("databaseName");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutIntent_agreementId_key" ON "CheckoutIntent"("agreementId");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutIntent_restaurantId_key" ON "CheckoutIntent"("restaurantId");

-- CreateIndex
CREATE INDEX "CheckoutIntent_customerId_revisionId_idx" ON "CheckoutIntent"("customerId", "revisionId");

-- CreateIndex
CREATE INDEX "CheckoutIntent_createdAt_id_idx" ON "CheckoutIntent"("createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CheckoutIntent_agreementId_revisionId_key" ON "CheckoutIntent"("agreementId", "revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_providerSession_key" ON "PaymentAttempt"("providerSession");

-- CreateIndex
CREATE INDEX "PaymentAttempt_checkoutId_createdAt_idx" ON "PaymentAttempt"("checkoutId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentAttempt_state_nextAt_idx" ON "PaymentAttempt"("state", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "VerifiedPayment_attemptId_key" ON "VerifiedPayment"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "VerifiedPayment_providerIntent_key" ON "VerifiedPayment"("providerIntent");

-- CreateIndex
CREATE UNIQUE INDEX "VerifiedPayment_providerCharge_key" ON "VerifiedPayment"("providerCharge");

-- CreateIndex
CREATE INDEX "VerifiedPayment_currency_verifiedAt_idx" ON "VerifiedPayment"("currency", "verifiedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefundRequest_requestKey_key" ON "RefundRequest"("requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "RefundRequest_providerRefund_key" ON "RefundRequest"("providerRefund");

-- CreateIndex
CREATE INDEX "RefundRequest_paymentId_requestedAt_idx" ON "RefundRequest"("paymentId", "requestedAt");

-- CreateIndex
CREATE INDEX "RefundRequest_state_nextAt_idx" ON "RefundRequest"("state", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefundRecord_providerRefund_key" ON "RefundRecord"("providerRefund");

-- CreateIndex
CREATE INDEX "RefundRecord_currency_verifiedAt_idx" ON "RefundRecord"("currency", "verifiedAt");

-- CreateIndex
CREATE INDEX "BillingException_lastSeen_id_idx" ON "BillingException"("lastSeen", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BillingException_kind_reference_key" ON "BillingException"("kind", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "PaidActivation_restaurantId_key" ON "PaidActivation"("restaurantId");

-- CreateIndex
CREATE INDEX "PaymentProviderEvent_domain_status_nextAt_idx" ON "PaymentProviderEvent"("domain", "status", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "unique_merchant_event" ON "PaymentProviderEvent"("domain", "provider", "providerMode", "merchant", "providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleGrant_paidActivationId_moduleKey_key" ON "ModuleGrant"("paidActivationId", "moduleKey");

-- AddForeignKey
ALTER TABLE "ModuleGrant" ADD CONSTRAINT "ModuleGrant_paidActivationId_fkey" FOREIGN KEY ("paidActivationId") REFERENCES "PaidActivation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckoutIntent" ADD CONSTRAINT "CheckoutIntent_agreementId_revisionId_fkey" FOREIGN KEY ("agreementId", "revisionId") REFERENCES "Agreement"("id", "revisionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckoutIntent" ADD CONSTRAINT "CheckoutIntent_merchant_fkey" FOREIGN KEY ("merchant") REFERENCES "PaymentSandbox"("merchant") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_checkoutId_fkey" FOREIGN KEY ("checkoutId") REFERENCES "CheckoutIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerifiedPayment" ADD CONSTRAINT "VerifiedPayment_id_fkey" FOREIGN KEY ("id") REFERENCES "CheckoutIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerifiedPayment" ADD CONSTRAINT "VerifiedPayment_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerifiedPayment" ADD CONSTRAINT "VerifiedPayment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "PaymentProviderEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "VerifiedPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundRecord" ADD CONSTRAINT "RefundRecord_id_fkey" FOREIGN KEY ("id") REFERENCES "RefundRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePeriod" ADD CONSTRAINT "ServicePeriod_id_fkey" FOREIGN KEY ("id") REFERENCES "VerifiedPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaidActivation" ADD CONSTRAINT "PaidActivation_id_fkey" FOREIGN KEY ("id") REFERENCES "ServicePeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX single_sandbox ON "PaymentSandbox" ((true));
ALTER TABLE "PaymentProviderEvent" ADD CHECK (domain='RESTAURANT' OR
  (domain='PLATFORM' AND "restaurantId" IS NULL AND provider='stripe' AND "providerMode"='TEST'
  AND merchant LIKE 'acct_%' AND metadata IS NULL AND "relatedEntityId" IS NOT NULL));
ALTER TABLE "CheckoutIntent" ALTER COLUMN modules SET NOT NULL,
  ADD CHECK (expected BETWEEN 1 AND 99999999 AND currency IN ('AED','USD') AND "interval" IN ('MONTHLY','ANNUAL')
    AND cardinality(modules)>0 AND provider='stripe' AND "providerMode"='TEST' AND domain='PLATFORM'),
  ADD FOREIGN KEY ("revisionId","restaurantId") REFERENCES "Onboarding"("revisionId","restaurantId"),
  ADD UNIQUE (id,expected,currency), ADD UNIQUE (id,"restaurantId");
ALTER TABLE "PaymentAttempt" ADD UNIQUE (id,"checkoutId"),
  ADD CHECK (state IN ('CREATING','OPEN','PENDING','FAILED','EXPIRED','CAPTURED','FULFILLED','REVIEW'));
CREATE UNIQUE INDEX one_open_attempt ON "PaymentAttempt" ("checkoutId") WHERE state <> 'EXPIRED';
ALTER TABLE "VerifiedPayment" ADD FOREIGN KEY (id,captured,currency) REFERENCES "CheckoutIntent"(id,expected,currency),
  ADD FOREIGN KEY ("attemptId",id) REFERENCES "PaymentAttempt"(id,"checkoutId");
ALTER TABLE "RefundRequest" ADD CHECK (amount>0 AND state IN ('REQUESTED','APPROVED','PENDING','SUCCEEDED','FAILED','REJECTED','REVIEW')
  AND (approver IS NULL OR approver<>requester) AND (state IN ('REQUESTED','REJECTED') OR (approver IS NOT NULL AND "approvedAt" IS NOT NULL))),
  ADD UNIQUE (id,amount,"providerRefund");
ALTER TABLE "RefundRecord" ADD FOREIGN KEY (id,refunded,"providerRefund") REFERENCES "RefundRequest"(id,amount,"providerRefund");
ALTER TABLE "ServicePeriod" ADD CHECK ("startsAt"<"endsAt");
ALTER TABLE "PaidActivation" ALTER COLUMN modules SET NOT NULL, ADD UNIQUE (id,"restaurantId"),
  ADD FOREIGN KEY (id,"restaurantId") REFERENCES "CheckoutIntent"(id,"restaurantId");
ALTER TABLE "ModuleGrant" DROP CONSTRAINT "ModuleGrant_source_check",
  ADD CHECK (source IN ('MANUAL','TRIAL','DEMO','LEGACY','SANDBOX') AND (source='SANDBOX')=("paidActivationId" IS NOT NULL)),
  ADD FOREIGN KEY ("paidActivationId","restaurantId") REFERENCES "PaidActivation"(id,"restaurantId");
CREATE FUNCTION check_sandbox_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND (OLD.source='SANDBOX' OR NEW.source='SANDBOX') AND
     (to_jsonb(OLD)-'state'-'updatedAt')<>(to_jsonb(NEW)-'state'-'updatedAt') THEN RAISE EXCEPTION 'Immutable sandbox grant'; END IF;
  IF NEW.source='SANDBOX' AND NOT EXISTS (SELECT 1 FROM "PaidActivation" a JOIN "ServicePeriod" p USING(id)
    JOIN "CheckoutIntent" c USING(id) WHERE a.id=NEW."paidActivationId" AND NEW."moduleKey"=ANY(a.modules)
    AND a.modules=c.modules AND NEW."startsAt"=p."startsAt" AND NEW."expiresAt"=p."endsAt")
    THEN RAISE EXCEPTION 'Invalid sandbox grant'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_paid_access BEFORE INSERT OR UPDATE ON "ModuleGrant" FOR EACH ROW EXECUTE FUNCTION check_sandbox_grant();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "PaymentSandbox" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "CheckoutIntent" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "VerifiedPayment" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "RefundRecord" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "ServicePeriod" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "PaidActivation" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
-- Keep the original identifiers and amounts even as leased work changes state.
CREATE FUNCTION billing_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mutable text[];
BEGIN
  IF TG_TABLE_NAME='PaymentProviderEvent' THEN
    IF OLD.domain='RESTAURANT' AND (TG_OP='DELETE' OR NEW.domain='RESTAURANT') THEN
      IF TG_OP='DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END IF;
    mutable:=ARRAY['nextAt','tries','status','processedAt','updatedAt','failureReason'];
  ELSIF TG_TABLE_NAME='PaymentAttempt' THEN
    mutable:=ARRAY['nextAt','tries','state','updatedAt'];
    IF OLD."providerSession" IS NULL THEN mutable:=array_append(mutable,'providerSession'); END IF;
  ELSE
    mutable:=ARRAY['nextAt','tries','state'];
    IF OLD."providerRefund" IS NULL THEN mutable:=array_append(mutable,'providerRefund'); END IF;
    IF OLD.state='REQUESTED' THEN mutable:=mutable||ARRAY['approver','approvedAt']; END IF;
    IF OLD.state IN ('SUCCEEDED','REJECTED','FAILED') THEN RAISE EXCEPTION 'Final refund'; END IF;
  END IF;
  IF TG_OP='DELETE' OR to_jsonb(NEW)-mutable<>to_jsonb(OLD)-mutable THEN RAISE EXCEPTION 'Immutable billing evidence'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER preserve_event BEFORE UPDATE OR DELETE ON "PaymentProviderEvent" FOR EACH ROW EXECUTE FUNCTION billing_evidence();
CREATE TRIGGER preserve_attempt BEFORE UPDATE OR DELETE ON "PaymentAttempt" FOR EACH ROW EXECUTE FUNCTION billing_evidence();
CREATE TRIGGER preserve_request BEFORE UPDATE OR DELETE ON "RefundRequest" FOR EACH ROW EXECUTE FUNCTION billing_evidence();
COMMIT;
