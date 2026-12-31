BEGIN;
CREATE TABLE "ServiceOffer" (
 id text PRIMARY KEY, code text NOT NULL,number int NOT NULL CHECK(number>0), family text NOT NULL,
 kind text, version int, state text NOT NULL, data jsonb NOT NULL,actor text NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT now(), UNIQUE(code,number),
 CHECK ((family='SERVICE')=(kind IS NOT NULL) AND (kind IS NULL)=(version IS NULL)),
 CHECK (state IN ('DRAFT','REVIEWED','PUBLISHED','SUSPENDED','WITHDRAWN','RETIRED')),
 FOREIGN KEY (kind,version) REFERENCES "AgentDefinition"(kind,version),UNIQUE(id,kind,version)
);
CREATE UNIQUE INDEX market_published ON "ServiceOffer"(code,(data->>'currency'),(data->>'interval')) WHERE state='PUBLISHED';
CREATE INDEX "ServiceOffer_state_createdAt_idx" ON "ServiceOffer"(state,"createdAt");
CREATE TABLE "ServicePass" (
 id text PRIMARY KEY,"restaurantId" text NOT NULL REFERENCES "Restaurant"(id),
 kind text NOT NULL,version int NOT NULL,"offerId" text NOT NULL,"bundleId" text NOT NULL REFERENCES "ServiceOffer"(id),
 pool text NOT NULL,source text NOT NULL CHECK(source IN ('MANUAL','TRIAL','SANDBOX')),
 "startsAt" timestamptz(3) NOT NULL,"endsAt" timestamptz(3) NOT NULL, state text NOT NULL DEFAULT 'ACTIVE',
 "subscriptionId" text,"revisionId" text,"periodId" text,marker text,actor text NOT NULL,evidence text NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE("restaurantId",id), UNIQUE("periodId",kind),
 CHECK("startsAt"<"endsAt" AND state IN ('ACTIVE','SUSPENDED','REVOKED')),
 CHECK(CASE WHEN source='SANDBOX' THEN num_nonnulls("subscriptionId","revisionId","periodId",marker)=4
 ELSE num_nonnulls("subscriptionId","revisionId","periodId",marker)=0 END),
 FOREIGN KEY ("subscriptionId","revisionId") REFERENCES "SubscriptionRevision"("subscriptionId",id),
 FOREIGN KEY ("offerId",kind,version) REFERENCES "ServiceOffer"(id,kind,version)
);
CREATE INDEX "ServicePass_restaurantId_kind_endsAt_idx" ON "ServicePass"("restaurantId",kind,"endsAt");
CREATE INDEX "ServicePass_pool_idx" ON "ServicePass"(pool);
ALTER TABLE "AgentInstance" ADD COLUMN "passId" text, ADD FOREIGN KEY("restaurantId","passId") REFERENCES "ServicePass"("restaurantId",id);
ALTER TABLE "AgentTask" ADD COLUMN "passId" text, ADD FOREIGN KEY("restaurantId","passId") REFERENCES "ServicePass"("restaurantId",id);
ALTER TABLE "AssistantUsage" ADD COLUMN "passId" text, ADD FOREIGN KEY("restaurantId","passId") REFERENCES "ServicePass"("restaurantId",id);
CREATE INDEX market_jobs ON "AgentTask"("passId",source) WHERE "passId" IS NOT NULL;
CREATE INDEX market_reasoning ON "AssistantUsage"("passId") WHERE "passId" IS NOT NULL;

CREATE FUNCTION market_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(OLD)-'state')<>(to_jsonb(NEW)-'state') OR
   (TG_TABLE_NAME='ServicePass' AND NOT ((OLD.state='ACTIVE' AND NEW.state IN ('SUSPENDED','REVOKED'))
     OR (OLD.state='SUSPENDED' AND NEW.state='REVOKED'))) OR
   (TG_TABLE_NAME='ServiceOffer' AND (OLD.state||'/'||NEW.state) NOT IN
    ('DRAFT/REVIEWED','REVIEWED/PUBLISHED','DRAFT/WITHDRAWN','REVIEWED/WITHDRAWN','PUBLISHED/SUSPENDED',
     'PUBLISHED/WITHDRAWN','SUSPENDED/RETIRED','WITHDRAWN/RETIRED'))
 THEN RAISE EXCEPTION 'Immutable service evidence'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_offer BEFORE UPDATE ON "ServiceOffer" FOR EACH ROW EXECUTE FUNCTION market_freeze();
