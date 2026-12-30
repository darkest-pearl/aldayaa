BEGIN;
INSERT INTO "AgentDefinition" VALUES ('GENERAL_MANAGER',5,'Management','{WEBSITE}','{COORDINATE,REVIEW}');
ALTER TABLE "AgentInstance" DROP CONSTRAINT "AgentInstance_check",
 ADD CONSTRAINT service_level CHECK(quota BETWEEN 0 AND 10000 AND (licensed OR NOT active)
 AND (ceiling BETWEEN 1 AND 4 OR (kind='GENERAL_MANAGER' AND version=5 AND ceiling=5)));
ALTER TABLE "AgentTask" DROP CONSTRAINT "AgentTask_check",
 ADD CONSTRAINT task_contract CHECK(attempts BETWEEN 0 AND 3 AND (
  (source='OBJECTIVE' AND state IN ('WAITING','REVIEWED','FAILED','CANCELLED','STALE','EXPIRED')) OR
  (source='HANDOFF' AND state IN ('QUEUED','RUNNING','REVIEWED','FAILED','CANCELLED','STALE')) OR
  (source IN ('MANUAL','EVENT','DAILY') AND state IN ('QUEUED','RUNNING','DONE','FAILED','CANCELLED','STALE'))));
CREATE TRIGGER manager_frozen BEFORE UPDATE OR DELETE ON "AgentTask" FOR EACH ROW
 WHEN (OLD.state IN ('REVIEWED','EXPIRED')) EXECUTE FUNCTION preserve_ticket();
CREATE INDEX manager_waiting ON "AgentTask"(due,id) WHERE state='WAITING';
CREATE INDEX usage_shared_month ON "AssistantUsage"(month);
CREATE TABLE "CoordinationGate" (
 scope text PRIMARY KEY,revision int NOT NULL,enabled boolean NOT NULL,reasoning boolean NOT NULL,limits jsonb NOT NULL
);
CREATE TABLE "GuideRevision" (
 id text PRIMARY KEY,"restaurantId" text NOT NULL REFERENCES "Restaurant"(id),series text NOT NULL,version int NOT NULL,
 author text NOT NULL,reviewer text,state text NOT NULL CHECK(state IN ('DRAFT','REVIEW','APPROVED','WITHDRAWN','ARCHIVED')),
 topic text NOT NULL,capability text NOT NULL,classification text NOT NULL CHECK(classification IN ('INTERNAL','MANAGEMENT')),
 title text NOT NULL,body text NOT NULL,attribution text NOT NULL,effective text NOT NULL,expiry text NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE("restaurantId",id), UNIQUE("restaurantId",series,version),
 FOREIGN KEY ("restaurantId",author) REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY ("restaurantId",reviewer) REFERENCES "RestaurantUser"("restaurantId",id),
 CHECK(version>0 AND effective<=expiry AND length(body) BETWEEN 1 AND 1800));
CREATE INDEX "GuideRevision_restaurantId_capability_state_idx" ON "GuideRevision"("restaurantId",capability,state);
CREATE UNIQUE INDEX one_active_guide ON "GuideRevision"("restaurantId",series) WHERE state='APPROVED';
CREATE TABLE "ManagerPlan" (
 id text PRIMARY KEY,"restaurantId" text NOT NULL,actor text NOT NULL,"actorVersion" int NOT NULL,
 intent text NOT NULL,horizon text NOT NULL,deadline timestamptz(3) NOT NULL,
 "globalGate" int NOT NULL,"tenantGate" int NOT NULL,guides text[] NOT NULL,budget int NOT NULL,calls int NOT NULL,
 missing text[] NOT NULL,decision text NOT NULL DEFAULT 'PENDING',"decidedBy" text,
 "usageId" text UNIQUE REFERENCES "AssistantUsage"(id),insight jsonb,
 UNIQUE("restaurantId",id),FOREIGN KEY ("restaurantId",id) REFERENCES "AgentTask"("restaurantId",id),
 FOREIGN KEY ("restaurantId",actor) REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY ("restaurantId","decidedBy") REFERENCES "RestaurantUser"("restaurantId",id),
 CHECK(budget BETWEEN 1 AND 8 AND calls BETWEEN 0 AND 1 AND cardinality(guides)<=4
 AND decision IN ('PENDING','APPROVED','REJECTED')));
-- A child cannot also be a parent. Contract fields common to all siblings are frozen on the root.
CREATE TABLE "ManagerStep" (
 id text PRIMARY KEY,"restaurantId" text NOT NULL,root text NOT NULL,kind text NOT NULL,version int NOT NULL,
 capability text NOT NULL CHECK(capability='OBSERVE'),remaining int NOT NULL CHECK(remaining BETWEEN 0 AND 7),
 UNIQUE("restaurantId",root,kind), FOREIGN KEY ("restaurantId",root) REFERENCES "ManagerPlan"("restaurantId",id),
 FOREIGN KEY ("restaurantId",id) REFERENCES "AgentTask"("restaurantId",id),
 FOREIGN KEY (kind,version) REFERENCES "AgentDefinition"(kind,version),
 CHECK(kind NOT IN ('GENERAL_MANAGER','EXECUTIVE','RECRUITMENT') AND id<>root));

