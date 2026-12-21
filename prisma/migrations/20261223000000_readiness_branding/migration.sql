BEGIN;
-- AlterTable
ALTER TABLE "RestaurantProfile" ADD COLUMN     "arabic" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "coverUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "faviconUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "typography" TEXT NOT NULL DEFAULT 'modern';

-- CreateTable
CREATE TABLE "PaymentBarrier" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentBarrier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RestaurantMedia" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RestaurantMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantDomain" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "canonical" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TenantDomain_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RestaurantMedia_restaurantId_purpose_createdAt_id_idx" ON "RestaurantMedia"("restaurantId", "purpose", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TenantDomain_challenge_key" ON "TenantDomain"("challenge");

-- CreateIndex
CREATE INDEX "TenantDomain_restaurantId_state_host_idx" ON "TenantDomain"("restaurantId", "state", "host");

-- CreateIndex
CREATE INDEX "SubscriptionEvent_subscriptionId_createdAt_id_idx" ON "SubscriptionEvent"("subscriptionId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "RenewalCollection_subscriptionId_startsAt_id_idx" ON "RenewalCollection"("subscriptionId", "startsAt", "id");

-- CreateIndex
CREATE INDEX "BillingHold_charge_createdAt_id_idx" ON "BillingHold"("charge", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "PaymentBarrier" ADD CONSTRAINT "PaymentBarrier_id_fkey" FOREIGN KEY ("id") REFERENCES "VerifiedPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestaurantMedia" ADD CONSTRAINT "RestaurantMedia_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantDomain" ADD CONSTRAINT "TenantDomain_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TenantDomain" ADD CHECK(state IN ('PENDING','VERIFIED','ACTIVE','REVOKED')
 AND (NOT canonical OR state='ACTIVE') AND (state NOT IN ('VERIFIED','ACTIVE') OR "verifiedAt" IS NOT NULL)
 AND host=lower(host) AND length(host)<=253);
CREATE UNIQUE INDEX one_claim ON "TenantDomain"(host) WHERE state<>'REVOKED';
CREATE UNIQUE INDEX one_canonical ON "TenantDomain"("restaurantId") WHERE canonical;
ALTER TABLE "RestaurantMedia" ADD CHECK(purpose IN ('logo','cover','favicon','gallery')
 AND octet_length(content) BETWEEN 1 AND 2097152);

-- Both sides take the same per-charge lock. A hold may arrive before the charge exists.
-- Publish a permanent, indexed stop on the initial payment under the activation lock.
CREATE FUNCTION link_payment_hold() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ref text; root_id text;
BEGIN
 IF TG_TABLE_NAME='VerifiedPayment' THEN ref:=NEW."providerCharge"; ELSE ref:=NEW.charge; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(ref,82));
 IF NOT EXISTS(SELECT 1 FROM "BillingHold" WHERE charge=ref) THEN RETURN NEW; END IF;
 SELECT id INTO root_id FROM "VerifiedPayment" WHERE "providerCharge"=ref;
 IF root_id IS NULL THEN
  SELECT j."subscriptionId" INTO root_id FROM "RenewalCapture" r JOIN "RenewalCollection" j USING(id) WHERE r.charge=ref;
 END IF;
 IF root_id IS NOT NULL THEN
  PERFORM id FROM "VerifiedPayment" WHERE id=root_id FOR UPDATE;
  INSERT INTO "PaymentBarrier"(id) VALUES(root_id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER retain_hold AFTER INSERT ON "BillingHold" FOR EACH ROW EXECUTE FUNCTION link_payment_hold();
CREATE TRIGGER retain_hold AFTER INSERT ON "VerifiedPayment" FOR EACH ROW EXECUTE FUNCTION link_payment_hold();
CREATE TRIGGER retain_hold AFTER INSERT ON "RenewalCapture" FOR EACH ROW EXECUTE FUNCTION link_payment_hold();
INSERT INTO "PaymentBarrier"(id)
 SELECT v.id FROM "VerifiedPayment" v JOIN "BillingHold" b ON b.charge=v."providerCharge"
 UNION SELECT c."subscriptionId" FROM "RenewalCapture" r JOIN "RenewalCollection" c USING(id)
 JOIN "BillingHold" b ON b.charge=r.charge;
CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE ON "PaymentBarrier" FOR EACH ROW EXECUTE FUNCTION commercial_immutable();
CREATE VIEW "OperationalHealth" AS
WITH backlog AS (
 SELECT 'Delivery' AS queue, "createdAt" AS queued FROM "DeliveryJob" WHERE state IN ('QUEUED','SENDING')
 UNION ALL SELECT 'Billing',"receivedAt" FROM "PaymentProviderEvent" WHERE domain='PLATFORM' AND status IN ('QUEUED','RETRY')
 UNION ALL SELECT 'Billing',"createdAt" FROM "RenewalCollection" WHERE state IN ('DUE','CONFIRMING','CAPTURED','FAILED')
 UNION ALL SELECT 'Billing',"createdAt" FROM "PaymentAttempt" WHERE state IN ('CREATING','PENDING','CAPTURED')
)
SELECT count(*) FILTER (WHERE queue='Delivery')::int AS delivery,
 count(*) FILTER (WHERE queue='Billing')::int AS billing,
 min(queued) AS oldest,
 (SELECT count(*)::int FROM "DeliveryJob" WHERE state='FAILED') AS failed,
 (SELECT count(*)::int FROM "BillingException" WHERE "reviewedAt" IS NULL) AS exceptions,
 (SELECT count(*)::int FROM "RequestLimit" WHERE "expiresAt"<=now()) AS expired
 FROM backlog;

-- Only fixed retention windows are available to the queue worker.
CREATE FUNCTION public.expire_operational_rows() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DELETE FROM public."RequestLimit" WHERE key IN (SELECT key FROM public."RequestLimit" WHERE "expiresAt"<now() LIMIT 500);
 DELETE FROM public."CommercialSession" WHERE digest IN (SELECT digest FROM public."CommercialSession" WHERE "expiresAt"<now()-interval '1 day' LIMIT 500);
 DELETE FROM public."SecurityTicket" WHERE id IN (SELECT id FROM public."SecurityTicket" WHERE "expiresAt"<now() LIMIT 500);
 DELETE FROM public."CommercialInvite" WHERE id IN (SELECT id FROM public."CommercialInvite" WHERE "expiresAt"<now()-interval '30 days' LIMIT 500);
 DELETE FROM public."DeliveryJob" WHERE id IN (SELECT id FROM public."DeliveryJob" WHERE "expiresAt"<now()-interval '30 days' LIMIT 500);
$$;
REVOKE ALL ON FUNCTION public.expire_operational_rows() FROM PUBLIC;
COMMIT;
