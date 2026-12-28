BEGIN;
CREATE TABLE "AgentDefinition" (
  "kind" text NOT NULL,
  "version" integer NOT NULL,
  "department" text NOT NULL,
  "requires" text[] NOT NULL,
  "capabilities" text[] NOT NULL,
  PRIMARY KEY ("kind","version")
);
CREATE TABLE "AgentControl" (
  "scope" text NOT NULL PRIMARY KEY,
  "paused" boolean NOT NULL,
  "quota" integer NOT NULL,
  "revision" integer NOT NULL,
  CHECK(quota BETWEEN 0 AND 50000)
);
CREATE TABLE "AgentInstance" (
  "id" text NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "restaurantId" text NOT NULL,
  "kind" text NOT NULL,
  "version" integer NOT NULL,
  "revision" integer NOT NULL,
  "licensed" boolean NOT NULL,
  "active" boolean NOT NULL,
  "ceiling" integer NOT NULL,
  "quota" integer NOT NULL,
  "policy" jsonb NOT NULL,
  "nextTick" timestamptz(3) NOT NULL,
  UNIQUE ("restaurantId","id"),
  UNIQUE ("restaurantId","kind"),
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY(kind,version) REFERENCES "AgentDefinition"(kind,version),
  CHECK(ceiling BETWEEN 1 AND 4 AND quota BETWEEN 0 AND 10000 AND (licensed OR NOT active))
);
CREATE TABLE "AgentAudit" (
  "id" text NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "scope" text NOT NULL,
  "actor" text NOT NULL,
  "operation" text NOT NULL,
  "principal" text,
  "revision" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TABLE "AgentTask" (
  "id" text NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "restaurantId" text NOT NULL,
  "principal" text NOT NULL,
  "revision" integer NOT NULL,
  "globalRev" integer NOT NULL,
  "tenantRev" integer NOT NULL,
  "source" text NOT NULL,
  "triggerKey" text NOT NULL,
  "state" text NOT NULL,
  "attempts" integer NOT NULL,
  "lease" text,
  "expires" timestamptz(3),
  "due" timestamptz(3) NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
  "finished" timestamptz(3),
  "output" jsonb,
  "latency" integer,
  "failure" text,
  UNIQUE ("restaurantId","id"),
  UNIQUE ("principal","triggerKey"),
  FOREIGN KEY ("restaurantId",principal) REFERENCES "AgentInstance"("restaurantId",id),
  CHECK(state IN ('QUEUED','RUNNING','DONE','FAILED','CANCELLED','STALE') AND attempts BETWEEN 0 AND 3 AND source IN ('MANUAL','EVENT','DAILY'))
);
CREATE TABLE "AgentAction" (
  "id" text NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "restaurantId" text NOT NULL,
  "taskId" text NOT NULL,
  "type" text NOT NULL,
  "detail" jsonb NOT NULL,
  "state" text NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
  "decided" timestamptz(3),
  "reviewer" text,
  "note" text,
  "closed" timestamptz(3),
  FOREIGN KEY ("restaurantId","taskId") REFERENCES "AgentTask"("restaurantId",id),
  CHECK(type IN ('VERIFY','DRAFT','FOLLOW','COVER','BRIEF','NOTICE') AND state IN ('OPEN','ACCEPTED','MODIFIED','REJECTED','NOTICE'))
);
CREATE INDEX "AgentInstance_nextTick_idx" ON "AgentInstance" ("nextTick");
CREATE INDEX "AgentAudit_scope_createdAt_idx" ON "AgentAudit" ("scope","createdAt");
CREATE INDEX "AgentTask_state_due_idx" ON "AgentTask" ("state","due");
CREATE INDEX "AgentTask_restaurantId_createdAt_idx" ON "AgentTask" ("restaurantId","createdAt");
CREATE INDEX "AgentTask_principal_createdAt_idx" ON "AgentTask" ("principal","createdAt");
CREATE INDEX "AgentAction_restaurantId_state_createdAt_idx" ON "AgentAction" ("restaurantId","state","createdAt");
CREATE INDEX "AgentAction_taskId_idx" ON "AgentAction" ("taskId");
CREATE INDEX agent_lease ON "AgentTask"(expires) WHERE state='RUNNING';
CREATE INDEX agent_event_shift ON "WorkShift"("restaurantId","createdAt");
CREATE INDEX agent_event_service ON "ServiceEvent"("restaurantId","createdAt") WHERE "orderId" IS NOT NULL;
CREATE INDEX agent_brief_sources ON "AgentTask"("restaurantId",finished) WHERE state='DONE';
CREATE INDEX agent_event_stock ON "InventoryMovement"("restaurantId","createdAt");
CREATE INDEX agent_event_purchase ON "PurchaseRequest"("restaurantId","updatedAt");

INSERT INTO "AgentDefinition" VALUES
 ('INVENTORY',1,'Stock','{WEBSITE,INVENTORY,SUPPLIER_REQUESTS,MENU,ONLINE_ORDERING,RECIPE_CONSUMPTION}','{STOCK,WASTE,DEMAND,VERIFY}'),
 ('PROCUREMENT',1,'Supply','{WEBSITE,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING}','{PENDING,TERMS,HISTORY,DRAFT}'),
 ('OPERATIONS',1,'Service','{WEBSITE,MENU,ONLINE_ORDERING,KITCHEN_QUEUE,RESERVATIONS}','{TICKETS,DELAYS,BOOKINGS,FOLLOW}'),
 ('WORKFORCE',1,'People','{WEBSITE,EMPLOYEE_MANAGEMENT,MENU,ONLINE_ORDERING}','{DEMAND,COVER}'),
 ('EXECUTIVE',1,'Management','{WEBSITE}','{BRIEF}');
INSERT INTO "AgentControl" VALUES ('*',false,0,1);
CREATE TRIGGER agent_audit_frozen BEFORE UPDATE OR DELETE ON "AgentAudit" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER agent_catalog_frozen BEFORE UPDATE OR DELETE ON "AgentDefinition" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER agent_result_frozen BEFORE UPDATE OR DELETE ON "AgentTask" FOR EACH ROW WHEN (OLD.state IN ('DONE','FAILED','STALE','CANCELLED')) EXECUTE FUNCTION preserve_ticket();

-- The credential-free worker deliberately accepts only manual, trial and demo sources.
-- Require the full dependency closure and the same configured profile as the web gate.
CREATE FUNCTION agent_allowed(p text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; needed_keys text[]; prefs jsonb; g "AgentControl"; c "AgentControl"; r text;
BEGIN
 SELECT * INTO a FROM "AgentInstance" WHERE id=p;
 IF NOT FOUND THEN RETURN false; END IF;
 r:=a."restaurantId";
 PERFORM id FROM "Restaurant" WHERE id=r AND status='ACTIVE' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT "enabledFeatures"::jsonb INTO prefs FROM "RestaurantProfile" WHERE "restaurantId"=r FOR SHARE;
 IF prefs IS NULL OR jsonb_typeof(prefs)<>'array' THEN RETURN false; END IF;
 SELECT * INTO g FROM "AgentControl" WHERE scope='*' FOR SHARE;
 SELECT * INTO c FROM "AgentControl" WHERE scope=r FOR SHARE;
 SELECT * INTO a FROM "AgentInstance" WHERE id=p FOR SHARE;
 IF c.scope IS NULL OR g.scope IS NULL OR c.paused OR g.paused OR NOT a.active OR NOT a.licensed OR
    coalesce((a.policy->>'level')::int,0) NOT BETWEEN 1 AND a.ceiling OR a.version<>1 THEN RETURN false; END IF;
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
     AND CASE WHEN r='demo-restaurant' THEN h.source='DEMO' ELSE h.source IN ('MANUAL','TRIAL') END));
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $$;