CREATE OR REPLACE FUNCTION agent_allowed(p text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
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
    coalesce((a.policy->>'level')::int,0) NOT BETWEEN 1 AND a.ceiling THEN RETURN false; END IF;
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
     AND CASE WHEN r='demo-restaurant' THEN h.source='DEMO' ELSE h.source IN ('MANUAL','TRIAL') END));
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
 since:=date_trunc('month',stamp,'UTC');
 IF (SELECT count(*) FROM "AgentTask" WHERE "restaurantId"=c.scope AND "createdAt">=since)>=c.quota OR
    (SELECT count(*) FROM "AgentTask" WHERE principal=p AND "createdAt">=since)>=a.quota OR
    (SELECT count(*) FROM "AgentTask" WHERE principal=p AND state IN ('QUEUED','RUNNING','WAITING'))>=8 THEN RETURN NULL; END IF;
 INSERT INTO "AgentTask" ("restaurantId",principal,revision,"globalRev","tenantRev",source,"triggerKey",state,attempts,due,"createdAt")
 VALUES(c.scope,p,a.revision,gid,c.revision,origin,origin||':'||token,CASE WHEN origin='OBJECTIVE' THEN 'WAITING' ELSE 'QUEUED' END,0,stamp,stamp) RETURNING id INTO job;
 RETURN job;
END $$;

