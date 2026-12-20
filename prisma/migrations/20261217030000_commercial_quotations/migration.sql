BEGIN;
-- AlterTable
ALTER TABLE "GatewayLead" ADD COLUMN     "commercialStage" TEXT NOT NULL DEFAULT 'NEW',
ADD COLUMN     "requirements" TEXT;

-- CreateTable
CREATE TABLE "CommercialCustomer" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CommercialCustomer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "issuedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteRevision" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "replacesId" TEXT,
    "packageVersionId" TEXT,
    "recipient" TEXT NOT NULL,
    "business" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "modules" TEXT[],
    "termsVersion" TEXT NOT NULL,
    "termsText" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "interval" TEXT NOT NULL,
    "pricing" JSONB NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT NOT NULL,

    CONSTRAINT "QuoteRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialInvite" (
    "id" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "revisionId" TEXT,
    "recipient" TEXT NOT NULL,
    "restaurantId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CommercialInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialSession" (
    "digest" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CommercialSession_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "Agreement" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL,
    "termsVersion" TEXT NOT NULL,
    "modules" TEXT[],
    "pricing" JSONB NOT NULL,

    CONSTRAINT "Agreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Onboarding" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "restaurantId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Onboarding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommercialCustomer_email_key" ON "CommercialCustomer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "CommercialCustomer_id_email_key" ON "CommercialCustomer"("id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_reference_key" ON "Quotation"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_leadId_key" ON "Quotation"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteRevision_replacesId_key" ON "QuoteRevision"("replacesId");

-- CreateIndex
CREATE INDEX "QuoteRevision_packageVersionId_idx" ON "QuoteRevision"("packageVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteRevision_quotationId_number_key" ON "QuoteRevision"("quotationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteRevision_id_recipient_key" ON "QuoteRevision"("id", "recipient");

-- CreateIndex
CREATE UNIQUE INDEX "CommercialInvite_digest_key" ON "CommercialInvite"("digest");

-- CreateIndex
CREATE INDEX "CommercialInvite_revisionId_purpose_idx" ON "CommercialInvite"("revisionId", "purpose");

-- CreateIndex
CREATE INDEX "CommercialSession_revisionId_idx" ON "CommercialSession"("revisionId");

-- CreateIndex
CREATE INDEX "CommercialSession_customerId_idx" ON "CommercialSession"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "Agreement_revisionId_key" ON "Agreement"("revisionId");

-- CreateIndex
CREATE INDEX "Agreement_customerId_acceptedAt_idx" ON "Agreement"("customerId", "acceptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Agreement_id_revisionId_key" ON "Agreement"("id", "revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "Onboarding_agreementId_key" ON "Onboarding"("agreementId");

-- CreateIndex
CREATE UNIQUE INDEX "Onboarding_revisionId_key" ON "Onboarding"("revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "Onboarding_restaurantId_key" ON "Onboarding"("restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "Onboarding_revisionId_restaurantId_key" ON "Onboarding"("revisionId", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "Onboarding_agreementId_revisionId_key" ON "Onboarding"("agreementId", "revisionId");

-- CreateIndex
CREATE INDEX "GatewayLead_commercialStage_createdAt_idx" ON "GatewayLead"("commercialStage", "createdAt");

-- CreateIndex
CREATE INDEX "GatewayLead_email_idx" ON "GatewayLead"("email");

-- CreateIndex
CREATE INDEX "GatewayLead_phone_idx" ON "GatewayLead"("phone");

-- CreateIndex
CREATE INDEX "CommercialAudit_subject_createdAt_id_idx" ON "CommercialAudit"("subject", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "GatewayLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteRevision" ADD CONSTRAINT "QuoteRevision_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteRevision" ADD CONSTRAINT "QuoteRevision_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "QuoteRevision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "QuoteRevision" ADD CONSTRAINT "QuoteRevision_packageVersionId_fkey" FOREIGN KEY ("packageVersionId") REFERENCES "PackageVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialInvite" ADD CONSTRAINT "CommercialInvite_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialInvite" ADD CONSTRAINT "CommercialInvite_revisionId_recipient_fkey" FOREIGN KEY ("revisionId", "recipient") REFERENCES "QuoteRevision"("id", "recipient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialInvite" ADD CONSTRAINT "CommercialInvite_revisionId_restaurantId_fkey" FOREIGN KEY ("revisionId", "restaurantId") REFERENCES "Onboarding"("revisionId", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialSession" ADD CONSTRAINT "CommercialSession_customerId_recipient_fkey" FOREIGN KEY ("customerId", "recipient") REFERENCES "CommercialCustomer"("id", "email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialSession" ADD CONSTRAINT "CommercialSession_revisionId_recipient_fkey" FOREIGN KEY ("revisionId", "recipient") REFERENCES "QuoteRevision"("id", "recipient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_revisionId_recipient_fkey" FOREIGN KEY ("revisionId", "recipient") REFERENCES "QuoteRevision"("id", "recipient") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_customerId_recipient_fkey" FOREIGN KEY ("customerId", "recipient") REFERENCES "CommercialCustomer"("id", "email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Onboarding" ADD CONSTRAINT "Onboarding_agreementId_revisionId_fkey" FOREIGN KEY ("agreementId", "revisionId") REFERENCES "Agreement"("id", "revisionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Onboarding" ADD CONSTRAINT "Onboarding_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GatewayLead" ADD CHECK ("commercialStage" IN ('NEW','UNDER_REVIEW','REQUIREMENTS_CONFIRMED','QUOTED','ACCEPTED','DECLINED','CLOSED'));
ALTER TABLE "Quotation" ADD CHECK (number>0 AND state IN ('DRAFT','REVIEWED','ISSUED','EXPIRED','ACCEPTED','DECLINED','WITHDRAWN'));
ALTER TABLE "QuoteRevision" ALTER COLUMN modules SET NOT NULL,
 ADD CHECK (number > 0 AND cardinality(modules)>0 AND "interval" IN ('MONTHLY','ANNUAL') AND "expiresAt">"createdAt");
ALTER TABLE "Agreement" ALTER COLUMN modules SET NOT NULL;
ALTER TABLE "Onboarding" ADD CHECK (state IN ('PENDING','RETRY','PREPARED','INVITED','OWNER_READY') AND
 (state IN ('PENDING','RETRY')) = ("restaurantId" IS NULL));
ALTER TABLE "CommercialInvite" ADD CHECK (
  ((purpose='QUOTE' AND "restaurantId" IS NULL AND "revisionId" IS NOT NULL)
  OR (purpose='OWNER' AND "restaurantId" IS NOT NULL))
  AND "expiresAt">"createdAt" AND ("usedAt" IS NULL OR "revokedAt" IS NULL));

CREATE TRIGGER preserve_quote BEFORE UPDATE OR DELETE ON "QuoteRevision"
FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE TRIGGER preserve_agreement BEFORE UPDATE OR DELETE ON "Agreement"
FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
COMMIT;