CREATE FUNCTION agent_enqueue(p text, origin text, token text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; c "AgentControl"; gid int; job text; since timestamptz; stamp timestamptz:=clock_timestamp();
BEGIN
 IF NOT agent_allowed(p) THEN RETURN NULL; END IF;
 SELECT * INTO a FROM "AgentInstance" WHERE id=p;
 SELECT revision INTO gid FROM "AgentControl" WHERE scope='*';
 SELECT * INTO c FROM "AgentControl" WHERE scope=a."restaurantId";
 PERFORM pg_advisory_xact_lock(hashtextextended('agents:'||c.scope,0));
 SELECT id INTO job FROM "AgentTask" WHERE principal=p AND "triggerKey"=origin||':'||token;
 IF FOUND THEN RETURN job; END IF;
 since:=date_trunc('month',stamp,'UTC');
 IF (SELECT count(*) FROM "AgentTask" WHERE "restaurantId"=c.scope AND "createdAt">=since)>=c.quota OR
    (SELECT count(*) FROM "AgentTask" WHERE principal=p AND "createdAt">=since)>=a.quota OR
    (SELECT count(*) FROM "AgentTask" WHERE principal=p AND state IN ('QUEUED','RUNNING'))>=8 THEN RETURN NULL; END IF;
 INSERT INTO "AgentTask" ("restaurantId",principal,revision,"globalRev","tenantRev",source,"triggerKey",state,attempts,due,"createdAt")
 VALUES(c.scope,p,a.revision,gid,c.revision,origin,origin||':'||token,'QUEUED',0,stamp,stamp) RETURNING id INTO job;
 RETURN job;
END $$;

CREATE FUNCTION agent_current(t "AgentTask") RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM "AgentInstance" a JOIN "AgentControl" c ON c.scope=a."restaurantId" JOIN "AgentControl" g ON g.scope='*'
 WHERE a.id=t.principal AND a."restaurantId"=t."restaurantId" AND a.revision=t.revision AND c.revision=t."tenantRev" AND g.revision=t."globalRev")