CREATE TRIGGER freeze_pass BEFORE UPDATE ON "ServicePass" FOR EACH ROW EXECUTE FUNCTION market_freeze();

-- The web role cannot insert payment-backed evidence, even through the manual entry point.
CREATE FUNCTION market_manual(r text,o text,src text,lo timestamptz,hi timestamptz,who text,why text) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE k "ServiceOffer"; new_id text:=gen_random_uuid()::text;
BEGIN
 PERFORM id FROM "Restaurant" WHERE id=r AND type='CLIENT' AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR src NOT IN ('MANUAL','TRIAL') OR hi<=clock_timestamp() OR lo>=hi OR
   hi-lo>(CASE WHEN src='TRIAL' THEN interval '31 days' ELSE interval '366 days' END) THEN RETURN NULL; END IF;
 SELECT * INTO k FROM "ServiceOffer" WHERE id=o AND state='PUBLISHED' AND family='SERVICE' FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM "ServicePass" WHERE "restaurantId"=r AND kind=k.kind
    AND state<>'REVOKED' AND "startsAt"<hi AND "endsAt">lo) THEN RETURN NULL; END IF;
 INSERT INTO "ServicePass"(id,"restaurantId",kind,version,"offerId","bundleId",pool,source,"startsAt","endsAt",actor,evidence)
 VALUES(new_id,r,k.kind,k.version,o,o,new_id,src,lo,hi,who,why);
 RETURN new_id;
END $$;

