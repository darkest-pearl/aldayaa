BEGIN;
ALTER TABLE "Quotation" ADD COLUMN "recoveryEnabled" BOOLEAN NOT NULL DEFAULT FALSE;
-- AlterTable
ALTER TABLE "AdminUser" ADD COLUMN     "backupHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "groups" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "mfaCipher" TEXT,
ADD COLUMN     "mfaStep" BIGINT;

-- AlterTable
ALTER TABLE "QuoteRevision" ADD COLUMN     "taxPolicyId" TEXT,
ADD COLUMN     "termsPolicyId" TEXT;

-- CreateTable
CREATE TABLE "SecurityTicket" (
    "id" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "accountId" TEXT,
    "sessionVersion" INTEGER,
    "restaurantId" TEXT,
    "groups" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pendingCipher" TEXT,
    "sponsor" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SecurityTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryJob" (
    "id" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "ciphertext" TEXT,
    "state" TEXT NOT NULL DEFAULT 'QUEUED',
    "lease" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformVersion" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "data" JSONB NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activation" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "modules" TEXT[],
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Activation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SecurityTicket_digest_key" ON "SecurityTicket"("digest");

-- CreateIndex
CREATE INDEX "SecurityTicket_recipient_purpose_idx" ON "SecurityTicket"("recipient", "purpose");

-- CreateIndex
CREATE INDEX "SecurityTicket_expiresAt_idx" ON "SecurityTicket"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryJob_digest_key" ON "DeliveryJob"("digest");

-- CreateIndex
CREATE INDEX "DeliveryJob_state_nextAt_idx" ON "DeliveryJob"("state", "nextAt");

-- CreateIndex
CREATE INDEX "DeliveryJob_expiresAt_idx" ON "DeliveryJob"("expiresAt");

-- CreateIndex
CREATE INDEX "DeliveryJob_subject_createdAt_idx" ON "DeliveryJob"("subject", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformVersion_kind_state_idx" ON "PlatformVersion"("kind", "state");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformVersion_kind_number_key" ON "PlatformVersion"("kind", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Activation_onboardingId_key" ON "Activation"("onboardingId");

-- CreateIndex
CREATE UNIQUE INDEX "Activation_restaurantId_key" ON "Activation"("restaurantId");

-- CreateIndex
CREATE INDEX "CommercialInvite_expiresAt_idx" ON "CommercialInvite"("expiresAt");

-- CreateIndex
CREATE INDEX "CommercialSession_expiresAt_idx" ON "CommercialSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "QuoteRevision" ADD CONSTRAINT "QuoteRevision_termsPolicyId_fkey" FOREIGN KEY ("termsPolicyId") REFERENCES "PlatformVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteRevision" ADD CONSTRAINT "QuoteRevision_taxPolicyId_fkey" FOREIGN KEY ("taxPolicyId") REFERENCES "PlatformVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activation" ADD CONSTRAINT "Activation_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "Onboarding"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AdminUser" ALTER COLUMN groups SET NOT NULL, ALTER COLUMN "backupHashes" SET NOT NULL,
  ADD CONSTRAINT operator_enrolled CHECK (cardinality(groups)=0 OR
    (role='ADMIN' AND "mfaCipher" IS NOT NULL AND groups <@ ARRAY['OWNER','SALES','FINANCE','ONBOARDING','SUPPORT','DEMO']));
CREATE TRIGGER revoke_permissions BEFORE UPDATE ON "AdminUser"
FOR EACH ROW WHEN ((OLD.groups, OLD."mfaCipher") IS DISTINCT FROM (NEW.groups, NEW."mfaCipher"))
EXECUTE FUNCTION bump_session_version();

CREATE UNIQUE INDEX onboarding_identity ON "Onboarding"(id,"restaurantId");
ALTER TABLE "Activation" ADD CHECK (source IN ('MANUAL','TRIAL') AND (source <> 'TRIAL' OR "expiresAt" IS NOT NULL)),
  ADD CONSTRAINT activation_identity FOREIGN KEY ("onboardingId","restaurantId") REFERENCES "Onboarding"(id,"restaurantId");
CREATE TRIGGER preserve_activation BEFORE UPDATE OR DELETE ON "Activation"
FOR EACH ROW EXECUTE FUNCTION commercial_immutable();

CREATE UNIQUE INDEX one_live_version ON "PlatformVersion"(kind) WHERE state='PUBLISHED';
CREATE FUNCTION guard_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'state')=(to_jsonb(OLD)-'state') AND
    ((OLD.state='DRAFT' AND ((NEW.kind IN ('TERMS','TAX') AND NEW.state='APPROVED')
      OR (NEW.kind IN ('SETTINGS','WEBSITE') AND NEW.state='PUBLISHED')))
    OR (OLD.state IN ('APPROVED','PUBLISHED') AND NEW.state='RETIRED')) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Immutable platform version';
END;
$$;
CREATE TRIGGER preserve_platform_version BEFORE UPDATE OR DELETE ON "PlatformVersion"
FOR EACH ROW EXECUTE FUNCTION guard_version();
ALTER TABLE "QuoteRevision" ADD CONSTRAINT new_policies_required CHECK
 ("termsPolicyId" IS NOT NULL AND "taxPolicyId" IS NOT NULL) NOT VALID;

ALTER TABLE "SecurityTicket" ADD CHECK (purpose IN ('STAFF','ADMIN','OPERATOR','ENROLL')
  AND ("usedAt" IS NULL OR "revokedAt" IS NULL));
ALTER TABLE "DeliveryJob" ADD CHECK (state IN ('QUEUED','SENDING','FAILED','SENT','EXPIRED','CANCELLED')
  AND attempts BETWEEN 0 AND 8 AND ("expiresAt">"createdAt"));
ALTER TABLE "PlatformVersion" ADD CHECK (kind IN ('TERMS','TAX','SETTINGS','WEBSITE')
  AND state IN ('DRAFT','APPROVED','PUBLISHED','RETIRED'));
CREATE FUNCTION cancel_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "DeliveryJob" SET state='CANCELLED', ciphertext=NULL, lease=NULL
    WHERE digest=NEW.digest AND ciphertext IS NOT NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER revoke_outbox AFTER UPDATE ON "CommercialInvite"
FOR EACH ROW WHEN (NEW."usedAt" IS NOT NULL OR NEW."revokedAt" IS NOT NULL) EXECUTE FUNCTION cancel_dispatch();
CREATE TRIGGER cancel_recovery AFTER UPDATE ON "SecurityTicket"
FOR EACH ROW WHEN (NEW."usedAt" IS NOT NULL OR NEW."revokedAt" IS NOT NULL) EXECUTE FUNCTION cancel_dispatch();
COMMIT;