$$;

-- One tick examines one due principal. Coalesce bursts to the newest durable event.
CREATE FUNCTION agent_tick() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; r text; localtime_at timestamp; signal text;
BEGIN
 SELECT * INTO a FROM "AgentInstance" WHERE active AND licensed AND "nextTick"<=clock_timestamp()
 ORDER BY "nextTick",id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN false; END IF;
 r:=a."restaurantId";
 UPDATE "AgentInstance" SET "nextTick"=clock_timestamp()+interval '1 minute' WHERE id=a.id;
 IF NOT agent_allowed(a.id) THEN RETURN true; END IF;
 localtime_at:=clock_timestamp() AT TIME ZONE (a.policy->>'zone');
 IF a.policy->>'daily' IS NOT NULL AND to_char(localtime_at,'HH24:MI')>=a.policy->>'daily' THEN
   PERFORM agent_enqueue(a.id,'DAILY',to_char(localtime_at,'YYYY-MM-DD'));
 END IF;
 IF (a.policy->>'events')::boolean THEN
   CASE a.kind
    WHEN 'INVENTORY' THEN SELECT id INTO signal FROM "InventoryMovement" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'PROCUREMENT' THEN SELECT id||':'||extract(epoch from "updatedAt") INTO signal FROM "PurchaseRequest" WHERE "restaurantId"=r ORDER BY "updatedAt" DESC,id DESC LIMIT 1;
    WHEN 'OPERATIONS' THEN SELECT id INTO signal FROM "ServiceEvent" WHERE "restaurantId"=r AND "orderId" IS NOT NULL ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'WORKFORCE' THEN SELECT id INTO signal FROM "WorkShift" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'EXECUTIVE' THEN SELECT id INTO signal FROM "AgentTask" WHERE "restaurantId"=r AND principal<>a.id AND state='DONE' ORDER BY finished DESC,id DESC LIMIT 1;
   END CASE;
   IF signal IS NOT NULL THEN PERFORM agent_enqueue(a.id,'EVENT',signal); END IF;
 END IF;
 RETURN true;
END $$;

-- A lease is never sent to the portal. One live lease per tenant, bounded global pool.
CREATE FUNCTION agent_claim() RETURNS TABLE(job text,ticket text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t "AgentTask"; stamp timestamptz:=clock_timestamp();
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtextextended('agent:claim',0)) THEN RETURN; END IF;
 IF (SELECT count(*) FROM "AgentTask" WHERE state='RUNNING' AND expires>stamp)>=8 THEN RETURN; END IF;
 SELECT q.* INTO t FROM "AgentTask" q
 WHERE ((q.state='QUEUED' AND q.due<=stamp) OR (q.state='RUNNING' AND q.expires<=stamp))
 AND NOT EXISTS (SELECT FROM "AgentTask" z WHERE z."restaurantId"=q."restaurantId" AND z.state='RUNNING' AND z.expires>stamp)
 ORDER BY q.due,q.id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN; END IF;
 IF t.attempts>=3 OR t."createdAt"<stamp-interval '24 hours' OR NOT agent_allowed(t.principal) OR NOT agent_current(t) THEN
   UPDATE "AgentTask" SET state=CASE WHEN attempts>=3 THEN 'FAILED' ELSE 'STALE' END, failure=CASE WHEN attempts>=3 THEN 'LEASE' ELSE 'ACCESS_OR_AGE' END,finished=stamp,lease=NULL,expires=NULL WHERE id=t.id;
   job:=t.id;ticket:=NULL;RETURN NEXT;RETURN;
 END IF;
 UPDATE "AgentTask" SET state='RUNNING',attempts=attempts+1,lease=gen_random_uuid()::text,expires=clock_timestamp()+interval '30 seconds'
 WHERE id=t.id RETURNING id,lease INTO job,ticket;
 RETURN NEXT;