-- Check the entire frozen delegation, including the originating human, on every use.
CREATE FUNCTION manager_current(root_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE p "ManagerPlan"; t "AgentTask"; a "AgentInstance"; x record; g text; today text; n int:=0;
BEGIN
 SELECT * INTO p FROM "ManagerPlan" WHERE id=root_id;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO t FROM "AgentTask" WHERE id=p.id AND "restaurantId"=p."restaurantId" AND source='OBJECTIVE';
 IF NOT FOUND OR t.state NOT IN ('WAITING','REVIEWED') OR NOT agent_allowed(t.principal) OR NOT agent_current(t) THEN RETURN false; END IF;
 SELECT * INTO a FROM "AgentInstance" WHERE id=t.principal;
 today:=(clock_timestamp() AT TIME ZONE (a.policy->>'zone'))::date::text;
 IF a.version<>5 OR NOT coalesce((a.policy#>'{manager,intents}') ? p.intent,false)
 OR NOT EXISTS(SELECT FROM "CoordinationGate" WHERE scope='*' AND enabled AND revision=p."globalGate")
 OR NOT EXISTS(SELECT FROM "CoordinationGate" WHERE scope=p."restaurantId" AND enabled AND revision=p."tenantGate")
 OR NOT EXISTS(SELECT FROM "RestaurantUser" WHERE "restaurantId"=p."restaurantId" AND id=p.actor AND role='OWNER'
     AND "sessionVersion"=p."actorVersion" AND "isActive" FOR SHARE)
 THEN RETURN false; END IF;
 FOREACH g IN ARRAY p.guides LOOP
  IF NOT EXISTS(SELECT FROM "GuideRevision" k WHERE k.id=g AND k."restaurantId"=p."restaurantId"
    AND k.state='APPROVED' AND today BETWEEN k.effective AND k.expiry
    AND (k.capability='GENERAL_MANAGER' OR EXISTS(SELECT FROM "ManagerStep" s WHERE s.root=root_id AND s.kind=k.capability))
    FOR SHARE) THEN RETURN false; END IF;
 END LOOP;
 FOR x IN SELECT s.kind,s.version,j task FROM "ManagerStep" s JOIN "AgentTask" j ON j.id=s.id AND j."restaurantId"=s."restaurantId"
   WHERE s.root=root_id AND s."restaurantId"=p."restaurantId" ORDER BY s.kind LOOP
  n:=n+1;
  IF (x.task).source<>'HANDOFF' OR (x.task)."triggerKey"<>'HANDOFF:'||root_id OR NOT agent_allowed((x.task).principal) OR NOT agent_current(x.task)
    OR NOT EXISTS(SELECT FROM "AgentInstance" i WHERE i.id=(x.task).principal AND i.kind=x.kind AND i.version=x.version AND
       a.policy#>'{manager,targets}' @> jsonb_build_array(jsonb_build_object('id',i.id,'revision',i.revision)))
   THEN RETURN false; END IF;
 END LOOP;
 RETURN n BETWEEN 1 AND least(p.budget,(a.policy#>>'{manager,fanout}')::int);
END $$;

-- Reduce the same authoritative departmental projections to an allowlist.
-- Private rows and individual decisions never become delegation output.
CREATE FUNCTION manager_facts(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql SET jit=off AS $$
DECLARE d jsonb; extra jsonb:='{}'; f jsonb;
BEGIN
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

CREATE FUNCTION manager_verify(root_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE x record;
BEGIN
 IF NOT manager_current(root_id) OR NOT EXISTS(
    SELECT FROM "AgentTask" t JOIN "ManagerPlan" p ON p.id=t.id JOIN "AgentInstance" a ON t.principal=a.id
    WHERE t.id=root_id AND t.state='REVIEWED' AND t."createdAt">clock_timestamp()-interval '24 hours'
    AND (p.horizon='MANDATES' OR (t."createdAt" AT TIME ZONE (a.policy->>'zone'))::date=
     (clock_timestamp() AT TIME ZONE (a.policy->>'zone'))::date)) THEN RETURN false; END IF;
 FOR x IN SELECT a instance,j.output FROM "ManagerStep" s JOIN "AgentTask" j ON j.id=s.id
  JOIN "AgentInstance" a ON j.principal=a.id WHERE s.root=root_id AND j.state='REVIEWED' ORDER BY s.kind LOOP
  IF manager_facts(x.instance) IS DISTINCT FROM x.output->'facts' THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;

-- The root row is the serialization point for cancellation and child completion.
CREATE FUNCTION manager_stop(root_id text,terminal text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF terminal NOT IN ('CANCELLED','STALE','EXPIRED') THEN RETURN false; END IF;
 UPDATE "AgentTask" SET state=terminal,finished=clock_timestamp(),failure=terminal WHERE id=root_id AND state='WAITING' AND source='OBJECTIVE';
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE "AgentTask" SET state='CANCELLED',lease=NULL,expires=NULL,finished=clock_timestamp()
  WHERE id IN (SELECT id FROM "ManagerStep" WHERE root=root_id) AND state IN ('QUEUED','RUNNING');
 RETURN true;
END $$;

CREATE FUNCTION manager_progress() RETURNS text LANGUAGE plpgsql AS $$
DECLARE t "AgentTask"; p "ManagerPlan"; done int; total int;
BEGIN
 SELECT j.* INTO t FROM "AgentTask" j JOIN "ManagerPlan" m ON j.id=m.id WHERE j.state='WAITING'
 AND (j.due<=clock_timestamp() OR m.deadline<=clock_timestamp() OR NOT EXISTS(
  SELECT FROM "ManagerStep" s JOIN "AgentTask" k ON k.id=s.id WHERE s.root=j.id AND k.state IN ('RUNNING','QUEUED')))
 ORDER BY j.due,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO p FROM "ManagerPlan" WHERE id=t.id;
 IF p.deadline<=clock_timestamp() THEN PERFORM manager_stop(t.id,'EXPIRED'); RETURN t.id; END IF;
 IF NOT manager_current(t.id) THEN PERFORM manager_stop(t.id,'STALE'); RETURN t.id; END IF;
 IF EXISTS(SELECT FROM "ManagerStep" s JOIN "AgentTask" j ON s.id=j.id WHERE s.root=t.id AND j.state IN ('QUEUED','RUNNING')) THEN
  UPDATE "AgentTask" SET due=clock_timestamp()+interval '10 seconds' WHERE id=t.id;
  RETURN NULL;
 END IF;
 SELECT count(*),count(*) FILTER(WHERE j.state='REVIEWED') INTO total,done FROM "ManagerStep" s JOIN "AgentTask" j ON s.id=j.id WHERE s.root=t.id;
 UPDATE "AgentTask" SET state=CASE WHEN done=0 THEN 'FAILED' ELSE 'REVIEWED' END,
  finished=clock_timestamp(),latency=ceil(extract(epoch FROM clock_timestamp()-t."createdAt")*1000),
  output=jsonb_build_object('completed',done,'requested',total,'partial',done<total OR cardinality(p.missing)>0),
  failure=CASE WHEN done=0 THEN 'NO_EVIDENCE' END WHERE id=t.id;
 RETURN t.id;
END $$;

CREATE OR REPLACE FUNCTION agent_claim() RETURNS TABLE(job text,ticket text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t "AgentTask"; stamp timestamptz:=clock_timestamp();
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtextextended('agent:claim',0)) THEN RETURN; END IF;
 job:=manager_progress();
 IF job IS NOT NULL THEN ticket:=NULL;RETURN NEXT;RETURN; END IF;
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
REVOKE ALL ON FUNCTION manager_current(text),manager_verify(text),manager_stop(text,text),manager_progress(),manager_facts("AgentInstance") FROM PUBLIC;
COMMIT;
