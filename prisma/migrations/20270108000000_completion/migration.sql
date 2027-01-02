BEGIN;
CREATE TABLE "FiscalRecord"(
 id text PRIMARY KEY,"restaurantId" text NOT NULL,"actorId" text NOT NULL,"reviewerId" text,
 kind text NOT NULL,reference text NOT NULL,day text NOT NULL,currency text NOT NULL,data jsonb NOT NULL,
 state text NOT NULL,number text, "createdAt" timestamptz(3) NOT NULL DEFAULT now(),reviewed timestamptz(3),
 UNIQUE("restaurantId",id), UNIQUE("restaurantId",number),
 FOREIGN KEY("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY("restaurantId","reviewerId") REFERENCES "RestaurantUser"("restaurantId",id),
 CHECK ("actorId"<>"reviewerId" AND state IN ('DRAFT','REVIEW','APPROVED','REJECTED')
 AND (state IN ('APPROVED','REJECTED'))=("reviewerId" IS NOT NULL)));
CREATE INDEX fiscal_kind ON "FiscalRecord"("restaurantId",kind,day);
CREATE UNIQUE INDEX fiscal_reference ON "FiscalRecord"("restaurantId",reference) WHERE state<>'REJECTED';
CREATE UNIQUE INDEX fiscal_order ON "FiscalRecord"("restaurantId",(data->>'orderId')) WHERE kind='ORDER_COPY' AND state<>'REJECTED';
CREATE TRIGGER fiscal_frozen BEFORE UPDATE OR DELETE ON "FiscalRecord" FOR EACH ROW WHEN (OLD.state IN ('APPROVED','REJECTED')) EXECUTE FUNCTION preserve_ticket();
CREATE TABLE "StewardRecord"(id text PRIMARY KEY,scope text NOT NULL,category text NOT NULL,kind text NOT NULL,actor text NOT NULL,
 data jsonb NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now());
CREATE INDEX steward_lookup ON "StewardRecord"(scope,category,"createdAt");
CREATE TRIGGER steward_frozen BEFORE UPDATE OR DELETE ON "StewardRecord" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TABLE "FeedSchedule"("feedId" text PRIMARY KEY,"restaurantId" text NOT NULL,actor text NOT NULL,session int NOT NULL,revision int NOT NULL,
 epoch text NOT NULL,enabled boolean NOT NULL,minutes int NOT NULL CHECK(minutes BETWEEN 5 AND 10080),size int NOT NULL CHECK(size BETWEEN 1 AND 256),
 due timestamptz(3) NOT NULL,ticket text,expires timestamptz(3),job text,attempts int NOT NULL DEFAULT 0, failures int NOT NULL DEFAULT 0,status text NOT NULL,
 FOREIGN KEY("restaurantId","feedId") REFERENCES "DataFeed"("restaurantId",id),
 FOREIGN KEY("restaurantId",actor) REFERENCES "RestaurantUser"("restaurantId",id));
CREATE INDEX feed_clock ON "FeedSchedule"(enabled,due);
-- Signed amounts come only from approved postings. Keep balances by source and currency.
CREATE FUNCTION fiscal_balances(r text,cut text,cc text) RETURNS TABLE(
 id text,kind text,customer text,day text,due text,amount numeric,outstanding numeric,posted boolean,disputed boolean)
 LANGUAGE sql STABLE AS $$
 WITH docs AS (
 SELECT f.*,j.id IS NOT NULL booked FROM "FiscalRecord" f
 LEFT JOIN "BookJournal" j ON j."restaurantId"=r AND j."sourceKey"=f.kind||':'||f.id AND j.state='POSTED' AND j.day<=cut
 WHERE f."restaurantId"=r AND f.state='APPROVED' AND f.currency=cc AND f.day<=cut
 ), applied AS (
 SELECT d.data->>'invoice' invoice,d.data->>'receipt' receipt,
 (d.data->>'amount')::numeric*CASE WHEN d.kind='AR_UNAPPLY' THEN -1 ELSE 1 END value
 FROM docs d WHERE d.booked AND d.kind IN ('AR_APPLY','AR_CREDIT','AR_UNAPPLY','AR_REFUND'))
 SELECT f.id,f.kind,f.data->>'customer',f.day,f.data->>'due',(f.data->>'amount')::numeric,
 CASE WHEN f.booked THEN (f.data->>'amount')::numeric-coalesce((SELECT sum(value) FROM applied a WHERE
 (f.kind='AR_BILL' AND a.invoice=f.id) OR (f.kind='AR_CASH' AND a.receipt=f.id AND a.invoice IS DISTINCT FROM f.id)),0) END,f.booked,
 coalesce((SELECT d.kind='DISPUTE' FROM docs d WHERE d.kind IN ('DISPUTE','RELEASE') AND d.data->>'invoice'=f.id ORDER BY reviewed DESC,d.id DESC LIMIT 1),false)
 FROM docs f WHERE f.kind IN ('AR_BILL','AR_CASH')
$$;
REVOKE ALL ON FUNCTION fiscal_balances(text,text,text) FROM PUBLIC;

CREATE FUNCTION plan_actuals(r text,period text,cc text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH budgets AS (
 SELECT DISTINCT ON (data->>'department') id, data b FROM "FiscalRecord"
 WHERE "restaurantId"=r AND state='APPROVED' AND kind='BUDGET' AND currency=cc AND data->>'periodId'=period
 ORDER BY data->>'department',(data->>'version')::int DESC
 ), items AS (
 SELECT a.category,a.code,l.debit-l.credit value,j.snapshot#>>'{meta,department}' dept
 FROM "BookJournal" j JOIN "BookLine" l ON l."restaurantId"=r AND l."journalId"=j.id
 JOIN "BookAccount" a ON a."restaurantId"=r AND a.id=l."accountId"
 WHERE j."restaurantId"=r AND j.state='POSTED' AND j.currency=cc AND j."periodId"=period
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'department',b->>'department','version',b->'version','actualRevenue',revenue::text,'actualExpense',expense::text,
 'actualCapital',capital::text,'forecast',b->'forecast','revenueVariance',(revenue-(b->>'revenue')::numeric)::text,
 'expenseVariance',(expense-(b->>'expense')::numeric)::text,'capitalVariance',(capital-(b->>'capital')::numeric)::text,
 'profit',CASE WHEN b->>'department'='ALL' OR missing=0 THEN (revenue-expense)::text END,'unassigned',missing)
 ORDER BY id),'[]') FROM (
 SELECT id,b,(SELECT coalesce(-sum(value),0) FROM items WHERE category='REVENUE' AND (b->>'department'='ALL' OR dept=b->>'department')) revenue,
 (SELECT coalesce(sum(value),0) FROM items WHERE category IN ('EXPENSE','COST') AND (b->>'department'='ALL' OR dept=b->>'department')) expense,
 (SELECT coalesce(sum(value),0) FROM items WHERE category='ASSET' AND code=b->>'capitalCode' AND (b->>'department'='ALL' OR dept=b->>'department')) capital,
 (SELECT count(*) FROM items WHERE category IN ('EXPENSE','COST','REVENUE') AND dept IS NULL) missing FROM budgets) actuals