END $$;

-- Projections carry facts and references, never an employee or customer record.
CREATE FUNCTION agent_stock(a "AgentInstance") RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH items AS (
 SELECT i.id,i.name,i.unit,i."currentStock"::numeric qty,i."reorderLevel"::numeric threshold,
  i."preferredSupplierId" preferred, s.name supplier
 FROM "InventoryItem" i LEFT JOIN "Supplier" s ON s."restaurantId"=i."restaurantId" AND s.id=i."preferredSupplierId" AND s."isActive"
 WHERE i."restaurantId"=a."restaurantId" AND i."isActive"
 ), inbound AS (
 SELECT l."inventoryItemId" id,count(*) open_count,sum(l."receivedMicros")/1000000 received,
 sum(coalesce(l."orderedMicros",l.quantity::numeric*1000000)-l."receivedMicros")/1000000 pending,
 bool_or(i.unit<>l.unit OR l."orderedMicros" IS NULL OR l."receivedMicros">l."orderedMicros") problem,
 count(*) FILTER (WHERE p."expectedDate"<now() AT TIME ZONE 'UTC') late
 FROM "PurchaseRequestLine" l JOIN "PurchaseRequest" p ON p.id=l."purchaseRequestId" AND p."restaurantId"=l."restaurantId"
 JOIN items i ON i.id=l."inventoryItemId"
 WHERE p."restaurantId"=a."restaurantId" AND p.status NOT IN ('RECEIVED','CANCELLED','CLOSED') GROUP BY 1
 ), movements AS (
 SELECT "itemId" id,
 sum("quantityMicros") FILTER(WHERE disposition IN ('WASTE','DAMAGE','SPOILAGE'))/1000000 waste,
 count(*) FILTER(WHERE disposition='COUNT' AND "afterMicros"<>"beforeMicros") discrepancies,
 count(*) FILTER(WHERE "quantityMicros" IS NULL) missing,
 count(DISTINCT "createdAt"::date) FILTER (WHERE disposition='CONSUME') days,
 sum("quantityMicros") FILTER (WHERE disposition='CONSUME')/4000000 weekly,
 sum("quantityMicros") FILTER (WHERE disposition='CONSUME' AND "createdAt">=(now() AT TIME ZONE 'UTC')-interval '7 days') recent,
 sum("quantityMicros") FILTER (WHERE disposition='CONSUME' AND "createdAt"<(now() AT TIME ZONE 'UTC')-interval '7 days') prior
 FROM "InventoryMovement" WHERE "restaurantId"=a."restaurantId" AND a.kind='INVENTORY'
 AND "createdAt" BETWEEN (now() AT TIME ZONE 'UTC')-interval '28 days' AND now() AT TIME ZONE 'UTC' GROUP BY 1
 ), balance AS (
 SELECT i.*,coalesce(b.pending,0) pending,b.received,coalesce(b.open_count,0) outstanding,coalesce(b.late,0) late,
 m.waste,m.discrepancies,m.days,CASE WHEN m.days>=7 AND m.missing=0 THEN m.weekly END forecast,
 coalesce(m.days>=7 AND m.missing=0 AND m.prior>0 AND m.recent*3>m.prior*2,false) spike,
 coalesce(b.problem,false) OR coalesce(m.missing,0)>0 OR (i.preferred IS NOT NULL AND i.supplier IS NULL) OR i.threshold IS NULL AS review
 FROM items i LEFT JOIN inbound b USING(id) LEFT JOIN movements m USING(id)
 ), ranked AS (
 SELECT *,CASE WHEN qty<=threshold AND NOT review THEN greatest(0,threshold*2-qty-pending) ELSE 0 END gap,
 CASE WHEN qty<=0 OR review THEN 1 WHEN qty<=threshold OR qty<forecast OR spike OR discrepancies>0 OR outstanding>1 OR late>0 THEN 2 ELSE 3 END priority
 FROM balance
 ), kept AS (SELECT * FROM ranked ORDER BY priority,qty-threshold,id LIMIT 20)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM ranked),'issues',(SELECT count(*) FROM ranked WHERE priority<3),
 'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'name',left(i.name,100),'unit',i.unit,'stock',i.qty,
 'threshold',threshold,'pending',pending,'received',received,'open',outstanding,'late',late,'review',review,'priority',priority,
 'duplicate',outstanding>1 OR (pending>0 AND gap=0 AND qty<=threshold),
 'gap',gap::float8,'waste',waste,'discrepancies',discrepancies,'spike',spike,'days',days,'forecast',forecast,'shortage',forecast>qty)
 ||CASE WHEN a.kind='PROCUREMENT' THEN jsonb_build_object('preferred',preferred,'supplier',supplier,
 'terms',coalesce((SELECT jsonb_agg(o||jsonb_build_object('name',s.name,'meetsMinimum',gap>=(o->>'minimum')::numeric,
 'withinLimit',CASE WHEN rs."approvalCurrency"=o->>'currency' THEN round(gap*(o->>'priceMinor')::numeric,0)<=rs."approvalMinor" END)
 ORDER BY o->>'currency',(o->>'priceMinor')::numeric,(o->>'days')::int,s.id)
 FROM jsonb_array_elements(a.policy->'offers') o JOIN "Supplier" s ON s.id=o->>'supplier' AND s."restaurantId"=a."restaurantId" AND s."isActive"
 LEFT JOIN "RestaurantSettings" rs ON rs."restaurantId"=a."restaurantId"
 WHERE o->>'item'=i.id AND o->>'unit'=i.unit AND (o->>'until')::date>=(now() AT TIME ZONE (a.policy->>'zone'))::date),'[]'::jsonb),
 'history',coalesce((SELECT jsonb_agg(h) FROM (SELECT p.id,p.currency,l."unitCost" cost,p."invoiceDate" AS day,s.name supplier
 FROM "PurchaseInvoiceLine" l JOIN "PurchaseInvoice" p ON p.id=l."purchaseInvoiceId" AND p."restaurantId"=l."restaurantId"
 LEFT JOIN "Supplier" s ON s.id=p."supplierId" AND s."restaurantId"=p."restaurantId"
 WHERE p."restaurantId"=a."restaurantId" AND p.status='RECORDED' AND l."inventoryItemId"=i.id AND l.unit=i.unit
 ORDER BY p."invoiceDate" DESC,l.id LIMIT 3) h),'[]'::jsonb)) ELSE '{}'::jsonb END
 ORDER BY priority,qty-threshold,id) FROM kept i),'[]'::jsonb))
