BEGIN;
-- New evaluation definitions. No assignments or commercial edits.
INSERT INTO "AgentDefinition" (kind,version,department,requires,capabilities) VALUES
 ('RECEPTION',4,'Customer','{WEBSITE,RESERVATIONS}','{RESERVATIONS,SLOT_REVIEW}'),
 ('DIGITAL_WAITER',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING,TABLE_QR_ORDERING,WAITER_ASSISTED_ORDERING,AI_ORDERING}','{WAITER,TABLE_HANDOFF}'),
 ('GUEST_SUPPORT',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING,RESERVATIONS}','{MANAGER,CASE_REPLY}'),
 ('MARKETING',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING}','{OWNER,CAMPAIGN_DRAFT}'),
 ('REPUTATION',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING,RESERVATIONS}','{MANAGER,FEEDBACK_REPLY}'),
 ('LOYALTY',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING}','{OWNER,POINT_REVIEW}'),
 ('CATERING',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING,INVENTORY,SUPPLIER_REQUESTS,RECIPE_CONSUMPTION,TAX_REPORTS,RESERVATIONS,EMPLOYEE_MANAGEMENT}','{OWNER,EVENT_ESTIMATE}'),
 ('MENU_ANALYST',4,'Customer','{WEBSITE,MENU,ONLINE_ORDERING,INVENTORY,SUPPLIER_REQUESTS,RECIPE_CONSUMPTION,TAX_REPORTS}','{OWNER,MENU_NOTE}');
ALTER TABLE "AgentAction" DROP CONSTRAINT agent_decisions,
 ADD CONSTRAINT agent_decisions CHECK(type IN ('VERIFY','DRAFT','FOLLOW','COVER','BRIEF','NOTICE',
 'JOURNAL','BOOK_CHECK','VARIANCE','PAYABLE','RECEIVABLE','DOCUMENT','MATCH','RECON_CHECK','TAX_CHECK','PAY_CHECK','AUDIT_CHECK',
 'SHIFT_DRAFT','TIME_REVIEW','LEAVE_COVER','HR_CHECK','TRAIN_ASSIGN','INTAKE_CHECK','PAY_CALC',
 'SLOT_REVIEW','TABLE_HANDOFF','CASE_REPLY','CAMPAIGN_DRAFT','FEEDBACK_REPLY','POINT_REVIEW','EVENT_ESTIMATE','MENU_NOTE')
 AND state IN ('OPEN','ACCEPTED','MODIFIED','REJECTED','NOTICE','OBSOLETE'));