$$;
CREATE FUNCTION plan_commitments(r text,cc text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('committed',sum(round(l."unitMinor"*(l."orderedMicros"-l."receivedMicros")/1000000))::text,
 'unpriced',count(*) FILTER(WHERE l."unitMinor" IS NULL OR l."orderedMicros" IS NULL),'openLines',count(*))
 FROM "PurchaseRequestLine" l JOIN "PurchaseRequest" p ON p."restaurantId"=r AND p.id=l."purchaseRequestId"
 WHERE l."restaurantId"=r AND p.status IN ('ORDERED','PARTIAL') AND p.currency=cc AND (l."orderedMicros" IS NULL OR l."orderedMicros">l."receivedMicros")
$$;
CREATE FUNCTION ar_integrity(r text,cc text,cut text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 WITH balances AS (SELECT * FROM fiscal_balances(r,cut,cc)), totals AS (
 SELECT coalesce(sum(outstanding) FILTER(WHERE kind='AR_BILL'),0) receivable,coalesce(sum(outstanding) FILTER(WHERE kind='AR_CASH'),0) unused,
 count(*) FILTER(WHERE outstanding<0) invalid FROM balances),
 ledger AS (
 SELECT coalesce(sum(l.debit-l.credit) FILTER(WHERE a.code='110'),0) control,
 coalesce(sum(l.credit-l.debit) FILTER(WHERE a.code='203'),0) liability
 FROM "BookJournal" j JOIN "BookLine" l ON l."restaurantId"=r AND l."journalId"=j.id JOIN "BookAccount" a ON a."restaurantId"=r AND a.id=l."accountId"
 WHERE j."restaurantId"=r AND j.currency=cc AND j.day<=cut AND j.state='POSTED' AND left(j.kind,3)='AR_')
 SELECT jsonb_build_object('arControl',control::text,'arOpen',receivable::text,'unapplied',unused::text,
 'liability',liability::text,'differences',invalid+(control<>receivable)::int+(liability<>unused)::int) FROM ledger,totals
$$;
REVOKE ALL ON FUNCTION plan_actuals(text,text,text), plan_commitments(text,text),ar_integrity(text,text,text) FROM PUBLIC;
ALTER FUNCTION finance_sources(text) RENAME TO base_finance_sources;
CREATE FUNCTION finance_sources(k text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
 SELECT base_finance_sources(k)||CASE WHEN k='CONTROLLER' THEN ARRAY['AR_BILL','AR_CASH','AR_REFUND','AR_CREDIT','AR_APPLY','AR_UNAPPLY'] ELSE '{}'::text[] END
$$;
REVOKE ALL ON FUNCTION finance_sources(text) FROM PUBLIC;
ALTER FUNCTION finance_projection("AgentInstance") RENAME TO base_finance_projection;
CREATE FUNCTION finance_projection(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE v jsonb:=base_finance_projection(a); r text:=a."restaurantId"; cc text:=a.policy#>>'{finance,currency}';
 p "BookPeriod"; x jsonb:='{}'; n int:=0; extra int:=0; budget jsonb;
BEGIN
 SELECT * INTO STRICT p FROM "BookPeriod" WHERE id=a.policy#>>'{finance,periodId}' AND "restaurantId"=r;
 IF a.kind IN ('INTERNAL_AUDIT','RECEIVABLES','BOOKKEEPING') THEN
  SELECT count(*) INTO n FROM "FiscalRecord" f WHERE f."restaurantId"=r AND f.currency=cc AND f.day<=p."thruDay" AND left(f.kind,3)='AR_' AND f.state='APPROVED'
   AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=r AND j."sourceKey"=f.kind||':'||f.id AND j.state='POSTED' AND j.day<=p."thruDay");
  x:=jsonb_build_object('missingCustomerJournals',n);
  IF a.kind<>'BOOKKEEPING' THEN
   x:=x||ar_integrity(r,cc,p."thruDay");
   n:=n+(x->>'differences')::int;
  END IF;
  IF a.kind='RECEIVABLES' THEN
   SELECT x||jsonb_build_object('issued',count(*) FILTER(WHERE kind='AR_BILL'),'overdueInvoices',count(*) FILTER(WHERE outstanding>0 AND due<least(p."thruDay",(now() AT TIME ZONE p.zone)::date::text)),
    'openReceipts',count(*) FILTER(WHERE kind='AR_CASH' AND outstanding>0),'disputes',count(*) FILTER(WHERE disputed),
    'appliedCredits',(SELECT count(*) FROM "BookJournal" WHERE "restaurantId"=r AND day BETWEEN p."fromDay" AND p."thruDay" AND currency=cc AND state='POSTED' AND kind='AR_CREDIT')) INTO x FROM fiscal_balances(r,p."thruDay",cc);
   n:=n+(x->>'overdueInvoices')::int+(x->>'openReceipts')::int+(x->>'disputes')::int;
  END IF;
 ELSIF a.kind IN ('CONTROLLER','PAYABLES') THEN
  x:=plan_commitments(r,cc);n:=(x->>'unpriced')::int;
  IF a.kind='CONTROLLER' THEN
   budget:=plan_actuals(r,p.id,cc);
   SELECT count(*) INTO extra FROM jsonb_array_elements(budget) t WHERE (t->>'expenseVariance')::numeric>0 OR (t->>'revenueVariance')::numeric<0 OR (t->>'capitalVariance')::numeric>0;
   x:=x||jsonb_build_object('budgets',jsonb_array_length(budget),'adverseBudgets',extra,'budgetTag',md5(budget::text)); n:=n+extra;
  END IF;
 END IF;
 RETURN v||jsonb_build_object('facts',(v->'facts')||x,'issues',(v->>'issues')::int+n);
END $$;
REVOKE ALL ON FUNCTION finance_projection("AgentInstance") FROM PUBLIC;

CREATE FUNCTION schedule_candidate(a "AgentInstance",banned text[]) RETURNS jsonb LANGUAGE plpgsql SET jit=off AS $$
DECLARE
 r text:=a."restaurantId"; z text:=a.policy->>'zone'; cfg jsonb:=a.policy->'people'; limits jsonb:=cfg->'limits';
 first_day date:=(cfg->>'week')::date; slot record; person record; evidence jsonb; reason text;
 rest_gap interval:=make_interval(mins=>(limits->>'rest')::int);
 starts timestamp; ends timestamp; last_day date; duration int; forecast int; guests int; live int;
 need int; covered int; gaps int:=0; prevented int:=0; requested int:=0; filled int:=0;
 proposed jsonb:='[]'; periods jsonb:='[]'; excluded jsonb; advisor jsonb; truncated boolean:=false;
BEGIN
 SELECT jsonb_build_object('id',j.id,'forecast',j.output->'forecast','peak',j.output->'peak','rows',j.output->'rows') INTO advisor
 FROM "AgentTask" j JOIN "AgentInstance" i ON i.id=j.principal AND i."restaurantId"=r
 WHERE j."restaurantId"=r AND i.kind='WORKFORCE' AND j.state='DONE' AND j.finished>now()-interval '24 hours'
 AND j.output->>'zone'=z AND agent_current(j) AND agent_allowed(i.id) ORDER BY j.finished DESC,j.id DESC LIMIT 1;
 FOR slot IN
  SELECT v.id,v.data d,(v.data->>'day')::date dy,t.id template,t.start,t."end",t.minutes
  FROM people_latest v JOIN "ShiftTemplate" t ON t."restaurantId"=r AND t.id=v.data->>'templateId' AND NOT t.rest
  WHERE v."restaurantId"=r AND v.kind='TARGET' AND v.data->>'day' BETWEEN first_day::text AND (first_day+6)::text
  AND (v.data->>'seats')::int>0 ORDER BY dy,t.start,t.id,v.key LIMIT 101
 LOOP
  IF jsonb_array_length(periods)>=100 THEN truncated:=true; EXIT; END IF;
  last_day:=slot.dy+(slot."end"<=slot.start)::int;
  starts:=people_wall(slot.dy+slot.start::time,z);
  ends:=people_wall(last_day+slot."end"::time,z);
  duration:=extract(epoch FROM ends-starts)::int/60-slot.minutes;
  -- Count matching completed intervals over four previous local weekdays.
  SELECT count(*) INTO forecast FROM "Order" o
   WHERE o."restaurantId"=r AND o.status='COMPLETED' AND o."finishedAt" BETWEEN (now() AT TIME ZONE 'UTC')-interval '28 days' AND (now() AT TIME ZONE 'UTC')
   AND EXISTS(SELECT FROM generate_series(0,28)n WHERE extract(isodow FROM (now() AT TIME ZONE z)::date-n)=extract(isodow FROM slot.dy)
    AND (o."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE z)-( (now() AT TIME ZONE z)::date-n+slot.start::time)
     >=interval '0' AND (o."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE z)<((now() AT TIME ZONE z)::date-n+(last_day-slot.dy)+slot."end"::time));
  SELECT coalesce(sum(b.guests),0) INTO guests FROM "Reservation" b WHERE b."restaurantId"=r AND b.status='CONFIRMED'
   AND b.date<ends AND b.date+make_interval(mins=>b."durationMinutes")>starts;
  SELECT count(*) INTO live FROM "Order" WHERE "restaurantId"=r AND status IN ('PENDING','ACCEPTED','PREPARING','READY')
   AND now() AT TIME ZONE 'UTC' BETWEEN starts-interval '2 hours' AND ends;
  need:=greatest((slot.d->>'seats')::int,ceil(greatest(guests+live,forecast/4.0)/(slot.d->>'capacity')::numeric));
  reason:=CASE WHEN starts IS NULL OR ends IS NULL THEN 'DST'
   WHEN starts<=clock_timestamp() AT TIME ZONE 'UTC' THEN 'PAST'
   WHEN duration NOT BETWEEN 1 AND (limits->>'daily')::int OR slot.minutes<(limits->>'break')::int THEN 'DURATION'
   WHEN slot.d->>'zone' IS DISTINCT FROM z THEN 'ZONE'
   WHEN EXISTS(SELECT FROM "PayrollRun" WHERE "restaurantId"=r AND month=left(slot.dy::text,7) AND state='FINALIZED') THEN 'LOCKED' END;
  excluded:='{}';
  SELECT count(DISTINCT e.id) INTO covered FROM "WorkShift" s JOIN "Employee" e ON e."restaurantId"=r AND e.id=s."employeeId"
    AND e.department=slot.d->>'department' AND e.position=slot.d->>'position' AND e."startDate"<=slot.dy::text
    AND (e."endDate" IS NULL OR e."endDate">=(CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END)::text) AND e.status='ACTIVE' AND (coalesce(slot.d->>'qualification','')='' OR EXISTS(
     SELECT FROM people_latest course JOIN people_latest training ON training."restaurantId"=r AND training.kind='ENROL' AND training.data->>'course'=course.id
     JOIN people_latest proof ON proof."restaurantId"=r AND proof.kind='VERIFY' AND proof.key=training.id
     WHERE course."restaurantId"=r AND course.kind='COURSE' AND course.id=slot.d->>'qualification' AND course.data->>'active'='true'
      AND course.data->>'position'=e.position AND training."employeeId"=e.id AND ((course.data->>'repeat')::int=0
       OR (proof."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE z)::date+(course.data->>'repeat')::int>
        CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END)))
   WHERE s."restaurantId"=r AND s."templateId"=slot.template AND s."startAt"=starts AND s."endAt"=ends
    AND s.state<>'REPLACED' AND s.override IS NULL
    AND NOT EXISTS(SELECT FROM people_latest v WHERE v."restaurantId"=r AND v.kind='AVAILABLE' AND v."employeeId"=e.id
      AND v.data->>'day'=slot.dy::text AND v.data->>'templateId'=slot.template AND v.data->>'preference'='NO')
    AND NOT people_away(r,e.id,slot.dy,CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END,starts,ends);
  evidence:=jsonb_build_object('target',slot.id,'day',slot.dy,'templateId',slot.template,'start',slot.start,'end',slot."end",
    'department',slot.d->>'department','position',slot.d->>'position','required',need,'covered',covered,'history',forecast,'guests',guests,'live',live);
  requested:=requested+need;
  IF reason IS NULL AND covered<need THEN
   FOR person IN
    WITH pool AS MATERIALIZED (
     SELECT e.id,v.id availability,v.data->>'preference' pref,CASE
      WHEN v.id=ANY(banned) THEN 'ALTERNATIVE' WHEN v.id IS NULL OR v.data->>'preference'='NO' OR v.data->>'zone' IS DISTINCT FROM z THEN 'UNAVAILABLE'
      WHEN e."startDate">slot.dy::text OR e."endDate"<(CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END)::text THEN 'EMPLOYMENT'
      WHEN people_away(r,e.id,slot.dy,CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END,starts,ends) THEN 'AWAY' END problem
     FROM "Employee" e LEFT JOIN people_latest v ON v."restaurantId"=r AND v.kind='AVAILABLE' AND v."employeeId"=e.id
      AND v.data->>'day'=slot.dy::text AND v.data->>'templateId'=slot.template
     WHERE e."restaurantId"=r AND e.status='ACTIVE' AND (coalesce(slot.d->>'qualification','')='' OR EXISTS(
     SELECT FROM people_latest course JOIN people_latest training ON training."restaurantId"=r AND training.kind='ENROL' AND training.data->>'course'=course.id
     JOIN people_latest proof ON proof."restaurantId"=r AND proof.kind='VERIFY' AND proof.key=training.id
     WHERE course."restaurantId"=r AND course.kind='COURSE' AND course.id=slot.d->>'qualification' AND course.data->>'active'='true'
      AND course.data->>'position'=e.position AND training."employeeId"=e.id AND ((course.data->>'repeat')::int=0
       OR (proof."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE z)::date+(course.data->>'repeat')::int>
        CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END))) AND e.department=slot.d->>'department' AND e.position=slot.d->>'position'
    ), shifts AS (
     SELECT s."employeeId" emp,s.day,s."startAt" b,s."endAt" f,CASE WHEN t.rest THEN 0 ELSE (extract(epoch FROM s."endAt"-s."startAt")/60)::int-t.minutes END mins,
      s."templateId"=slot.template unpopular
     FROM "WorkShift" s JOIN "ShiftTemplate" t ON t."restaurantId"=r AND s."templateId"=t.id
     WHERE s."restaurantId"=r AND s.state<>'REPLACED' AND s.day BETWEEN (first_day-28)::text AND (first_day+10)::text
     UNION ALL SELECT j->>'employeeId',j->>'day',(j->>'starts')::timestamp,(j->>'ends')::timestamp,(j->>'minutes')::int,j->>'templateId'=slot.template
     FROM jsonb_array_elements(proposed) j
    ), loads AS (
     SELECT emp,count(*) FILTER(WHERE unpopular) burden,
      bool_or(b<ends+rest_gap AND f>starts-rest_gap) collision,
      sum(mins) FILTER(WHERE day=slot.dy::text) daily,
      sum(mins) FILTER(WHERE day BETWEEN first_day::text AND (first_day+6)::text) weekly
     FROM shifts GROUP BY emp
    )
    SELECT p.*,burden,coalesce(weekly,0)+duration load,coalesce(problem,CASE WHEN collision THEN 'REST'
      WHEN coalesce(daily,0)+duration>(limits->>'daily')::int OR coalesce(weekly,0)+duration>(limits->>'weekly')::int THEN 'LIMIT' END) obstacle
    FROM pool p LEFT JOIN loads ON emp=p.id
    ORDER BY CASE WHEN (slot.d->>'undesirable')::boolean THEN coalesce(burden,0) END,
     CASE pref WHEN 'PREFER' THEN 0 WHEN 'AVOID' THEN 2 ELSE 1 END, load,p.id
   LOOP
    IF person.obstacle IS NOT NULL THEN
      prevented:=prevented+1;
      excluded:=excluded||jsonb_build_object(person.obstacle,coalesce((excluded->>person.obstacle)::int,0)+1);
      CONTINUE;
    END IF;
    IF jsonb_array_length(proposed)>=100 THEN reason:='CAPACITY'; EXIT; END IF;
    proposed:=proposed||jsonb_build_array((evidence-'covered'-'live'-'history'-'guests')||jsonb_build_object('action','SHIFT_DRAFT',
     'id',person.availability,'employeeId',person.id,'preference',person.pref,'starts',starts,'ends',ends,'minutes',duration,
     'burdenScore',CASE WHEN (slot.d->>'undesirable')::boolean THEN 2*coalesce(person.burden,0)+1 ELSE 0 END,
     'loadScore',person.load::bigint*person.load-(person.load-duration)::bigint*(person.load-duration),
     'excess',greatest(0,person.load-(limits->>'regular')::int)-greatest(0,person.load-duration-(limits->>'regular')::int),
     'overtime',person.load>(limits->>'regular')::int));
    covered:=covered+1;
    EXIT WHEN covered>=need;
   END LOOP;
  END IF;
  gaps:=gaps+greatest(0,need-covered);filled:=filled+least(need,covered);
  periods:=periods||jsonb_build_array(evidence||jsonb_build_object('gap',greatest(0,need-covered),'reason',
    coalesce(reason,CASE WHEN covered<need THEN 'SHORT' END),'excluded',excluded,
    'peakGap',(SELECT j->'gap' FROM jsonb_array_elements(advisor->'rows') j WHERE j->>'day'=slot.dy::text LIMIT 1)));
 END LOOP;
 RETURN jsonb_build_object('rows',proposed,'periods',periods,'advisor',advisor-'rows',
  'facts',jsonb_build_object('required',requested,'filled',filled,'gaps',gaps,'prevented',prevented,'truncated',truncated,'proposed',jsonb_array_length(proposed)),
  'issues',truncated::int+gaps+jsonb_array_length(proposed)+(requested=0)::int);
END $$;


CREATE FUNCTION schedule_score(plan jsonb) RETURNS bigint[] LANGUAGE sql IMMUTABLE AS $$
 SELECT ARRAY[(plan#>>'{facts,gaps}')::bigint,coalesce(sum((x->>'excess')::bigint),0)::bigint,
 coalesce(sum((x->>'burdenScore')::bigint),0)::bigint,coalesce(sum((x->>'loadScore')::bigint),0)::bigint,
 coalesce(sum(CASE x->>'preference' WHEN 'PREFER' THEN 0 WHEN 'AVOID' THEN 2 ELSE 1 END),0)]
 FROM jsonb_array_elements(plan->'rows') x
$$;
-- Explore alternative feasible week plans, never search arbitrary employee attributes.
CREATE OR REPLACE FUNCTION people_schedule(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql SET jit=off AS $$
DECLARE
 best jsonb:=schedule_candidate(a,'{}'); trial jsonb; score bigint[]:=schedule_score(best);
 original bigint:=score[1]; agenda jsonb:='[[]]'; visited int:=0; idx int; worker text; branch jsonb; candidate jsonb;
 slots int:=jsonb_array_length(best->'periods'); headcount int; cap int;
BEGIN
 SELECT count(*) INTO headcount FROM (SELECT e.id FROM "Employee" e WHERE e."restaurantId"=a."restaurantId" AND e.status='ACTIVE'
 AND EXISTS(SELECT FROM jsonb_array_elements(best->'periods') p WHERE p->>'department'=e.department AND p->>'position'=e.position) LIMIT 101) t;
 cap:=CASE WHEN slots<=8 AND headcount<=40 THEN 18 WHEN slots<=20 AND headcount<=100 THEN 4 ELSE 1 END;
 WHILE visited<least(jsonb_array_length(agenda),cap) LOOP
   branch:=agenda->visited;
   trial:=CASE WHEN visited=0 THEN best ELSE schedule_candidate(a,ARRAY(SELECT jsonb_array_elements_text(branch))) END;
   visited:=visited+1;
   IF schedule_score(trial)<score THEN score:=schedule_score(trial);best:=trial; END IF;
   FOR worker IN SELECT x->>'id' FROM jsonb_array_elements(trial->'rows') WITH ORDINALITY v(x,n) ORDER BY n LOOP
     EXIT WHEN jsonb_array_length(agenda)>=cap;
     SELECT jsonb_agg(v ORDER BY v) INTO candidate FROM jsonb_array_elements_text(branch||to_jsonb(worker)) v;
     IF NOT EXISTS(SELECT FROM jsonb_array_elements(agenda) old WHERE old=candidate) THEN agenda:=agenda||jsonb_build_array(candidate); END IF;
   END LOOP;
 END LOOP;
 RETURN jsonb_set(best,'{facts}',(best->'facts')||jsonb_build_object('candidates',visited,'baselineGap',original,
 'fallback',cap=1,'overtimeMinutes',score[2],'rotationPenalty',score[3],'loadPenalty',score[4],'preferencePenalty',score[5]));
END $$;
REVOKE ALL ON FUNCTION schedule_candidate("AgentInstance",text[]),schedule_score(jsonb) FROM PUBLIC;

-- One scheduler reservation per installation, fenced on restore or server restart.
CREATE FUNCTION feed_fence() RETURNS text LANGUAGE sql STABLE AS $$
 SELECT oid::text||':'||extract(epoch FROM pg_postmaster_start_time())::text FROM pg_database WHERE datname=current_database()
$$;
CREATE FUNCTION schedule_live(s "FeedSchedule",f "DataFeed") RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 IF current_database()<>'postgres' OR NOT s.enabled OR s."restaurantId"<>f."restaurantId" OR s."feedId"<>f.id
 OR NOT EXISTS(SELECT FROM "PaymentSandbox" WHERE "databaseName"=current_database())
 OR NOT EXISTS(SELECT FROM "Restaurant" WHERE id=s."restaurantId" AND status='ACTIVE' FOR SHARE)
 OR NOT EXISTS(SELECT FROM "RestaurantUser" WHERE id=s.actor AND "restaurantId"=s."restaurantId" AND role='OWNER' AND "isActive" AND "sessionVersion"=s.session FOR SHARE)
 OR (integration_epoch(f)||':'||feed_fence()) IS DISTINCT FROM s.epoch THEN RETURN false; END IF;
 RETURN EXISTS (SELECT FROM "ServicePass" p JOIN "ServiceOffer" o ON o.id=p."offerId"
 WHERE p."restaurantId"=f."restaurantId" AND o.data#>>'{connection,domain}'=f.domain
 AND o.data#>'{connection,providers}' ? f.provider AND market_live(p.id));
END $$;
CREATE FUNCTION feed_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE s "FeedSchedule";f "DataFeed"; j "SyncBatch"; prior "SyncBatch"; stamp timestamptz:=date_trunc('milliseconds',clock_timestamp());
 daily_limit int; row_limit int; cc text; z text; business text; seq int;
BEGIN
 SELECT * INTO s FROM "FeedSchedule" WHERE enabled AND due<=stamp AND (expires IS NULL OR expires<=stamp) ORDER BY due,"feedId" LIMIT 1;
 IF NOT FOUND OR NOT pg_try_advisory_xact_lock(hashtextextended('feed:'||s."restaurantId",0)) THEN RETURN NULL; END IF;
 SELECT x.* INTO s FROM "FeedSchedule" x WHERE x."feedId"=s."feedId" AND x.enabled AND x.due<=stamp AND (x.expires IS NULL OR x.expires<=stamp) FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO STRICT f FROM "DataFeed" WHERE id=s."feedId" FOR SHARE;
 IF NOT schedule_live(s,f) OR s.attempts>=3 THEN
  UPDATE "SyncBatch" SET state='CANCELLED' WHERE id=s.job AND state IN ('READY','RETRY');
  UPDATE "FeedSchedule" SET enabled=false,status='REVIEW',expires=NULL,ticket=NULL WHERE "feedId"=f.id;
  INSERT INTO "IntegrationLog"(id,scope,actor,operation,ref) VALUES(gen_random_uuid()::text,f."restaurantId",'scheduler','REVIEW',f.id);
  RETURN '{"state":"REVIEW"}';
 END IF;
 IF s.job IS NULL THEN
  SELECT min(daily),min("maxRows") INTO daily_limit,row_limit FROM "IntegrationGate" WHERE id IN ('*','R:'||f."restaurantId",'V:'||f.provider||':1');
  IF (SELECT count(*) FROM "SyncBatch" WHERE "restaurantId"=f."restaurantId" AND observed>=date_trunc('day',stamp,'UTC'))>=daily_limit
    OR s.size>row_limit OR EXISTS(SELECT FROM "SyncBatch" WHERE "feedId"=f.id AND state IN ('READY','RETRY')) THEN
   UPDATE "FeedSchedule" SET due=stamp+interval '5 minutes', status='LIMIT' WHERE "feedId"=f.id;
   RETURN '{"state":"LIMIT"}';
  END IF;
  SELECT p.currency,t."timeZone" INTO STRICT cc,z FROM "RestaurantSettings" t JOIN "RestaurantProfile" p USING("restaurantId") WHERE t."restaurantId"=f."restaurantId";
  business:=(stamp AT TIME ZONE z)::date::text;
  SELECT * INTO prior FROM "SyncBatch" WHERE id=f.current AND "feedId"=f.id AND epoch=integration_epoch(f) AND state='COMPLETE'
   AND period=business AND zone=z AND currency=cc AND size=s.size;
  SELECT coalesce(max(sequence),0)+1 INTO seq FROM "SyncBatch" WHERE "feedId"=f.id;
  INSERT INTO "SyncBatch"(id,"restaurantId","feedId",sequence,epoch,base,state,size,scenario,zone,currency,period,observed,due,records)
  VALUES(gen_random_uuid()::text,f."restaurantId",f.id,seq,integration_epoch(f),prior.id,'READY',s.size,'STANDARD',z,cc,business,stamp,stamp,coalesce(prior.records,'[]')) RETURNING * INTO j;
 ELSE
  SELECT * INTO STRICT j FROM "SyncBatch" WHERE id=s.job AND "feedId"=f.id AND state IN ('READY','RETRY');
 END IF;
 UPDATE "FeedSchedule" SET status='LEASED',ticket=gen_random_uuid()::text,expires=stamp+interval '30 seconds',job=j.id,attempts=attempts+1
 WHERE "feedId"=f.id RETURNING * INTO s;
 RETURN jsonb_build_object('ticket',s.ticket,'job',to_jsonb(j),'feed',to_jsonb(f),'now',stamp);
END $$;
-- Reconstruct the allowlisted fixture shape inside the trust boundary. A lease
-- authorizes one page only. It never authorizes changing another page or the aggregates.
CREATE FUNCTION fixture_page(j "SyncBatch",domain_key text,step int,payload jsonb,done boolean)
 RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE i int; slot text; item jsonb; data jsonb; facts jsonb; a jsonb:=payload->'records';
BEGIN
 FOR i IN 0..jsonb_array_length(a)-1 LOOP
  item:=a->i;
  IF (j.base IS NOT NULL AND i%4<>0) OR (CASE WHEN j.base IS NULL THEN i ELSE i/4 END) NOT BETWEEN j.cursor AND step-1 THEN
    IF item IS DISTINCT FROM j.records->i THEN RETURN false; END IF;
    CONTINUE;
  END IF;
  slot:=lpad((i+1)::text,3,'0');
  data:=CASE domain_key
   WHEN 'STOCK' THEN '{"balance":5000,"minimum":6000,"received":2000,"issued":1000,"unit":"g","originalUnit":"kg"}'::jsonb
   WHEN 'BUY' THEN jsonb_build_object('supplier','REF-'||slot,'pending',i%2,'due',i%2,'unit','each')
   WHEN 'SALES' THEN jsonb_build_object('product','REF-'||slot,'orders',10,'delayed',i%3,'sold',10,'cost',1000+j.sequence,'gross',CASE WHEN i%2=1 THEN 1200 ELSE 950 END)
   WHEN 'TABLES' THEN jsonb_build_object('booked',i%10,'capacity',8,'waiting',i%2)
   WHEN 'COVER' THEN jsonb_build_object('available',i%4,'needed',2)
   WHEN 'BOOK' THEN '{"assets":11000,"liabilities":12000,"approved":true}'::jsonb END;
  IF data IS NULL OR item-'ingestedAt' IS DISTINCT FROM data||jsonb_build_object('externalId','SKU-'||slot,'revision',j.sequence,
   'observedAt',to_char(j.observed AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
   OR (item->>'ingestedAt') IS NULL OR (item->>'ingestedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}[.][0-9]{3}Z$'
   OR (item->>'ingestedAt')::timestamptz NOT BETWEEN j.observed AND clock_timestamp() THEN RETURN false; END IF;
 END LOOP;
 IF NOT done THEN RETURN true; END IF;
 SELECT CASE domain_key
  WHEN 'STOCK' THEN jsonb_build_object('short',count(*) FILTER(WHERE (v->>'balance')::int<(v->>'minimum')::int))
  WHEN 'BUY' THEN jsonb_build_object('pending',sum((v->>'pending')::int),'overdue',sum((v->>'due')::int))
  WHEN 'SALES' THEN jsonb_build_object('orders',sum((v->>'orders')::int),'delayed',sum((v->>'delayed')::int),'grossMinor',sum((v->>'gross')::int),'loss',count(*) FILTER(WHERE (v->>'cost')::int>(v->>'gross')::int))
  WHEN 'TABLES' THEN jsonb_build_object('conflicts',count(*) FILTER(WHERE (v->>'booked')::int>(v->>'capacity')::int OR (v->>'waiting')::int>0))
  WHEN 'COVER' THEN jsonb_build_object('gaps',count(*) FILTER(WHERE (v->>'available')::int<(v->>'needed')::int))
  WHEN 'BOOK' THEN jsonb_build_object('assetsMinor',sum((v->>'assets')::int),'liabilitiesMinor',sum((v->>'liabilities')::int),'deficits',count(*) FILTER(WHERE (v->>'liabilities')::int>(v->>'assets')::int))
 END INTO facts FROM jsonb_array_elements(a) v;
 RETURN payload->'facts' IS NOT DISTINCT FROM facts||jsonb_build_object('sample',j.size,'total',j.size,'from',j.period,'to',j.period,
 'zone',j.zone,'currency',j.currency,'precision',CASE WHEN j.currency IN ('JPY','KRW') THEN 0 WHEN j.currency IN ('KWD','BHD','OMR') THEN 3 ELSE 2 END);
EXCEPTION WHEN data_exception THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION fixture_page("SyncBatch",text,int,jsonb,boolean) FROM PUBLIC;
CREATE FUNCTION feed_finish(fid text,lease text,pos int,payload jsonb) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE f "DataFeed";s "FeedSchedule";j "SyncBatch"; stamp timestamptz:=clock_timestamp(); step int; last_pos int; result text;
BEGIN
 SELECT * INTO f FROM "DataFeed" WHERE id=fid;
 IF NOT FOUND THEN RETURN 'IGNORED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('feed:'||f."restaurantId",0));
 SELECT * INTO STRICT f FROM "DataFeed" WHERE id=fid FOR SHARE;
 SELECT * INTO s FROM "FeedSchedule" WHERE "feedId"=fid AND ticket=lease AND expires>clock_timestamp() FOR UPDATE;
 IF NOT FOUND OR NOT schedule_live(s,f) THEN RETURN 'IGNORED'; END IF;
 SELECT * INTO j FROM "SyncBatch" WHERE id=s.job AND "feedId"=fid AND cursor=pos AND state IN ('READY','RETRY') FOR UPDATE;
 IF NOT FOUND OR j.epoch IS DISTINCT FROM integration_epoch(f) THEN RETURN 'IGNORED'; END IF;
 last_pos:=CASE WHEN j.base IS NULL THEN j.size ELSE (j.size+3)/4 END;
 step:=least(last_pos,pos+16);
 IF payload IS NULL OR stamp-j.observed>=interval '60 minutes' OR j.period<>(stamp AT TIME ZONE j.zone)::date::text THEN
   result:=CASE WHEN j.tries>=2 OR payload IS NOT NULL THEN 'DEAD' ELSE 'RETRY' END;
 ELSE
   result:=CASE WHEN step=last_pos THEN 'COMPLETE' ELSE 'READY' END;
   IF (payload->>'cursor')::int IS DISTINCT FROM step OR jsonb_array_length(payload->'records') IS DISTINCT FROM
    (CASE WHEN j.base IS NOT NULL THEN j.size ELSE step END) OR octet_length(payload::text)>131072 OR
    (result='COMPLETE' AND jsonb_typeof(payload->'facts') IS DISTINCT FROM 'object') OR NOT fixture_page(j,f.domain,step,payload,result='COMPLETE') THEN RETURN 'IGNORED'; END IF;
 END IF;
 UPDATE "SyncBatch" SET state=result,tries=tries+(result IN ('RETRY','DEAD'))::int,
 due=CASE WHEN result='RETRY' THEN stamp+make_interval(secs=>power(2,j.tries)) ELSE stamp END,
 cursor=CASE WHEN result IN ('READY','COMPLETE') THEN step ELSE pos END,
 records=CASE WHEN result IN ('READY','COMPLETE') THEN payload->'records' ELSE records END,
 facts=CASE WHEN result='COMPLETE' THEN payload->'facts' END WHERE id=j.id RETURNING * INTO j;
 IF result='COMPLETE' THEN UPDATE "DataFeed" SET current=j.id,"lastSuccess"=stamp WHERE id=fid; END IF;
 UPDATE "FeedSchedule" SET ticket=NULL,expires=NULL,attempts=0,status=result,enabled=result<>'DEAD',
 failures=failures+(result IN ('RETRY','DEAD'))::int,job=CASE WHEN result IN ('READY','RETRY') THEN j.id END,
 due=CASE WHEN result='COMPLETE' THEN stamp+make_interval(mins=>s.minutes) ELSE j.due END WHERE "feedId"=fid;
 INSERT INTO "IntegrationLog"(id,scope,actor,operation,ref) VALUES(gen_random_uuid()::text,f."restaurantId",'scheduler',result,j.id);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION schedule_live("FeedSchedule","DataFeed"),feed_claim(),feed_finish(text,text,int,jsonb),feed_fence() FROM PUBLIC;
-- Keep legacy expiry workers and explicit erase commands from bypassing preservation.
CREATE FUNCTION preserve_during_hold() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE cat text:=TG_ARGV[0]; r text:=OLD."restaurantId";
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('policy:'||cat,0));
 IF EXISTS(SELECT FROM "StewardRecord" h WHERE h.scope=r AND h.category=cat AND h.kind='HOLD'
 AND NOT EXISTS(SELECT FROM "StewardRecord" s WHERE s.scope=r AND s.category=cat AND s.kind='RELEASE' AND s.data->>'id'=h.id)) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM "StewardRecord" WHERE scope=r AND category=cat AND kind='POLICY') THEN
 IF cat<>'APPLICANT' OR current_database()<>'postgres' OR NOT EXISTS(SELECT FROM "StewardRecord" WHERE scope=r AND category=cat AND kind='ASSESS' AND data->>'status'='TEST_ONLY' AND id=current_setting('app.synthetic_batch',true)) THEN RETURN NULL; END IF;
 IF OLD.state<>'CLOSED' OR OLD."hiredBy" IS NOT NULL OR OLD."retainUntil">now() THEN RETURN NULL; END IF;
 END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION preserve_during_hold() FROM PUBLIC;
CREATE TRIGGER protect_applicant BEFORE DELETE ON "Applicant" FOR EACH ROW EXECUTE FUNCTION preserve_during_hold('APPLICANT');
CREATE TRIGGER protect_guest BEFORE DELETE ON "GuestWork" FOR EACH ROW EXECUTE FUNCTION preserve_during_hold('GUEST');
CREATE TRIGGER protect_notice BEFORE DELETE ON "OperationalNotice" FOR EACH ROW EXECUTE FUNCTION preserve_during_hold('NOTICE');
CREATE OR REPLACE FUNCTION agent_current(t "AgentTask") RETURNS boolean LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM "AgentInstance" a JOIN "AgentControl" c ON c.scope=a."restaurantId" JOIN "AgentControl" g ON g.scope='*'
 WHERE a.id=t.principal AND a."restaurantId"=t."restaurantId" AND a.revision=t.revision AND c.revision=t."tenantRev" AND g.revision=t."globalRev"
 AND a."passId" IS NOT DISTINCT FROM t."passId" AND (a."passId" IS NULL OR agent_allowed(a.id))
 AND CASE WHEN a.kind='RECRUITMENT' AND t.state IN ('DONE','REVIEWED')
 THEN agent_allowed(a.id) AND t.output->'facts'=people_projection(a)->'facts' ELSE true END
 AND CASE WHEN a.version<>6 OR t.state NOT IN ('REVIEWED','DONE') THEN true
  WHEN NOT agent_allowed(a.id) OR t.finished<=now()-interval '24 hours' THEN false
  WHEN t.source='HANDOFF' THEN ops_facts(a)=t.output->'facts'
  ELSE ops_report(a)=t.output-'queueMs' END)
$$;
COMMIT;