$$;

CREATE FUNCTION agent_operations(a "AgentInstance") RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH tickets AS (
 SELECT id,reference,status,"createdAt",coalesce("startedAt","acceptedAt","createdAt") opened FROM "Order"
 WHERE "restaurantId"=a."restaurantId" AND status IN ('NEW','ACCEPTED','IN_PROGRESS','READY')
 ), late AS (SELECT * FROM tickets WHERE opened < (now() AT TIME ZONE 'UTC')-make_interval(mins=>(a.policy->>'delay')::int)),
 bookings AS (SELECT reference AS id FROM "Reservation" WHERE "restaurantId"=a."restaurantId" AND status='PENDING'
 AND date<=(now() AT TIME ZONE 'UTC')+interval '24 hours')
 SELECT jsonb_build_object('open',(SELECT count(*) FROM tickets),'late',(SELECT count(*) FROM late),
 'kitchen',(SELECT count(*) FROM tickets WHERE status='IN_PROGRESS'),'bookings',(SELECT count(*) FROM bookings),
 'issues',(SELECT count(*) FROM late)+(SELECT count(*) FROM bookings),
 'completed',(SELECT count(*) FROM "Order" WHERE "restaurantId"=a."restaurantId" AND status='COMPLETED' AND "finishedAt">=(now() AT TIME ZONE 'UTC')-interval '24 hours'),
 'rows',coalesce((SELECT jsonb_agg(q) FROM (SELECT id,reference,status,opened FROM late ORDER BY opened,id LIMIT 10) q),'[]'::jsonb),
 'reservations',ARRAY(SELECT id FROM bookings ORDER BY id LIMIT 10))