-- Only the web service can read private intake. History expires with the resource.
CREATE TABLE "GuestWork" (
 id text PRIMARY KEY, "restaurantId" text NOT NULL REFERENCES "Restaurant"(id), kind text NOT NULL,
 "actorId" text, "assignedId" text, "orderId" text, "reservationId" text, "parentId" text, "dedup" text,
 state text NOT NULL, revision int NOT NULL DEFAULT 1, data jsonb NOT NULL,
 "expiresAt" timestamp(3) NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT now(), "updatedAt" timestamp(3) NOT NULL,
 UNIQUE ("restaurantId",id), UNIQUE ("restaurantId",dedup),
 FOREIGN KEY ("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY ("restaurantId","assignedId") REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY ("restaurantId","orderId") REFERENCES "Order"("restaurantId",id),
 FOREIGN KEY ("restaurantId","reservationId") REFERENCES "Reservation"("restaurantId",id),
 FOREIGN KEY ("restaurantId","parentId") REFERENCES "GuestWork"("restaurantId",id) ON DELETE CASCADE,
 CHECK(kind IN ('WAIT','CASE','FEEDBACK','PLAN','CAMPAIGN','PROGRAM','MEMBER','ACTIVITY','EVENT','NOTE','HANDOFF','RESPONSE','ESTIMATE','SLOT')),
 CHECK(num_nonnulls("orderId","reservationId")<=1 AND revision>0 AND "expiresAt"<="createdAt"+interval '181 days')
);
CREATE INDEX "GuestWork_restaurantId_kind_updatedAt_idx" ON "GuestWork"("restaurantId",kind,"updatedAt");
CREATE INDEX "GuestWork_restaurantId_parentId_idx" ON "GuestWork"("restaurantId","parentId");
CREATE TABLE "GuestChange" (
 id text PRIMARY KEY,"restaurantId" text NOT NULL,"workId" text NOT NULL,"actorId" text,
 revision integer NOT NULL,state text NOT NULL,"createdAt" timestamp(3) NOT NULL DEFAULT now(),
 FOREIGN KEY ("restaurantId","workId") REFERENCES "GuestWork"("restaurantId",id) ON DELETE CASCADE,
 FOREIGN KEY ("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 UNIQUE("restaurantId","workId",revision)
);
-- Suppression only. No shared contact or guest profile. This is not a delivery queue.
CREATE TABLE "GuestFrequency" (
 "restaurantId" text NOT NULL REFERENCES "Restaurant"(id), token text NOT NULL, until timestamp(3) NOT NULL,
 PRIMARY KEY ("restaurantId",token)
);
CREATE INDEX guest_period ON "Order"("restaurantId","finishedAt",currency) WHERE status='COMPLETED';
CREATE INDEX guest_consent ON "NoticeConsent"("restaurantId","orderId",sequence DESC) WHERE purpose='MARKETING';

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
 IF a.version=2 AND a.kind IN ('BOOKKEEPING','CONTROLLER','PAYABLES','RECEIVABLES','RECONCILIATION','TAX_ASSISTANT','PAYROLL_FINANCE','INTERNAL_AUDIT') THEN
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




-- One frozen recipe aggregate belongs to one order. Allocate only unambiguous
-- single-line consumption. Do not reconstruct historical costs from today's menu.
CREATE FUNCTION guest_menu(r text,lo timestamp,hi timestamp,cur text,covered jsonb DEFAULT '{}',focus text DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SET jit=off SET enable_nestloop=off AS $$
 WITH sold AS MATERIALIZED (
  SELECT o.id,o."finishedAt">=lo recent,i."menuItemId" dish,i.quantity,m."categoryId" category,
   CASE WHEN i."unitMinor" IS NOT NULL AND i."taxSnapshot"->>'currency'=cur
     AND i."taxSnapshot"->>'itemId'=i."menuItemId"
     AND i."taxSnapshot"->>'original'=(i."unitMinor"*i.quantity)::text
     AND i."taxSnapshot"->>'base'~'^[0-9]+$'
     THEN (i."taxSnapshot"->>'base')::numeric END base,
   i."unitMinor"*i.quantity price,o."recipeSnapshot" recipe,
   count(*) OVER(PARTITION BY o.id) lines
  FROM "Order" o JOIN "OrderItem" i ON i."restaurantId"=r AND i."orderId"=o.id
  LEFT JOIN "MenuItem" m ON m."restaurantId"=r AND m.id=i."menuItemId"
  WHERE o."restaurantId"=r AND o.status='COMPLETED' AND o.currency=cur
   AND o."finishedAt">=lo-(hi-lo) AND o."finishedAt"<hi
 ), valued AS MATERIALIZED (
  SELECT j.snapshot#>>'{meta,orderId}' ticket,v."itemId" ingredient,v.change,j.snapshot#>>'{meta,quantity}' micros,
    j.snapshot#>>'{meta,uom}' unit,j.snapshot#>>'{meta,operation}' op
  FROM "BookJournal" j JOIN "StockValue" v ON v."restaurantId"=r AND v."journalId"=j.id AND v.currency=cur
  WHERE j."restaurantId"=r AND j.kind='STOCK' AND j.state='POSTED' AND j.currency=cur
    AND j.snapshot#>>'{meta,operation}'='CONSUME'
    -- Consumption validates the frozen unit before recording this movement.
    AND EXISTS (SELECT FROM "InventoryMovement" m WHERE m."restaurantId"=r AND m.id=j.snapshot#>>'{meta,record}'
     AND m."orderId"=j.snapshot#>>'{meta,orderId}' AND m."itemId"=v."itemId"
     AND m.disposition='CONSUME' AND m.source='ORDER_RECIPE_CONSUMPTION'
     AND m."quantityMicros"::text=j.snapshot#>>'{meta,quantity}' AND v.before-v.after=m."quantityMicros")
 ), matches AS MATERIALIZED (
  SELECT s.id,count(*) FILTER(WHERE v.op='CONSUME' AND v.change<0 AND EXISTS(
    SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.recipe)='array' THEN s.recipe ELSE '[]' END) j
     WHERE j->>'id'=v.ingredient AND j->>'micros'=v.micros AND length(j->>'unit')>0 AND (v.unit IS NULL OR j->>'unit'=v.unit))) matched,
    count(*) entries,count(DISTINCT v.ingredient) ingredients,-sum(v.change) cost
   FROM sold s JOIN valued v ON s.id=v.ticket WHERE s.recent AND s.lines=1 GROUP BY s.id
 ), evidence AS MATERIALIZED (
  SELECT s.*,CASE WHEN lines=1 AND base IS NOT NULL AND jsonb_typeof(recipe)='array'
    AND matched=entries AND entries=ingredients AND ingredients=jsonb_array_length(recipe) AND ingredients>0
    AND NOT EXISTS(SELECT FROM "InventoryMovement" x WHERE x."restaurantId"=r AND x."orderId"=s.id AND x.disposition='REUSE')
    AND NOT EXISTS(SELECT FROM "ServiceEvent" e WHERE e."restaurantId"=r AND e."orderId"=s.id AND e.kind IN ('ACKNOWLEDGE','REVERSAL'))
    THEN cost END verified
   FROM sold s LEFT JOIN matches x ON x.id=s.id
 ), totals AS MATERIALIZED (
  SELECT dish,category,coalesce(sum(quantity) FILTER(WHERE recent),0) volume,coalesce(sum(quantity) FILTER(WHERE NOT recent),0) previous,
   count(*) FILTER(WHERE recent AND verified IS NULL) missing,count(*) FILTER(WHERE recent AND verified IS NOT NULL) supported,
   CASE WHEN bool_and(price IS NOT NULL) FILTER(WHERE recent) THEN sum(price) FILTER(WHERE recent) END sales,
   CASE WHEN bool_and(verified IS NOT NULL) FILTER(WHERE recent) THEN sum(base-verified) FILTER(WHERE recent) END contribution,
   CASE WHEN bool_and(verified IS NOT NULL) FILTER(WHERE recent) THEN sum(verified) FILTER(WHERE recent) END cost
  FROM evidence GROUP BY dish,category
 ), changes AS (
  SELECT v."itemId",v.change,v.after-v.before qty,
   lag(v.change) OVER w prior,lag(v.after-v.before) OVER w prev_qty,j."postedAt" posted
  FROM "StockValue" v JOIN "BookJournal" j ON j.id=v."journalId" AND j."restaurantId"=r AND j.state='POSTED'
   WHERE v."restaurantId"=r AND v.currency=cur AND j.snapshot#>>'{meta,operation}'='RECEIPT' AND v.after>v.before
   WINDOW w AS (PARTITION BY v."itemId" ORDER BY v.seq)
 ), peers AS (
  SELECT *,sum(volume) OVER(PARTITION BY category) cat_qty,
    sum(previous) OVER(PARTITION BY category) cat_previous,
    avg(volume) FILTER(WHERE volume>0) OVER() typical,
    sum(contribution) OVER() combined,sum(volume) FILTER(WHERE contribution IS NOT NULL) OVER() units
  FROM totals
 ), classified AS (
  SELECT *,CASE WHEN missing>0 THEN 'COST_GAP'
   WHEN volume>=typical AND (contribution<=0 OR contribution*units<combined*volume) THEN 'PORTION'
   WHEN contribution>0 AND (volume<previous OR volume<typical) THEN 'VISIBILITY'
   WHEN volume<previous THEN 'TREND' ELSE 'MONITOR' END reason FROM peers
 ), candidates AS (
  SELECT *,jsonb_build_object('id',dish,'category',category,'categoryUnits',cat_qty,'priorCategoryUnits',cat_previous,'volume',volume,'previous',previous,
   'sales',sales::text,'cost',cost::text,'contribution',contribution::text,'missing',missing,'reason',reason)
   ||CASE WHEN reason<>'MONITOR' AND dish IS NOT NULL THEN jsonb_build_object('action','MENU_NOTE') ELSE '{}' END detail
  FROM classified
 ), ranked AS (
  SELECT *,row_number() OVER(ORDER BY (dish=focus) DESC NULLS LAST,reason='MONITOR',
    (covered->dish) IS NOT DISTINCT FROM detail,volume DESC,dish)n FROM candidates
 )
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(detail ORDER BY n)
   FILTER(WHERE n<=30),'[]'),'issues',count(*) FILTER(WHERE reason<>'MONITOR'),
   'facts',jsonb_build_object('supported',coalesce(sum(supported),0),'missing',coalesce(sum(missing),0),
   'categories',(SELECT count(DISTINCT category) FROM totals),
   'rising',(SELECT count(DISTINCT "itemId") FROM changes WHERE posted>=lo AND posted<hi AND change*prev_qty>prior*qty),
   'waste',(SELECT count(*) FROM "InventoryMovement" WHERE "restaurantId"=r AND disposition='WASTE' AND "createdAt">=lo AND "createdAt"<hi)))
 FROM ranked
