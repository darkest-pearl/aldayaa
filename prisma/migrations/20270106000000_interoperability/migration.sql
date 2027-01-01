BEGIN;
-- The previous check had no explicit name. Replace only its module branch.
DO $$
DECLARE cn text;
BEGIN
 SELECT conname INTO STRICT cn FROM pg_constraint WHERE conrelid='"QuoteRevision"'::regclass AND contype='c'
  AND pg_get_constraintdef(oid) LIKE '%cardinality(modules)%';
 EXECUTE format('ALTER TABLE "QuoteRevision" DROP CONSTRAINT %I',cn);
END $$;
ALTER TABLE "QuoteRevision" ADD CONSTRAINT revision_lines CHECK (
 number>0 AND "interval" IN ('MONTHLY','ANNUAL') AND "expiresAt">"createdAt" AND
 (cardinality(modules)>0 OR (coalesce(jsonb_array_length(pricing->'market'),0)>0 AND pricing ? 'items'
 AND pricing->'items'='[]'::jsonb AND pricing @? '$.market[*].services[*].data.connection.mode ? (@ == "EXTERNAL")'
 AND NOT pricing @? '$.market[*].services[*] ? (!exists(@.data.connection.mode) || @.data.connection.mode != "EXTERNAL")')));
DO $$
DECLARE cn text;
BEGIN
 SELECT conname INTO STRICT cn FROM pg_constraint WHERE conrelid='"CheckoutIntent"'::regclass AND contype='c'
  AND pg_get_constraintdef(oid) LIKE '%cardinality(modules)%';
 EXECUTE format('ALTER TABLE "CheckoutIntent" DROP CONSTRAINT %I',cn);
END $$;
ALTER TABLE "CheckoutIntent" ADD CONSTRAINT checkout_bounds CHECK (
 expected BETWEEN 1 AND 99999999 AND currency IN ('AED','USD') AND "interval" IN ('MONTHLY','ANNUAL')
 AND provider='stripe' AND "providerMode"='TEST' AND domain='PLATFORM');
CREATE FUNCTION check_standalone_checkout() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF cardinality(NEW.modules)=0 AND NOT EXISTS(
  SELECT FROM "Agreement" a JOIN "QuoteRevision" q ON q.id=a."revisionId"
  WHERE a.id=NEW."agreementId" AND q.id=NEW."revisionId" AND a."customerId"=NEW."customerId"
   AND q.modules=NEW.modules AND a.modules=q.modules AND q.pricing=a.pricing
   AND current_database()='postgres' AND EXISTS(SELECT FROM "PaymentSandbox" WHERE merchant=NEW.merchant AND "databaseName"=current_database())
 ) THEN RAISE EXCEPTION 'standalone agreement required'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION check_standalone_checkout() FROM PUBLIC;