$$;

CREATE FUNCTION agent_coverage(a "AgentInstance") RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH calendar AS (
 SELECT (now() AT TIME ZONE (a.policy->>'zone'))::date+n AS day FROM generate_series(1,7)n
 ), windows AS (
 SELECT day,((day+(a.policy->>'peak')::time) AT TIME ZONE (a.policy->>'zone')) AT TIME ZONE 'UTC' AS instant FROM calendar
 ), coverage AS (
 SELECT w.day, count(DISTINCT e.id) FILTER(WHERE NOT t.rest AND s.override IS NULL AND NOT EXISTS(
   SELECT FROM "WorkforceRequest" v WHERE v."restaurantId"=a."restaurantId" AND v."employeeId"=e.id AND v.kind IN ('LEAVE','ABSENCE') AND v.state='APPROVED'
   AND ((v.kind='ABSENCE' AND v.day=s.day) OR ((v.payload->>'startAt')::timestamptz<=w.instant AT TIME ZONE 'UTC' AND (v.payload->>'endAt')::timestamptz>w.instant AT TIME ZONE 'UTC')))) AS scheduled
 FROM windows w LEFT JOIN "WorkShift" s ON s."restaurantId"=a."restaurantId" AND s.state='PUBLISHED' AND s."startAt"<=w.instant AND s."endAt">w.instant
 LEFT JOIN "ShiftTemplate" t ON t."restaurantId"=s."restaurantId" AND t.id=s."templateId"
 LEFT JOIN "Employee" e ON e."restaurantId"=s."restaurantId" AND e.id=s."employeeId" AND e.status='ACTIVE' AND e."startDate"<=w.day::text AND (e."endDate" IS NULL OR e."endDate">=w.day::text)
 GROUP BY w.day
 ), gaps AS (
 SELECT day,scheduled,CASE WHEN (a.policy->>'target')::int>0 THEN greatest(0,(a.policy->>'target')::int-scheduled) END gap FROM coverage
 ), demand AS (
 SELECT count(*) n,count(DISTINCT "finishedAt"::date) days FROM "Order" WHERE "restaurantId"=a."restaurantId" AND status='COMPLETED'
 AND "finishedAt">=(now() AT TIME ZONE 'UTC')-interval '28 days' AND "finishedAt"<=now() AT TIME ZONE 'UTC'
 )
 SELECT jsonb_build_object('peak',a.policy->>'peak','target',a.policy->'target','issues',count(*) FILTER(WHERE gap>0 OR gap IS NULL),
 'forecast',(SELECT CASE WHEN n>=20 AND days>=7 THEN round(n/4.0) END FROM demand),'orders',(SELECT n FROM demand),
 'rows',jsonb_agg(g ORDER BY g.day)) FROM gaps g
$$;