-- A boolean projection. The caller never receives payment, account or merchant columns.
CREATE FUNCTION market_live(pid text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE g "ServicePass";
BEGIN
 SELECT * INTO g FROM "ServicePass" WHERE id=pid AND state='ACTIVE' AND "startsAt"<=clock_timestamp()
    AND "endsAt">clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM id FROM "ServiceOffer" WHERE id IN (g."offerId",g."bundleId") ORDER BY id FOR SHARE;
 IF EXISTS(SELECT FROM "ServiceOffer" WHERE id IN (g."offerId",g."bundleId") AND state NOT IN ('PUBLISHED','WITHDRAWN')) THEN RETURN false; END IF;
 IF g.source<>'SANDBOX' THEN RETURN g."offerId"=g."bundleId"; END IF;
 RETURN EXISTS(
  SELECT FROM "Subscription" s JOIN "CheckoutIntent" i ON i.id=s.id
  JOIN "PaymentSandbox" m ON m.id=g.marker AND m.merchant=i.merchant AND m."databaseName"=current_database()
  JOIN "Agreement" a ON a.id=i."agreementId" AND a."revisionId"=i."revisionId" AND a."customerId"=i."customerId"
  JOIN "PaidActivation" b ON b.id=s.id AND b."restaurantId"=g."restaurantId"
  JOIN "VerifiedPayment" v ON v.id=b.id AND v.currency=i.currency AND v.captured=i.expected
  JOIN "SubscriptionRevision" d ON d."subscriptionId"=s.id AND d.id=g."revisionId"
  WHERE s.id=g."subscriptionId" AND i."restaurantId"=g."restaurantId" AND i."providerMode"='TEST'
    AND i.domain='PLATFORM' AND current_database()='postgres' AND NOT s.stopped
    AND s."currentId"=g."revisionId" AND s.through=g."endsAt"
    AND EXISTS(SELECT FROM jsonb_array_elements(d.pricing->'market') x
      WHERE x#>>'{offer,id}'=g."bundleId" AND x->'services' @> jsonb_build_array(jsonb_build_object('id',g."offerId",'kind',g.kind,'version',g.version)))
    AND NOT EXISTS(SELECT FROM "PaymentBarrier" WHERE id=s.id)
    AND NOT EXISTS(SELECT FROM "RefundRequest" WHERE "paymentId"=s.id AND state NOT IN ('FAILED','REJECTED'))
    AND NOT EXISTS(SELECT FROM "BillingHold" WHERE merchant=i.merchant AND charge=v."providerCharge")
    AND CASE WHEN g."periodId"=s.id THEN d.id=i."revisionId" AND d.pricing=a.pricing AND EXISTS(
        SELECT FROM "ServicePeriod" t WHERE t.id=s.id AND t."startsAt"=g."startsAt" AND t."endsAt"=g."endsAt")
      ELSE EXISTS(SELECT FROM "RenewalPeriod" t JOIN "RenewalCapture" h USING(id) JOIN "RenewalCollection" j USING(id)
        WHERE t.id=g."periodId" AND j."subscriptionId"=s.id AND j."revisionId"=d.id AND j.state='PAID'
        AND h.captured=j.expected AND h.currency=j.currency AND t."restaurantId"=g."restaurantId"
        AND t."startsAt"=g."startsAt" AND t."endsAt"=g."endsAt" AND j."startsAt"=t."startsAt" AND j."endsAt"=t."endsAt"
        AND NOT EXISTS(SELECT FROM "BillingHold" WHERE merchant=i.merchant AND charge=h.charge)) END
 );
END $$;

-- Called only inside the existing per-restaurant admission lock, after replay detection.
CREATE FUNCTION market_capacity(pid text,origin text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE g "ServicePass"; cap record; used record;
BEGIN
 SELECT * INTO STRICT g FROM "ServicePass" WHERE id=pid;
 FOR cap IN SELECT id,data->'limits' lim FROM "ServiceOffer" WHERE id IN (g."offerId",g."bundleId") LOOP
  SELECT count(*) n,count(*) FILTER(WHERE j.source='HANDOFF') children,count(*) FILTER(WHERE j.source='OBJECTIVE') objectives,
    count(*) FILTER(WHERE j.state IN ('WAITING','QUEUED','RUNNING')) pending,
    count(*) FILTER(WHERE j."createdAt">=date_trunc('month',now(),'UTC')) monthly
    INTO used FROM "ServicePass" p JOIN "AgentTask" j ON j."passId"=p.id
    WHERE p.pool=g.pool AND (cap.id=g."bundleId" OR p.id=g.id);
  IF used.n>=(cap.lim->>'tasks')::int OR used.monthly>=(cap.lim->>'monthly')::int
    OR used.pending>=(cap.lim->>'concurrent')::int
    OR (origin='HANDOFF' AND used.children>=(cap.lim->>'children')::int)
    OR (origin='OBJECTIVE' AND used.objectives>=(cap.lim->>'objectives')::int) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION agent_allowed(p text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; needed_keys text[]; prefs jsonb; global_ctl "AgentControl"; c "AgentControl"; r text;
BEGIN
 SELECT * INTO a FROM "AgentInstance" WHERE id=p;
 IF NOT FOUND THEN RETURN false; END IF;
 r:=a."restaurantId";
 PERFORM id FROM "Restaurant" WHERE id=r AND status='ACTIVE' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT "enabledFeatures"::jsonb INTO prefs FROM "RestaurantProfile" WHERE "restaurantId"=r FOR SHARE;
 IF prefs IS NULL OR jsonb_typeof(prefs)<>'array' THEN RETURN false; END IF;
 SELECT * INTO global_ctl FROM "AgentControl" WHERE scope='*' FOR SHARE;
 SELECT * INTO c FROM "AgentControl" WHERE scope=r FOR SHARE;
 SELECT * INTO a FROM "AgentInstance" WHERE id=p FOR SHARE;
 IF c.scope IS NULL OR global_ctl.scope IS NULL OR c.paused OR global_ctl.paused OR NOT a.active OR NOT a.licensed OR
    coalesce((a.policy->>'level')::int,0) NOT BETWEEN 1 AND a.ceiling THEN RETURN false; END IF;
 IF a."passId" IS NOT NULL AND (NOT market_live(a."passId") OR NOT EXISTS(
   SELECT FROM "ServicePass" sp JOIN "ServiceOffer" o ON sp."offerId"=o.id
   WHERE sp.id=a."passId" AND sp.kind=a.kind AND sp.version=a.version
   AND sp."restaurantId"=r AND a.ceiling<=(o.data->>'ceiling')::int)) THEN RETURN false; END IF;
 IF a.version=5 AND a.kind='GENERAL_MANAGER' THEN
   IF a.policy->>'level' IS DISTINCT FROM '5' OR a.policy->'manager' IS NULL OR
     NOT EXISTS(SELECT FROM "RestaurantSettings" WHERE "restaurantId"=r AND "timeZone"=a.policy->>'zone' FOR SHARE)
     OR NOT EXISTS(SELECT FROM "CoordinationGate" WHERE scope='*' AND enabled FOR SHARE)
     OR NOT EXISTS(SELECT FROM "CoordinationGate" WHERE scope=r AND enabled FOR SHARE)
   THEN RETURN false; END IF;
 ELSIF a.version=2 AND a.kind IN ('BOOKKEEPING','CONTROLLER','PAYABLES','RECEIVABLES','RECONCILIATION','TAX_ASSISTANT','PAYROLL_FINANCE','INTERNAL_AUDIT') THEN
   IF a.policy#>>'{finance,scope}' IS DISTINCT FROM a.kind OR
    coalesce(a.policy#>>'{finance,currency}','') NOT IN ('AED','USD','EUR','GBP','SAR','QAR','EGP','INR','CAD','AUD','JPY','KRW','BHD','KWD','OMR')
    OR NOT EXISTS(SELECT FROM "BookPeriod" WHERE "restaurantId"=r AND id=a.policy#>>'{finance,periodId}'
        AND "thruDay"::date-"fromDay"::date BETWEEN 0 AND 365)
    OR NOT EXISTS(SELECT FROM "BookRule" WHERE "restaurantId"=r AND kind='BOOK' AND state='APPROVED')
   THEN RETURN false; END IF;
 ELSIF a.version=3 AND a.kind IN ('SCHEDULER','ATTENDANCE_OFFICER','LEAVE_COORDINATOR','HR_ADMIN','TRAINING','RECRUITMENT','PAYROLL_PREP') THEN
   IF a.policy#>>'{people,scope}' IS DISTINCT FROM a.kind
      OR a.policy#>>'{people,month}' IS NULL OR a.policy#>>'{people,week}' IS NULL
      OR NOT EXISTS(SELECT FROM "RestaurantSettings" WHERE "restaurantId"=r AND "timeZone"=a.policy->>'zone' FOR SHARE)
   THEN RETURN false; END IF;
 ELSIF a.version=4 AND a.kind IN ('RECEPTION','DIGITAL_WAITER','GUEST_SUPPORT','MARKETING','REPUTATION','LOYALTY','CATERING','MENU_ANALYST') THEN
   IF a.policy#>>'{guest,scope}' IS DISTINCT FROM a.kind OR a.policy#>>'{guest,from}' IS NULL
    OR a.policy#>>'{guest,to}' IS NULL OR a.policy#>>'{guest,currency}' IS NULL
    OR NOT EXISTS(SELECT FROM "RestaurantSettings" WHERE "restaurantId"=r AND "timeZone"=a.policy->>'zone' FOR SHARE)
    OR (a.kind='DIGITAL_WAITER' AND NOT EXISTS(SELECT FROM "AssistantSetting" WHERE "restaurantId"=r
      AND policy->>'enabled'='true' AND limits->>'enabled'='true' FOR SHARE))
   THEN RETURN false; END IF;
 ELSIF a.version<>1 OR a.kind NOT IN ('INVENTORY','PROCUREMENT','OPERATIONS','WORKFORCE','EXECUTIVE') THEN RETURN false; END IF;
 SELECT d.requires INTO needed_keys FROM "AgentDefinition" d WHERE d.kind=a.kind AND d.version=a.version;
 PERFORM id FROM "ModuleGrant" WHERE "restaurantId"=r AND "moduleKey"=ANY(needed_keys) ORDER BY id FOR SHARE;
 PERFORM key FROM "CommercialModule" WHERE key=ANY(needed_keys) ORDER BY key FOR SHARE;
 -- Match the catalog's fail-closed handling for cyclic prerequisites.
 IF EXISTS(WITH RECURSIVE reach(k,parent) AS (
  SELECT key,unnest(dependencies) FROM "CommercialModule" WHERE key=ANY(needed_keys)
  UNION SELECT x.k,unnest(m.dependencies) FROM reach x JOIN "CommercialModule" m ON m.key=x.parent WHERE m.key=ANY(needed_keys)
 ) SELECT FROM reach WHERE k=parent) THEN RETURN false; END IF;
 RETURN needed_keys IS NOT NULL AND NOT EXISTS (
   SELECT FROM unnest(needed_keys) k WHERE NOT prefs ? k OR NOT EXISTS (
    SELECT FROM "CommercialModule" m JOIN "ModuleGrant" h ON h."moduleKey"=m.key
    WHERE m.key=k AND m.availability='AVAILABLE' AND m.dependencies <@ needed_keys
     AND h."restaurantId"=r AND h.state='ACTIVE' AND h."startsAt"<=clock_timestamp()
     AND (h."expiresAt" IS NULL OR h."expiresAt">clock_timestamp())
     AND CASE WHEN r='demo-restaurant' THEN h.source='DEMO' ELSE (h.source IN ('MANUAL','TRIAL') AND NOT EXISTS(
       SELECT FROM "ServicePass" z WHERE z.id=a."passId" AND z.source='SANDBOX')) OR EXISTS(
       SELECT FROM "ServicePass" g WHERE g.id=a."passId" AND g.source='SANDBOX'
       AND h."startsAt"=g."startsAt" AND h."expiresAt"=g."endsAt"
       AND ((h.source='SANDBOX' AND h."paidActivationId"=g."periodId") OR
            (h.source='RENEWAL' AND h."renewalId"=g."periodId"))) END));
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $$;

CREATE OR REPLACE FUNCTION agent_enqueue(p text, origin text, token text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; c "AgentControl"; gid int; job text; since timestamptz; stamp timestamptz:=clock_timestamp();
BEGIN
 IF NOT agent_allowed(p) THEN RETURN NULL; END IF;
 SELECT * INTO a FROM "AgentInstance" WHERE id=p;
 IF (a.version=5) IS DISTINCT FROM (origin='OBJECTIVE') THEN RETURN NULL; END IF;
 SELECT revision INTO gid FROM "AgentControl" WHERE scope='*';
 SELECT * INTO c FROM "AgentControl" WHERE scope=a."restaurantId";
 PERFORM pg_advisory_xact_lock(hashtextextended('agents:'||c.scope,0));
 SELECT id INTO job FROM "AgentTask" WHERE principal=p AND "triggerKey"=origin||':'||token;
 IF FOUND THEN RETURN job; END IF;
 IF a."passId" IS NOT NULL AND (NOT market_live(a."passId") OR NOT market_capacity(a."passId",origin)) THEN RETURN NULL; END IF;
 since:=date_trunc('month',stamp,'UTC');
 IF (SELECT count(*) FROM "AgentTask" WHERE "restaurantId"=c.scope AND "createdAt">=since)>=c.quota OR
    (SELECT count(*) FROM "AgentTask" WHERE principal=p AND "createdAt">=since)>=a.quota OR
    (SELECT count(*) FROM "AgentTask" WHERE principal=p AND state IN ('QUEUED','RUNNING','WAITING'))>=8 THEN RETURN NULL; END IF;
 INSERT INTO "AgentTask" ("restaurantId",principal,revision,"globalRev","tenantRev",source,"triggerKey",state,attempts,due,"createdAt","passId")
 VALUES(c.scope,p,a.revision,gid,c.revision,origin,origin||':'||token,CASE WHEN origin='OBJECTIVE' THEN 'WAITING' ELSE 'QUEUED' END,0,stamp,stamp,a."passId") RETURNING id INTO job;
 RETURN job;
END $$;


CREATE OR REPLACE FUNCTION agent_current(t "AgentTask") RETURNS boolean LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM "AgentInstance" a JOIN "AgentControl" c ON c.scope=a."restaurantId" JOIN "AgentControl" g ON g.scope='*'
 WHERE a.id=t.principal AND a."restaurantId"=t."restaurantId" AND a.revision=t.revision AND c.revision=t."tenantRev" AND g.revision=t."globalRev"
 AND a."passId" IS NOT DISTINCT FROM t."passId" AND (a."passId" IS NULL OR agent_allowed(a.id)))
$$;
REVOKE ALL ON FUNCTION market_manual(text,text,text,timestamptz,timestamptz,text,text),market_live(text),market_capacity(text,text),market_freeze() FROM PUBLIC;
COMMIT;