CREATE TRIGGER standalone_intent BEFORE INSERT OR UPDATE ON "CheckoutIntent" FOR EACH ROW EXECUTE FUNCTION check_standalone_checkout();
CREATE TABLE "IntegrationGate" (
 id text PRIMARY KEY, paused boolean NOT NULL, revision int NOT NULL CHECK(revision>0),
 daily int NOT NULL CHECK(daily BETWEEN 0 AND 200), "maxRows" int NOT NULL CHECK("maxRows" BETWEEN 1 AND 256)
);
CREATE TABLE "DataFeed" (
 id text PRIMARY KEY, "restaurantId" text NOT NULL REFERENCES "Restaurant"(id), provider text NOT NULL,
 domain text NOT NULL, version int NOT NULL DEFAULT 1 CHECK(version=1), state text NOT NULL,
 revision int NOT NULL DEFAULT 1, current text, "lastSuccess" timestamptz(3), "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE("restaurantId",id), CHECK(state IN ('INSTALLED','AUTHORIZED','SUSPENDED','REVOKED','RETIRED')),
 CHECK(domain IN ('STOCK','BUY','SALES','TABLES','COVER','BOOK') AND (provider='FILE' OR
 (provider,domain) IN (('INVENTORY','STOCK'),('PROCUREMENT','BUY'),('POS','SALES'),('RESERVATIONS','TABLES'),('WORKFORCE','COVER'),('ACCOUNTING','BOOK'))))
);
CREATE UNIQUE INDEX authoritative_domain ON "DataFeed"("restaurantId",domain) WHERE state='AUTHORIZED';
CREATE INDEX feed_scope ON "DataFeed"("restaurantId",domain);
CREATE TABLE "SyncBatch" (
 id text PRIMARY KEY, "restaurantId" text NOT NULL, "feedId" text NOT NULL,
 sequence int NOT NULL, epoch text NOT NULL, base text, state text NOT NULL,
 cursor int NOT NULL DEFAULT 0, tries int NOT NULL DEFAULT 0, size int NOT NULL CHECK(size BETWEEN 1 AND 256),
 scenario text NOT NULL, zone text NOT NULL, currency text NOT NULL, period text NOT NULL,
 observed timestamptz(3) NOT NULL, due timestamptz(3) NOT NULL, records jsonb NOT NULL, facts jsonb,
 FOREIGN KEY("restaurantId","feedId") REFERENCES "DataFeed"("restaurantId",id),
 UNIQUE("feedId",sequence), UNIQUE("feedId",id),
 CHECK(state IN ('READY','RETRY','DEAD','CANCELLED','COMPLETE')),
 CHECK(state<>'COMPLETE' OR (facts IS NOT NULL AND jsonb_array_length(records)=size))
);
ALTER TABLE "DataFeed" ADD FOREIGN KEY(id,current) REFERENCES "SyncBatch"("feedId",id) DEFERRABLE INITIALLY DEFERRED;
CREATE UNIQUE INDEX one_sync ON "SyncBatch"("feedId") WHERE state IN ('READY','RETRY');
CREATE INDEX sync_usage ON "SyncBatch"("restaurantId",observed);
CREATE INDEX sync_queue ON "SyncBatch"(state,due);
CREATE TABLE "IntegrationLog" (
 id text PRIMARY KEY, scope text NOT NULL, actor text NOT NULL, operation text NOT NULL, ref text NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX integration_history ON "IntegrationLog"(scope,"createdAt");
CREATE TRIGGER freeze_batch BEFORE UPDATE OR DELETE ON "SyncBatch" FOR EACH ROW
 WHEN (OLD.state IN ('DEAD','CANCELLED','COMPLETE')) EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER freeze_integration_log BEFORE UPDATE OR DELETE ON "IntegrationLog" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

-- Reconciliation compares a complete SKU set, never adds observations to native stock.
CREATE INDEX integration_sku ON "InventoryItem"("restaurantId",sku) WHERE "isActive";
CREATE FUNCTION stock_match(r text, payload jsonb) RETURNS boolean LANGUAGE sql AS $$
 WITH stock AS (SELECT sku,unit,"currentStock" balance,"reorderLevel" minimum FROM "InventoryItem"
  WHERE "restaurantId"=r AND "isActive" LIMIT 257)
 SELECT count(*)=jsonb_array_length(payload) AND count(DISTINCT sku)=count(*) AND
 coalesce(bool_and(coalesce(v IS NOT NULL AND unit IN ('g','kg','each')
  AND (CASE unit WHEN 'kg' THEN 'g' ELSE unit END)=v->>'unit'
  AND balance::numeric*(CASE unit WHEN 'kg' THEN 1000 ELSE 1 END)=(v->>'balance')::numeric
  AND minimum::numeric*(CASE unit WHEN 'kg' THEN 1000 ELSE 1 END)=(v->>'minimum')::numeric,false)),false)
 FROM stock FULL JOIN jsonb_array_elements(payload) v ON sku=v->>'externalId'
$$;
CREATE FUNCTION integration_epoch(f "DataFeed") RETURNS text LANGUAGE plpgsql AS $$
DECLARE ver text; n int; stop boolean;
BEGIN
 PERFORM id FROM "IntegrationGate" WHERE id IN ('*','R:'||f."restaurantId",'V:'||f.provider||':1') ORDER BY id FOR SHARE;
 SELECT count(*),bool_or(paused),string_agg(revision::text,':' ORDER BY id) INTO n,stop,ver
 FROM "IntegrationGate" WHERE id IN ('*','R:'||f."restaurantId",'V:'||f.provider||':1');
 IF n<>3 OR stop OR f.state<>'AUTHORIZED' THEN RETURN NULL; END IF;
 RETURN f.revision::text||':'||ver;
END $$;
CREATE FUNCTION integration_valid(a "AgentInstance", spec jsonb) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE f "DataFeed"; j "SyncBatch"; cfg jsonb:=a.policy->'connection';
BEGIN
 IF current_database()<>'postgres' OR cfg IS NULL OR a."passId" IS NULL OR a.ceiling<>1 OR
    NOT EXISTS(SELECT FROM "PaymentSandbox" WHERE "databaseName"=current_database() AND id=cfg->>'sandbox') THEN RETURN false; END IF;
 SELECT * INTO f FROM "DataFeed" WHERE id=cfg->>'feed' AND "restaurantId"=a."restaurantId"
  AND domain=spec->>'domain' AND version=(spec->>'version')::int AND (spec->'providers') ? provider FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO j FROM "SyncBatch" WHERE id=f.current AND id=cfg->>'batch' AND "feedId"=f.id AND "restaurantId"=a."restaurantId"
  AND state='COMPLETE' AND epoch=integration_epoch(f) AND observed<=clock_timestamp() AND observed>clock_timestamp()-interval '60 minutes'
  AND period=(clock_timestamp() AT TIME ZONE zone)::date::text
  AND EXISTS(SELECT FROM "RestaurantSettings" s WHERE s."restaurantId"=f."restaurantId" AND s."timeZone"=zone FOR SHARE)
  AND EXISTS(SELECT FROM "RestaurantProfile" p WHERE p."restaurantId"=f."restaurantId" AND p.currency="SyncBatch".currency);
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN j.zone=a.policy->>'zone' AND (spec->>'mode'='EXTERNAL' OR
   (spec->>'mode'='HYBRID' AND a.kind='INVENTORY' AND stock_match(f."restaurantId",j.records)));
END $$;
-- Only minimized facts leave the canonical evidence ledger.
CREATE FUNCTION integration_facts(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE data jsonb; issues int;
BEGIN
 SELECT j.facts||jsonb_build_object('provider',f.provider,'domain',f.domain,'edition',f.version,
   'sequence',j.sequence,'observed',j.observed,'batch',j.id,'mode',a.policy#>>'{connection,mode}')
 INTO STRICT data FROM "DataFeed" f JOIN "SyncBatch" j ON f.current=j.id AND j."feedId"=f.id
 WHERE f."restaurantId"=a."restaurantId" AND j.id=a.policy#>>'{connection,batch}';
 issues:=CASE a.kind WHEN 'INVENTORY' THEN (data->>'short')::int
  WHEN 'PROCUREMENT' THEN (data->>'overdue')::int WHEN 'OPERATIONS' THEN (data->>'delayed')::int
  WHEN 'CONTROLLER' THEN (data->>'deficits')::int WHEN 'RECEPTION' THEN (data->>'conflicts')::int
  WHEN 'WORKFORCE' THEN (data->>'gaps')::int WHEN 'MENU_ANALYST' THEN (data->>'loss')::int
  WHEN 'EXECUTIVE' THEN (data->>'loss')::int+(data->>'delayed')::int END;
 IF issues IS NULL THEN RAISE EXCEPTION 'incompatible'; END IF;
 RETURN data||jsonb_build_object('issues',issues,'recommendation',CASE WHEN issues>0 THEN a.kind ELSE 'MONITOR' END);
END $$;
REVOKE ALL ON FUNCTION integration_valid("AgentInstance",jsonb), integration_facts("AgentInstance"),integration_epoch("DataFeed"),stock_match(text,jsonb) FROM PUBLIC;
CREATE OR REPLACE FUNCTION agent_allowed(p text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE spec jsonb; a "AgentInstance"; needed_keys text[]; prefs jsonb; global_ctl "AgentControl"; c "AgentControl"; r text;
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
 SELECT o.data->'connection' INTO spec FROM "ServicePass" sp JOIN "ServiceOffer" o ON o.id=sp."offerId" WHERE sp.id=a."passId";
 IF spec IS NOT NULL THEN
   IF NOT coalesce(integration_valid(a,spec),false) THEN RETURN false; END IF;
   IF spec->>'mode'='EXTERNAL' THEN RETURN true; END IF;
 ELSIF a.policy ? 'connection' THEN RETURN false; END IF;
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
CREATE OR REPLACE FUNCTION manager_facts(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql SET jit=off AS $$
DECLARE d jsonb; extra jsonb:='{}'; f jsonb;
BEGIN
 IF a.policy ? 'connection' THEN RETURN integration_facts(a); END IF;
 d:=CASE WHEN a.version=4 THEN guest_projection(a) WHEN a.version=3 THEN people_projection(a)
  WHEN a.version=2 THEN finance_projection(a) WHEN a.kind IN ('INVENTORY','PROCUREMENT') THEN agent_stock(a)
  WHEN a.kind='WORKFORCE' THEN agent_coverage(a) WHEN a.kind='OPERATIONS' THEN agent_operations(a) END;
 IF d IS NULL THEN RAISE EXCEPTION 'no review'; END IF;
 f:=d->'facts';
 IF a.kind IN ('INVENTORY','PROCUREMENT') THEN
  SELECT jsonb_build_object(
    'short',count(*) FILTER(WHERE (v->>'shortage')::boolean OR (v->>'gap')::numeric>0 OR (v->>'stock')::numeric<=(v->>'threshold')::numeric),
    'pending',count(*) FILTER(WHERE (v->>'open')::int>0),
    'overlap',count(*) FILTER(WHERE (v->>'open')::int>0 AND ((v->>'shortage')::boolean OR (v->>'stock')::numeric<=(v->>'threshold')::numeric)),
    'forecast',CASE WHEN a.kind='INVENTORY' THEN count(v->>'forecast') END,
    'supplier',CASE WHEN a.kind='PROCUREMENT' THEN count(v->>'supplier') END,
    'terms',CASE WHEN a.kind='PROCUREMENT' THEN count(*) FILTER(WHERE jsonb_array_length(v->'terms')>0) END,
    'sample',jsonb_array_length(d->'rows'),'total',d->'total') INTO extra FROM jsonb_array_elements(d->'rows') v;
 ELSIF a.kind='WORKFORCE' THEN
  extra:=jsonb_build_object('gaps',d->'issues','target',d->'target');
 END IF;
 RETURN jsonb_strip_nulls(extra||jsonb_build_object('issues',d->'issues','zone',a.policy->>'zone',
  'currency',d->'currency','week',d->'week','month',d->'month',
  -- The staffing projection orders its seven coverage rows by local day.
  'from',CASE WHEN a.kind='WORKFORCE' THEN d#>'{rows,0,day}' ELSE d->'from' END,
  'to',CASE WHEN a.kind='WORKFORCE' THEN d#>'{rows,-1,day}' ELSE d->'to' END,
  'delayed',coalesce(f->'delayed',d->'late'),'pendingBookings',coalesce(f->'pending',d->'bookings'),
  'upcoming',f->'upcoming','conflicts',f->'conflicts','recurring',f->'recurring','urgent',f->'urgent',
  'missingCosts',f->'missing','gaps',coalesce(f->'gaps',extra->'gaps'),'ready',f->'ready',
  'unposted',d->'unposted','severity',d->'severity'));
END $$;
CREATE OR REPLACE FUNCTION agent_run(job text,ticket text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE root_id text; deadline_at timestamptz; t "AgentTask"; a "AgentInstance"; report jsonb; item jsonb; level_no int; started timestamptz:=clock_timestamp(); category text; final_state text; suppressed int:=0; prepared int:=0;
BEGIN
 SELECT s.root,p.deadline INTO root_id,deadline_at FROM "ManagerStep" s JOIN "ManagerPlan" p ON s.root=p.id
   JOIN "AgentTask" j ON j.id=p.id WHERE s.id=job AND j.state='WAITING' FOR UPDATE OF j;
 SELECT * INTO t FROM "AgentTask" WHERE id=job AND state='RUNNING' AND lease=ticket AND expires>started FOR UPDATE;
 IF NOT FOUND THEN RETURN 'IGNORED'; END IF;
 BEGIN
  IF NOT agent_allowed(t.principal) OR NOT agent_current(t) OR t."createdAt"<started-interval '24 hours' THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
  SELECT * INTO a FROM "AgentInstance" WHERE id=t.principal;
  IF t.source='HANDOFF' THEN
   IF root_id IS NULL OR NOT manager_current(root_id) OR deadline_at<=clock_timestamp() THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
   report:=manager_facts(a);
   IF deadline_at<=clock_timestamp() OR NOT manager_current(root_id) THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
   IF clock_timestamp()>=t.expires OR clock_timestamp()-started>interval '8 seconds' THEN RAISE EXCEPTION 'deadline'; END IF;
   UPDATE "AgentTask" SET state='REVIEWED',output=jsonb_build_object('facts',report,'queueMs',greatest(0,round(extract(epoch FROM started-t."createdAt")*1000))),
    latency=ceil(extract(epoch FROM clock_timestamp()-started)*1000),finished=clock_timestamp(),lease=NULL,expires=NULL WHERE id=job;
   RETURN 'DONE';
  END IF;
  IF a.policy ? 'connection' THEN
   report:=integration_facts(a);
   IF NOT agent_allowed(a.id) OR NOT agent_current(t) OR clock_timestamp()>=t.expires THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
   UPDATE "AgentTask" SET state='DONE',output=jsonb_build_object('source','CONNECTED','facts',report,
    'issues',report->'issues','queueMs',greatest(0,round(extract(epoch FROM started-t."createdAt")*1000))),
    latency=ceil(extract(epoch FROM clock_timestamp()-started)*1000),finished=clock_timestamp(),lease=NULL,expires=NULL WHERE id=job;
   RETURN 'DONE';
  END IF;
  level_no:=(a.policy->>'level')::int;
  IF a.version IN (2,3,4) THEN
   report:=CASE WHEN a.version=4 THEN guest_projection(a) WHEN a.version=3 THEN people_projection(a) ELSE finance_projection(a) END;category:=report->>'category';
   IF level_no=1 THEN
    IF a.version=4 THEN report:=jsonb_set(report,'{rows}',coalesce((SELECT jsonb_agg(v-'reason' ORDER BY n)
      FROM jsonb_array_elements(report->'rows') WITH ORDINALITY q(v,n)),'[]')); END IF;
    IF a.kind IN ('SCHEDULER','PAYROLL_PREP') THEN report:=jsonb_set(report,'{rows}','[]'); END IF;
    report:=jsonb_set(report-'category','{rows}',coalesce((SELECT jsonb_agg(v-'action'-'proposal'-'template'-'suggested'-'lines'-'candidate' ORDER BY n)
      FROM jsonb_array_elements(report->'rows') WITH ORDINALITY q(v,n)),'[]'));
   END IF;
  ELSE CASE a.kind
   WHEN 'INVENTORY' THEN report:=agent_stock(a);category:='VERIFY';
   WHEN 'PROCUREMENT' THEN report:=agent_stock(a);category:='DRAFT';
   WHEN 'OPERATIONS' THEN report:=agent_operations(a);category:='FOLLOW';
   WHEN 'WORKFORCE' THEN report:=agent_coverage(a);category:='COVER';
   WHEN 'EXECUTIVE' THEN report:=agent_brief(a);category:='BRIEF';
  END CASE; END IF;
  IF NOT agent_allowed(t.principal) OR NOT agent_current(t) THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
  report:=report||jsonb_build_object('zone',a.policy->>'zone','level',level_no,'asOf',started,'source',a.kind,
    'modelRequests',0,'estimatedTokens',0,'reportedTokens',0,'recommendation',CASE WHEN level_no>=2 AND (report->>'issues')::int>0 THEN category END);
  IF level_no>=3 AND ((report->>'issues')::int>0 OR (a.kind='PAYROLL_PREP' AND report#>>'{facts,ready}'='true')) THEN
   IF a.version IN (2,3,4) THEN
    FOR item IN SELECT value FROM jsonb_array_elements(report->'rows') WHERE value ? 'action' LIMIT (CASE a.version WHEN 3 THEN 100 WHEN 4 THEN 30 ELSE 10 END) LOOP
     IF EXISTS(SELECT FROM "AgentAction" z JOIN "AgentTask" q ON z."taskId"=q.id AND q."restaurantId"=z."restaurantId"
      WHERE z."restaurantId"=a."restaurantId" AND z.type=item->>'action' AND (z.state='OPEN' OR (a.version=4 AND z.state IN ('ACCEPTED','MODIFIED','REJECTED'))) AND z.detail=item
      AND q.principal=a.id AND q.finished>now()-interval '24 hours' AND agent_current(q)
      AND (a.version IN (3,4) OR z.type IN ('MATCH','JOURNAL') OR q.output->'facts'=report->'facts') AND q.output->>'periodState' IS NOT DISTINCT FROM report->>'periodState' AND q.output->>'day'=report->>'day') THEN
      suppressed:=suppressed+1;
     ELSE
      INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,item->>'action',item,'OPEN');
      prepared:=prepared+1;
      EXIT WHEN a.version=4 AND prepared>=10;
     END IF;
    END LOOP;
   ELSIF category IN ('VERIFY','DRAFT') THEN
    FOR item IN SELECT value FROM jsonb_array_elements(report->'rows') WHERE (value->>'priority')::int<3 LIMIT 5 LOOP
     INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state)
     VALUES (a."restaurantId",job,CASE WHEN category='DRAFT' AND (item->>'gap')::numeric<=0 THEN 'FOLLOW' ELSE category END,item,'OPEN');
    END LOOP;
   ELSE
    INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,category,jsonb_build_object('issues',report->'issues'),'OPEN');
   END IF;
  END IF;
  report:=report||jsonb_build_object('suppressed',suppressed,'queueMs',greatest(0,round(extract(epoch FROM started-t."createdAt")*1000)));
  IF level_no=4 THEN
   INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,'NOTICE',CASE WHEN a.version IN (2,3,4) OR a.kind='EXECUTIVE' THEN '{}'::jsonb ELSE jsonb_build_object('issues',report->'issues') END,'NOTICE');
  END IF;
  IF clock_timestamp()>=t.expires OR clock_timestamp()-started>interval '8 seconds' THEN RAISE EXCEPTION 'deadline'; END IF;
  UPDATE "AgentTask" SET state='DONE',output=report,latency=ceil(extract(epoch FROM clock_timestamp()-started)*1000),finished=clock_timestamp(),lease=NULL,expires=NULL,failure=NULL WHERE id=job;
  RETURN 'DONE';
 EXCEPTION WHEN SQLSTATE 'A0001' THEN
  UPDATE "AgentTask" SET state='STALE',finished=clock_timestamp(),lease=NULL,expires=NULL,failure='ACCESS_OR_AGE' WHERE id=job;
  RETURN 'STALE';
 WHEN OTHERS THEN
  final_state:=CASE WHEN t.attempts>=3 THEN 'FAILED' ELSE 'QUEUED' END;
  UPDATE "AgentTask" SET state=final_state,finished=CASE WHEN final_state='FAILED' THEN clock_timestamp() END,
  lease=NULL,expires=NULL,due=clock_timestamp()+make_interval(secs=>attempts*15),failure='PROCESSING' WHERE id=job;
  RETURN final_state;
 END;
END $$;
COMMIT;