CREATE FUNCTION agent_brief(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE x "AgentInstance"; t "AgentTask"; refs jsonb:='[]'; omissions text[]:='{}'; pending int:=0; n int; stock text[]:='{}'; supply boolean:=false; delays boolean:=false; staffing boolean:=false;
BEGIN
 FOR x IN SELECT * FROM "AgentInstance" WHERE "restaurantId"=a."restaurantId" AND kind<>'EXECUTIVE' ORDER BY kind LOOP
  SELECT * INTO t FROM "AgentTask" q WHERE principal=x.id AND state='DONE' AND finished>now()-interval '24 hours' AND agent_current(q)
  ORDER BY finished DESC,id DESC LIMIT 1;
  IF NOT FOUND OR NOT agent_allowed(x.id) THEN omissions:=array_append(omissions,x.kind); CONTINUE; END IF;
  SELECT count(*) INTO n FROM "AgentAction" z JOIN "AgentTask" j ON j.id=z."taskId" AND j."restaurantId"=z."restaurantId"
   WHERE j.principal=x.id AND z.state='OPEN' AND agent_current(j) AND j.finished>now()-interval '24 hours';
  pending:=pending+n;
  refs:=refs||jsonb_build_array(jsonb_build_object('kind',x.kind,'id',t.id,'finished',t.finished,'issues',t.output->'issues','decisions',n,
    'completed',(SELECT count(*) FROM "AgentTask" j WHERE principal=x.id AND state='DONE' AND agent_current(j) AND finished>now()-interval '24 hours')));
  IF x.kind='INVENTORY' THEN stock:=ARRAY(SELECT i->>'id' FROM jsonb_array_elements(t.output->'rows') i WHERE (i->>'shortage')::boolean OR (i->>'gap')::numeric>0);
  ELSIF x.kind='PROCUREMENT' THEN supply:=EXISTS(SELECT FROM jsonb_array_elements(t.output->'rows') i WHERE i->>'id'=ANY(stock) AND (i->>'open')::int>0);
  ELSIF x.kind='OPERATIONS' THEN delays:=(t.output->>'late')::int>0;
  ELSE staffing:=EXISTS(SELECT FROM jsonb_array_elements(t.output->'rows') i WHERE (i->>'gap')::int>0); END IF;
 END LOOP;
 RETURN jsonb_build_object('rows',refs,'missing',4-jsonb_array_length(refs),'unavailable',omissions,'decisions',pending,
 'supplyConflict',supply,'coverageConflict',delays AND staffing,'issues',pending+(supply)::int+(delays AND staffing)::int);
END $$;

CREATE FUNCTION agent_run(job text,ticket text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t "AgentTask"; a "AgentInstance"; report jsonb; item jsonb; level_no int; started timestamptz:=clock_timestamp(); category text; final_state text;
BEGIN
 SELECT * INTO t FROM "AgentTask" WHERE id=job AND state='RUNNING' AND lease=ticket AND expires>started FOR UPDATE;
 IF NOT FOUND THEN RETURN 'IGNORED'; END IF;
 BEGIN
  IF NOT agent_allowed(t.principal) OR NOT agent_current(t) OR t."createdAt"<started-interval '24 hours' THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
  SELECT * INTO a FROM "AgentInstance" WHERE id=t.principal;
  level_no:=(a.policy->>'level')::int;
  CASE a.kind
   WHEN 'INVENTORY' THEN report:=agent_stock(a);category:='VERIFY';
   WHEN 'PROCUREMENT' THEN report:=agent_stock(a);category:='DRAFT';
   WHEN 'OPERATIONS' THEN report:=agent_operations(a);category:='FOLLOW';
   WHEN 'WORKFORCE' THEN report:=agent_coverage(a);category:='COVER';
   WHEN 'EXECUTIVE' THEN report:=agent_brief(a);category:='BRIEF';
  END CASE;
  IF NOT agent_allowed(t.principal) OR NOT agent_current(t) THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
  report:=report||jsonb_build_object('zone',a.policy->>'zone','level',level_no,'asOf',started,'source',a.kind,
    'modelRequests',0,'estimatedTokens',0,'reportedTokens',0,'recommendation',CASE WHEN level_no>=2 AND (report->>'issues')::int>0 THEN category END);
  IF level_no>=3 AND (report->>'issues')::int>0 THEN
   IF category IN ('VERIFY','DRAFT') THEN
    FOR item IN SELECT value FROM jsonb_array_elements(report->'rows') WHERE (value->>'priority')::int<3 LIMIT 5 LOOP
     INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state)
     VALUES (a."restaurantId",job,CASE WHEN category='DRAFT' AND (item->>'gap')::numeric<=0 THEN 'FOLLOW' ELSE category END,item,'OPEN');
    END LOOP;
   ELSE
    INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,category,jsonb_build_object('issues',report->'issues'),'OPEN');
   END IF;
  END IF;
  IF level_no=4 THEN
   INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,'NOTICE',jsonb_build_object('issues',report->'issues'),'NOTICE');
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

REVOKE ALL ON FUNCTION agent_allowed(text),agent_current("AgentTask"),agent_enqueue(text,text,text),agent_tick(),
 agent_claim(),agent_stock("AgentInstance"),agent_operations("AgentInstance"),agent_coverage("AgentInstance"),
 agent_brief("AgentInstance"),agent_run(text,text) FROM PUBLIC;
COMMIT;