$$;

-- No free-text input, address, customer identity, table credential or private
-- correspondence is returned to the worker, a notice or an executive brief.
CREATE FUNCTION guest_projection(a "AgentInstance",focus text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SET jit=off AS $$
DECLARE r text:=a."restaurantId";g jsonb:=a.policy->'guest';z text:=a.policy->>'zone';cur text:=g->>'currency';
 lo timestamp:=( (g->>'from')::date::timestamp AT TIME ZONE z) AT TIME ZONE 'UTC';
 hi timestamp:=(((g->>'to')::date+1)::timestamp AT TIME ZONE z) AT TIME ZONE 'UTC';
 stamp timestamp:=now() AT TIME ZONE 'UTC';today date:=(now() AT TIME ZONE z)::date;
 items jsonb;facts jsonb:='{}';summary jsonb;category text;issues int:=0;typ text;cap int;
 covered jsonb:='{}';
BEGIN
 -- Rank untouched revisions first, even beyond the 30-row evidence page.
 -- During human revalidation pin the requested ID, preserving every eligibility filter.
 IF focus IS NULL AND (a.policy->>'level')::int>=3 THEN
  SELECT coalesce(jsonb_object_agg(k,detail),'{}') INTO covered FROM (
   SELECT DISTINCT ON (z.detail->>'id') z.detail->>'id' k,z.detail
   FROM "AgentTask" q JOIN "AgentAction" z ON z."restaurantId"=r AND z."taskId"=q.id
   WHERE q."restaurantId"=r AND q.principal=a.id AND q.finished>now()-interval '24 hours'
    AND q.output->>'day'=today::text AND agent_current(q)
    AND z.state IN ('OPEN','ACCEPTED','MODIFIED','REJECTED') AND z.detail->>'id' IS NOT NULL
   ORDER BY z.detail->>'id',q.finished DESC,q.id
  ) prior;
 END IF;
 CASE a.kind
 WHEN 'RECEPTION' THEN
  category:='SLOT_REVIEW';typ:='WAIT';
  SELECT "bookingCapacity" INTO cap FROM "RestaurantSettings" WHERE "restaurantId"=r;
  WITH bookings AS (SELECT * FROM "Reservation" WHERE "restaurantId"=r AND date>=lo AND date<hi),
  active AS (SELECT date,guests,"durationMinutes" duration FROM "Reservation" WHERE "restaurantId"=r
    AND status IN ('PENDING','CONFIRMED') AND date>=lo-interval '8 hours' AND date<hi),
  changes AS (SELECT date t,guests delta FROM active UNION ALL SELECT date+make_interval(mins=>duration),-guests FROM active),
  occupied AS (SELECT t,sum(sum(delta)) OVER(ORDER BY t) n FROM changes GROUP BY t)
  SELECT jsonb_build_object('pending',count(*) FILTER(WHERE status='PENDING'),'confirmed',count(*) FILTER(WHERE status='CONFIRMED'),
    'cancelled',count(*) FILTER(WHERE status='CANCELLED'),'noShows',count(*) FILTER(WHERE status='NO_SHOW'),
    'upcoming',count(*) FILTER(WHERE date>=stamp AND status IN ('PENDING','CONFIRMED')),
    'conflicts',(SELECT count(*) FROM occupied WHERE t>=lo AND n>cap)) INTO facts FROM bookings;
  issues:=(facts->>'pending')::int+(facts->>'conflicts')::int;
 WHEN 'DIGITAL_WAITER' THEN
  category:='TABLE_HANDOFF';
  WITH open AS (
    SELECT id,status,version,"tableId" IS NOT NULL seated,
     coalesce("startedAt","acceptedAt","createdAt")<=stamp-make_interval(mins=>(a.policy->>'delay')::int) delayed
    FROM "Order" WHERE "restaurantId"=r AND "createdAt">=lo AND "createdAt"<hi AND status IN ('NEW','PENDING','ACCEPTED','IN_PROGRESS','READY')
  ), candidates AS (
   -- A change from ready to delayed is still the same handoff until the order version changes.
   SELECT *,to_jsonb(o)||jsonb_build_object('reason',CASE WHEN delayed THEN 'DELAY' ELSE 'COLLECT' END)
    ||CASE WHEN EXISTS(SELECT FROM "GuestWork" w WHERE w."restaurantId"=r
      AND w.dedup='handoff:'||o.id||':'||o.version) THEN '{}'::jsonb ELSE jsonb_build_object('action',category) END detail
   FROM open o WHERE delayed OR status='READY'
  ), queue AS (
   SELECT *,row_number() OVER(ORDER BY (id=focus) DESC,(detail ? 'action') DESC,(covered->id) IS NOT DISTINCT FROM detail,delayed DESC,id)n FROM candidates
  )
  SELECT count(*),jsonb_agg(detail ORDER BY n)
   FILTER(WHERE n<=30),jsonb_build_object('open',(SELECT count(*) FROM open),'delayed',count(*) FILTER(WHERE delayed),
    'ready',count(*) FILTER(WHERE status='READY'),'preparing',(SELECT count(*) FROM open WHERE status='IN_PROGRESS'),
    'followUps',(SELECT count(*) FROM "GuestWork" WHERE "restaurantId"=r AND kind='HANDOFF' AND state='OPEN' AND "expiresAt">stamp))
   INTO issues,items,facts FROM queue q;
 WHEN 'GUEST_SUPPORT' THEN
  category:='CASE_REPLY';typ:='CASE';
  SELECT jsonb_build_object('urgent',count(*) FILTER(WHERE state='ESCALATED'),'closed',count(*) FILTER(WHERE state='CLOSED'),
    'reviewSeconds',round(avg(extract(epoch FROM "updatedAt"-"createdAt")) FILTER(WHERE state='CLOSED')))
   INTO facts FROM "GuestWork" WHERE "restaurantId"=r AND kind=typ AND "createdAt">=lo AND "createdAt"<hi AND "expiresAt">stamp;
 WHEN 'REPUTATION' THEN
  category:='FEEDBACK_REPLY';typ:='FEEDBACK';
  SELECT jsonb_build_object('recorded',coalesce(sum(n) FILTER(WHERE NOT synthetic),0),'synthetic',coalesce(sum(n) FILTER(WHERE synthetic),0),
   'recurring',count(*) FILTER(WHERE n>=2 AND topic<>'PRAISE')) INTO facts FROM
   (SELECT data->>'topic' topic,(data->>'synthetic')::boolean synthetic,count(*) n FROM "GuestWork"
    WHERE "restaurantId"=r AND kind=typ AND "expiresAt">stamp AND "createdAt">=lo AND "createdAt"<hi GROUP BY 1,2) x;
 WHEN 'MARKETING' THEN
  category:='CAMPAIGN_DRAFT';typ:='PLAN';
  WITH revenue AS (
    SELECT o."finishedAt">=lo recent,m."categoryId" cat,extract(hour FROM o."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE z)::int hr,
     sum(i.quantity) qty FROM "Order" o JOIN "OrderItem" i ON i."restaurantId"=r AND i."orderId"=o.id
     JOIN "MenuItem" m ON m."restaurantId"=r AND m.id=i."menuItemId"
    WHERE o."restaurantId"=r AND o.status='COMPLETED' AND o.currency=cur AND o."finishedAt">=lo-(hi-lo) AND o."finishedAt"<hi GROUP BY 1,2,3
  ), demand AS (SELECT cat,hr,coalesce(sum(qty) FILTER(WHERE recent),0) current_qty,coalesce(sum(qty) FILTER(WHERE NOT recent),0) prior FROM revenue GROUP BY cat,hr)
  SELECT jsonb_build_object('currentUnits',totals.current_qty,'previousUnits',totals.prior,
    'declines',totals.declines,'weakest',(SELECT cat FROM demand WHERE current_qty<prior ORDER BY current_qty-prior,cat,hr LIMIT 1),
    'hour',(SELECT hr FROM demand WHERE current_qty<prior ORDER BY current_qty-prior,cat,hr LIMIT 1),
    'drafts',count_campaign.drafts,'approved',count_campaign.approved,'simulated',count_campaign.simulated,
    'suppressed',count_campaign.suppressed,'duplicates',count_campaign.duplicates)
   INTO facts FROM (SELECT coalesce(sum(current_qty),0) current_qty,coalesce(sum(prior),0) prior,
    count(*) FILTER(WHERE current_qty<prior) declines FROM demand) totals CROSS JOIN (
    SELECT count(*) FILTER(WHERE state='DRAFT') drafts,count(*) FILTER(WHERE state IN ('APPROVED','SIMULATED')) approved,
    coalesce(sum((data->>'simulated')::int),0) simulated,coalesce(sum((data->>'suppressed')::int),0) suppressed,
    coalesce(sum((data->>'duplicates')::int),0) duplicates FROM "GuestWork"
    WHERE "restaurantId"=r AND kind='CAMPAIGN' AND "expiresAt">stamp AND data->>'currency'=cur
    AND "createdAt">=lo AND "createdAt"<hi) count_campaign;
 WHEN 'LOYALTY' THEN
  category:='POINT_REVIEW';
  WITH qualified AS (
   SELECT p.id, p.revision,count(*) activities,count(*) FILTER(WHERE (v.data->>'points')::int>=(p.data->>'threshold')::int) eligible
    FROM "GuestWork" p JOIN "GuestWork" u ON u."restaurantId"=r AND u."parentId"=p.id AND u.kind='MEMBER' AND u.state='ACTIVE' AND u."expiresAt">stamp
    JOIN "GuestWork" v ON v."restaurantId"=r AND v."parentId"=u.id AND v.kind='ACTIVITY' AND v."createdAt">=lo AND v."createdAt"<hi AND v."expiresAt">stamp
    JOIN "Order" o ON o."restaurantId"=r AND o.id=v."orderId" AND o.status='COMPLETED' AND o.version=(v.data->>'version')::int
    WHERE p."restaurantId"=r AND p.kind='PROGRAM' AND p.state='ACTIVE' AND p."expiresAt">stamp GROUP BY p.id
  )
  SELECT coalesce(sum(eligible),0),jsonb_agg(to_jsonb(q)||jsonb_build_object('action',category,'record',id) ORDER BY id) FILTER(WHERE eligible>0),
    jsonb_build_object('activities',coalesce(sum(activities),0),'eligible',coalesce(sum(eligible),0)) INTO issues,items,facts FROM qualified q;
 WHEN 'CATERING' THEN
  category:='EVENT_ESTIMATE';typ:='EVENT';
  SELECT jsonb_build_object('estimates',count(*),'incomplete',count(*) FILTER(WHERE
   data->>'staffShort'='true' OR data->>'stock'<>'CHECKED' OR data->>'tax'='UNKNOWN'
   OR data->>'capacity'<>'CHECKED' OR data->>'equipment'<>'READY' OR data->>'logistics'<>'READY' OR data->>'extras'='UNPRICED'))
  INTO facts FROM "GuestWork" WHERE "restaurantId"=r AND kind='ESTIMATE' AND "expiresAt">stamp AND data->>'currency'=cur
   AND data->>'date' BETWEEN g->>'from' AND g->>'to';
 WHEN 'MENU_ANALYST' THEN category:='MENU_NOTE';summary:=guest_menu(r,lo,hi,cur,covered,focus);
 ELSE RAISE EXCEPTION 'unsupported';
 END CASE;

 IF typ IS NOT NULL THEN
  WITH queue AS (
   SELECT w.id,w.revision,w.state,w.data,w."createdAt",o.version ov,b.version bv
   FROM "GuestWork" w LEFT JOIN "Order" o ON o."restaurantId"=r AND o.id=w."orderId"
    LEFT JOIN "Reservation" b ON b."restaurantId"=r AND b.id=w."reservationId"
   WHERE w."restaurantId"=r AND w.kind=typ AND w."expiresAt">stamp AND w.state IN ('OPEN','ASSIGNED','APPROVED','ESCALATED','LINKED')
    AND (typ<>'PLAN' OR NOT EXISTS (SELECT FROM "GuestWork" d WHERE d."restaurantId"=r AND d."parentId"=w.id AND d.kind='CAMPAIGN'))
    AND CASE WHEN typ IN ('WAIT','EVENT') THEN w.data->>'date' BETWEEN g->>'from' AND g->>'to'
      WHEN typ='PLAN' THEN w.data->>'currency'=cur AND w.data->>'to'>=today::text AND w.data->>'from'<=g->>'to' AND w.data->>'to'>=g->>'from'
      ELSE w."createdAt">=lo AND w."createdAt"<hi END
  ), candidates AS (
   SELECT id,state,"createdAt",jsonb_strip_nulls(jsonb_build_object(
    'record',id,'id',id,'revision',revision,'state',state,'orderVersion',ov,'bookingVersion',bv,
    'topic',data->>'topic','synthetic',data->'synthetic','date',data->>'date','time',data->>'time','guests',data->'guests',
    'objective',data->>'objective','from',data->>'from','to',data->>'to','budget',data->>'budget',
    'template',CASE WHEN typ IN ('FEEDBACK','CASE') THEN CASE WHEN state='ESCALATED' THEN 'URGENT' ELSE 'THANKS' END
     WHEN typ='PLAN' THEN data->>'objective' END,
    'action',category)) detail FROM queue
  ), ranked AS (
   SELECT detail,row_number() OVER(ORDER BY (id=focus) DESC,(covered->id) IS NOT DISTINCT FROM detail,
     state='ESCALATED' DESC,"createdAt",id)n FROM candidates
  )
  SELECT issues+count(*),jsonb_agg(detail ORDER BY n) FILTER(WHERE n<=30),
    facts||jsonb_build_object('queue',count(*)) INTO issues,items,facts FROM ranked;
 END IF;
 IF summary IS NOT NULL THEN facts:=summary->'facts';issues:=(summary->>'issues')::int;items:=summary->'rows';END IF;
 RETURN jsonb_build_object('definition',4,'category',category,'from',g->>'from','to',g->>'to','day',today,'currency',cur,
   'rows',coalesce(items,'[]'),'facts',facts,'issues',issues,'brief',facts-'weakest'-'hour');
END $$;

CREATE FUNCTION agent_guest_refresh(p text,focus text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF agent_allowed(p) THEN RETURN (SELECT guest_projection(i,focus) FROM "AgentInstance" i WHERE i.id=p AND i.version=4); END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION guest_projection("AgentInstance",text),guest_menu(text,timestamp,timestamp,text,jsonb,text),agent_guest_refresh(text,text) FROM PUBLIC;
-- One tick examines one due principal. Coalesce bursts to the newest durable event.
CREATE OR REPLACE FUNCTION agent_tick() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; r text; localtime_at timestamp; signal text; eligible boolean;
BEGIN
 SELECT * INTO a FROM "AgentInstance" WHERE active AND licensed AND "nextTick"<=clock_timestamp()
 ORDER BY "nextTick",id LIMIT 1;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Acquire lifecycle and grant locks before upgrading the instance lock.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('tick:'||a.id,0)) THEN RETURN false; END IF;
 eligible:=agent_allowed(a.id);
 SELECT i.* INTO a FROM "AgentInstance" i WHERE i.id=a.id AND i.active AND i.licensed AND i."nextTick"<=clock_timestamp() FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN false; END IF;
 r:=a."restaurantId";
 UPDATE "AgentInstance" SET "nextTick"=clock_timestamp()+interval '1 minute' WHERE id=a.id;
 IF NOT eligible THEN RETURN true; END IF;
 localtime_at:=clock_timestamp() AT TIME ZONE (a.policy->>'zone');
 IF a.policy->>'daily' IS NOT NULL AND to_char(localtime_at,'HH24:MI')>=a.policy->>'daily' THEN
   PERFORM agent_enqueue(a.id,'DAILY',to_char(localtime_at,'YYYY-MM-DD'));
 END IF;
 IF (a.policy->>'events')::boolean THEN
   IF a.version=2 THEN
    SELECT nullif(concat_ws(':',max(e.seq),
      (SELECT max(j."postedAt") FROM "BookJournal" j WHERE j."restaurantId"=r AND j.currency=a.policy#>>'{finance,currency}' AND j.state='POSTED'
       AND j.day BETWEEN p."fromDay" AND p."thruDay" AND j.kind=ANY(finance_sources(a.kind))),
      CASE WHEN a.kind='RECONCILIATION' THEN (SELECT max("createdAt") FROM "BankRow" WHERE "restaurantId"=r AND currency=a.policy#>>'{finance,currency}' AND day BETWEEN p."fromDay" AND p."thruDay") END),'')
    INTO signal FROM "BookPeriod" p LEFT JOIN "BookEvent" e ON e."restaurantId"=r AND e.currency=a.policy#>>'{finance,currency}' AND e.day BETWEEN p."fromDay" AND p."thruDay"
      AND e.kind=ANY(finance_sources(a.kind))
    WHERE p.id=a.policy#>>'{finance,periodId}' AND p."restaurantId"=r
    GROUP BY p.id;
    signal:=a.revision||':'||signal;
   ELSIF a.version=3 THEN
    SELECT a.revision||':'||id INTO signal FROM "WorkforceEvent" WHERE "restaurantId"=r AND
     kind=ANY(CASE a.kind
      WHEN 'SCHEDULER' THEN ARRAY['TARGET','AVAILABLE','ASSIGN','UNSCHEDULE','STATUS','LEAVE','ABSENCE']
      WHEN 'ATTENDANCE_OFFICER' THEN ARRAY['CLOCK','CORRECTION','MANUAL','SHEET','ASSIGN','UNSCHEDULE']
      WHEN 'LEAVE_COORDINATOR' THEN ARRAY['LEAVE','CANCEL','BALANCE','LEAVE_POLICY']
      WHEN 'HR_ADMIN' THEN ARRAY['CREATE','STATUS','LINK','WITHDRAW','CHECKLIST']
      WHEN 'TRAINING' THEN ARRAY['CREATE','COURSE','ENROL','PROGRESS','VERIFY']
      WHEN 'RECRUITMENT' THEN ARRAY['VACANCY','INTAKE']
      WHEN 'PAYROLL_PREP' THEN ARRAY['POLICY','RATE','ITEM','RUN','SHEET','DECIDE']
     END) ORDER BY "createdAt" DESC,id DESC LIMIT 1;
   ELSIF a.version=4 THEN
    CASE a.kind
     WHEN 'DIGITAL_WAITER' THEN SELECT id||':'||version INTO signal FROM "Order" WHERE "restaurantId"=r ORDER BY greatest("readyAt","startedAt","acceptedAt","finishedAt","createdAt") DESC,id DESC LIMIT 1;
     WHEN 'MENU_ANALYST' THEN SELECT id INTO signal FROM "Order" WHERE "restaurantId"=r AND status='COMPLETED' AND currency=a.policy#>>'{guest,currency}' ORDER BY "finishedAt" DESC,id DESC LIMIT 1;
     ELSE SELECT id||':'||revision INTO signal FROM "GuestWork" WHERE "restaurantId"=r AND "expiresAt">now() AT TIME ZONE 'UTC' AND kind=CASE a.kind
      WHEN 'RECEPTION' THEN 'WAIT' WHEN 'GUEST_SUPPORT' THEN 'CASE' WHEN 'MARKETING' THEN 'PLAN'
      WHEN 'REPUTATION' THEN 'FEEDBACK' WHEN 'LOYALTY' THEN 'ACTIVITY' WHEN 'CATERING' THEN 'EVENT' END
      ORDER BY "updatedAt" DESC,id DESC LIMIT 1;
    END CASE;
    signal:=a.revision||':'||signal;
   ELSE CASE a.kind
    WHEN 'INVENTORY' THEN SELECT id INTO signal FROM "InventoryMovement" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'PROCUREMENT' THEN SELECT id||':'||extract(epoch from "updatedAt") INTO signal FROM "PurchaseRequest" WHERE "restaurantId"=r ORDER BY "updatedAt" DESC,id DESC LIMIT 1;
    WHEN 'OPERATIONS' THEN SELECT id INTO signal FROM "ServiceEvent" WHERE "restaurantId"=r AND "orderId" IS NOT NULL ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'WORKFORCE' THEN SELECT id INTO signal FROM "WorkShift" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'EXECUTIVE' THEN SELECT id INTO signal FROM "AgentTask" WHERE "restaurantId"=r AND principal<>a.id AND state='DONE' AND EXISTS(SELECT FROM "AgentInstance" i WHERE i.id=principal AND (i.version=1 OR i.policy#>>'{finance,brief}'='true' OR i.policy#>>'{guest,brief}'='true' OR (i.kind<>'RECRUITMENT' AND i.policy#>>'{people,brief}'='true'))) ORDER BY finished DESC,id DESC LIMIT 1;
   END CASE; END IF;
   IF signal IS NOT NULL THEN PERFORM agent_enqueue(a.id,'EVENT',signal); END IF;
 END IF;
 RETURN true;
END $$;


CREATE OR REPLACE FUNCTION agent_brief(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE x "AgentInstance"; t "AgentTask"; refs jsonb:='[]'; omissions text[]:='{}'; guest jsonb:='[]'; people jsonb:='[]'; financial jsonb:='[]'; pending int:=0; n int; stock text[]:='{}'; supply boolean:=false; delays boolean:=false; staffing boolean:=false;
BEGIN
 FOR x IN SELECT * FROM "AgentInstance" WHERE "restaurantId"=a."restaurantId" AND kind<>'EXECUTIVE' AND (version=1 OR policy#>>'{finance,brief}'='true' OR policy#>>'{guest,brief}'='true' OR (kind<>'RECRUITMENT' AND policy#>>'{people,brief}'='true')) ORDER BY kind LOOP
  SELECT * INTO t FROM "AgentTask" q WHERE principal=x.id AND state='DONE' AND finished>now()-interval '24 hours' AND agent_current(q)
  ORDER BY finished DESC,id DESC LIMIT 1;
  IF NOT FOUND OR NOT agent_allowed(x.id) THEN omissions:=array_append(omissions,x.kind); CONTINUE; END IF;
  SELECT count(*) INTO n FROM "AgentAction" z JOIN "AgentTask" j ON j.id=z."taskId" AND j."restaurantId"=z."restaurantId"
   WHERE j.principal=x.id AND z.state='OPEN' AND agent_current(j) AND j.finished>now()-interval '24 hours';
  pending:=pending+n;
  IF x.version=4 THEN
   guest:=guest||jsonb_build_array(jsonb_build_object('kind',x.kind,'id',t.id,'finished',t.finished,'revision',t.revision,
    'issues',t.output->'issues','decisions',n,'currency',t.output->'currency','from',t.output->'from','to',t.output->'to','facts',t.output->'brief'));
   CONTINUE;
  END IF;
  IF x.version=3 THEN
   people:=people||jsonb_build_array(jsonb_build_object('kind',x.kind,'id',t.id,'finished',t.finished,'revision',t.revision,
    'issues',t.output->'issues','decisions',n,'month',t.output->'month','week',t.output->'week','gaps',t.output#>'{facts,gaps}','ready',t.output#>'{facts,ready}'));
   CONTINUE;
  END IF;
  IF x.version=2 THEN
   financial:=financial||jsonb_build_array(jsonb_build_object('kind',x.kind,'id',t.id,'finished',t.finished,'revision',t.revision,'decisions',n,
   'issues',t.output->'issues','unposted',t.output->'unposted','severity',t.output->'severity','currency',t.output->'currency','from',t.output->'from','to',t.output->'to'));
   CONTINUE;
  END IF;
  refs:=refs||jsonb_build_array(jsonb_build_object('kind',x.kind,'id',t.id,'finished',t.finished,'issues',t.output->'issues','decisions',n,
    'completed',(SELECT count(*) FROM "AgentTask" j WHERE principal=x.id AND state='DONE' AND agent_current(j) AND finished>now()-interval '24 hours')));
  IF x.kind='INVENTORY' THEN stock:=ARRAY(SELECT i->>'id' FROM jsonb_array_elements(t.output->'rows') i WHERE (i->>'shortage')::boolean OR (i->>'gap')::numeric>0);
  ELSIF x.kind='PROCUREMENT' THEN supply:=EXISTS(SELECT FROM jsonb_array_elements(t.output->'rows') i WHERE i->>'id'=ANY(stock) AND (i->>'open')::int>0);
  ELSIF x.kind='OPERATIONS' THEN delays:=(t.output->>'late')::int>0;
  ELSE staffing:=EXISTS(SELECT FROM jsonb_array_elements(t.output->'rows') i WHERE (i->>'gap')::int>0); END IF;
 END LOOP;
 RETURN jsonb_build_object('rows',refs,'finance',financial,'people',people,'guest',guest,'missing',4-jsonb_array_length(refs),'unavailable',omissions,'decisions',pending,
 'supplyConflict',supply,'coverageConflict',delays AND staffing, 'issues',pending+(supply)::int+(delays AND staffing)::int);
END $$;

CREATE OR REPLACE FUNCTION agent_run(job text,ticket text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t "AgentTask"; a "AgentInstance"; report jsonb; item jsonb; level_no int; started timestamptz:=clock_timestamp(); category text; final_state text; suppressed int:=0; prepared int:=0;
BEGIN
 SELECT * INTO t FROM "AgentTask" WHERE id=job AND state='RUNNING' AND lease=ticket AND expires>started FOR UPDATE;
 IF NOT FOUND THEN RETURN 'IGNORED'; END IF;
 BEGIN
  IF NOT agent_allowed(t.principal) OR NOT agent_current(t) OR t."createdAt"<started-interval '24 hours' THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
  SELECT * INTO a FROM "AgentInstance" WHERE id=t.principal;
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