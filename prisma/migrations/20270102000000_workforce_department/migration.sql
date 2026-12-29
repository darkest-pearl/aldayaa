BEGIN;
-- Evaluation definitions only. No enrollments, grants or commercial changes.
INSERT INTO "AgentDefinition" (kind,version,department,requires,capabilities) VALUES
 ('SCHEDULER',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT,MENU,ONLINE_ORDERING,RESERVATIONS}','{SCHEDULING,SHIFT_DRAFT}'),
 ('ATTENDANCE_OFFICER',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT,ATTENDANCE}','{TIMEKEEPING,TIME_REVIEW}'),
 ('LEAVE_COORDINATOR',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT}','{HR,LEAVE_COVER}'),
 ('HR_ADMIN',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT}','{HR,HR_CHECK}'),
 ('TRAINING',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT}','{HR,TRAIN_ASSIGN}'),
 ('RECRUITMENT',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT}','{HR,INTAKE_CHECK}'),
 ('PAYROLL_PREP',3,'Workforce','{WEBSITE,EMPLOYEE_MANAGEMENT,ATTENDANCE,PAYROLL}','{PAY_PREPARE,PAY_CALC}');
ALTER TABLE "AgentAction" DROP CONSTRAINT agent_decisions,
 ADD CONSTRAINT agent_decisions CHECK(type IN ('VERIFY','DRAFT','FOLLOW','COVER','BRIEF','NOTICE',
 'JOURNAL','BOOK_CHECK','VARIANCE','PAYABLE','RECEIVABLE','DOCUMENT','MATCH','RECON_CHECK','TAX_CHECK','PAY_CHECK','AUDIT_CHECK','SHIFT_DRAFT','TIME_REVIEW','LEAVE_COVER','HR_CHECK','TRAIN_ASSIGN','INTAKE_CHECK','PAY_CALC')
 AND state IN ('OPEN','ACCEPTED','MODIFIED','REJECTED','NOTICE','OBSOLETE'));

CREATE TABLE "PeopleRecord" (
 id text PRIMARY KEY, "restaurantId" text NOT NULL REFERENCES "Restaurant"(id),
 "actorId" text NOT NULL, kind text NOT NULL CHECK(kind IN ('TARGET','AVAILABLE','CHECKLIST','COURSE','ENROL','PROGRESS','VERIFY','VACANCY')),
 key text NOT NULL, revision integer NOT NULL CHECK(revision>0),
 "employeeId" text, data jsonb NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT now(),
 FOREIGN KEY ("restaurantId","employeeId") REFERENCES "Employee"("restaurantId",id),
 FOREIGN KEY ("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 UNIQUE("restaurantId",id), UNIQUE("restaurantId",kind,key,revision)
);
CREATE INDEX "PeopleRecord_restaurantId_employeeId_kind_idx" ON "PeopleRecord"("restaurantId","employeeId",kind);
CREATE VIEW people_latest AS
 SELECT DISTINCT ON ("restaurantId",kind,key) * FROM "PeopleRecord" ORDER BY "restaurantId",kind,key,revision DESC;

-- Opaque, short lived intake. No copies in the append-only material history.
CREATE TABLE "Applicant" (
 id text PRIMARY KEY, "restaurantId" text NOT NULL REFERENCES "Restaurant"(id),
 "vacancyId" text NOT NULL, "actorId" text NOT NULL, "hiredBy" text, "hiredAt" timestamp(3),
 FOREIGN KEY ("restaurantId","vacancyId") REFERENCES "PeopleRecord"("restaurantId",id),
 FOREIGN KEY ("restaurantId","actorId") REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY ("restaurantId","hiredBy") REFERENCES "RestaurantUser"("restaurantId",id),
 state text NOT NULL CHECK(state IN ('INTAKE','MISSING','REVIEW','INTERVIEW','HIRED','HANDOFF','CLOSED')),
 "interviewAt" timestamp(3), "retainUntil" timestamp(3) NOT NULL, revision integer NOT NULL,
 "updatedAt" timestamp(3) NOT NULL, "createdAt" timestamp(3) NOT NULL DEFAULT now(),
 CHECK ((state IN ('HIRED','HANDOFF'))=("hiredBy" IS NOT NULL AND "hiredAt" IS NOT NULL)),
 CHECK ("retainUntil" <=  "createdAt"+interval '91 days')
);
CREATE INDEX "Applicant_restaurantId_retainUntil_idx" ON "Applicant"("restaurantId","retainUntil");
CREATE INDEX people_signals ON "WorkforceEvent"("restaurantId",kind,"createdAt" DESC);
CREATE INDEX people_schedules ON "WorkShift"("restaurantId",day,"templateId") WHERE state<>'REPLACED';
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


-- Resolve local wall times just as the manual writer does. Reject gaps and folds.
CREATE FUNCTION people_wall(w timestamp,z text) RETURNS timestamp LANGUAGE sql STABLE AS $$
 WITH offsets AS (SELECT DISTINCT (p AT TIME ZONE 'UTC' AT TIME ZONE z)-p AS off
  FROM (SELECT w+n*interval '1 day' p FROM generate_series(-1,1)n) s)
 SELECT CASE WHEN count(*)=1 THEN min(w-off) END FROM offsets WHERE ((w-off) AT TIME ZONE 'UTC' AT TIME ZONE z)=w
$$;

CREATE FUNCTION people_away(r text,e text,d date,last_day date,b timestamp,f timestamp) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM "WorkforceRequest" w WHERE w."restaurantId"=r AND w."employeeId"=e AND w.state='APPROVED'
 AND ((kind='ABSENCE' AND day BETWEEN d::text AND last_day::text)
 OR (kind='LEAVE' AND (payload->>'startAt')::timestamptz<f AT TIME ZONE 'UTC' AND (payload->>'endAt')::timestamptz>b AT TIME ZONE 'UTC')))
$$;

CREATE FUNCTION people_schedule(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql SET jit=off AS $$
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
    AND (e."endDate" IS NULL OR e."endDate">=(CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END)::text) AND e.status='ACTIVE'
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
      WHEN v.id IS NULL OR v.data->>'preference'='NO' OR v.data->>'zone' IS DISTINCT FROM z THEN 'UNAVAILABLE'
      WHEN e."startDate">slot.dy::text OR e."endDate"<(CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END)::text THEN 'EMPLOYMENT'
      WHEN people_away(r,e.id,slot.dy,CASE WHEN slot."end"='00:00' THEN slot.dy ELSE last_day END,starts,ends) THEN 'AWAY' END problem
     FROM "Employee" e LEFT JOIN people_latest v ON v."restaurantId"=r AND v.kind='AVAILABLE' AND v."employeeId"=e.id
      AND v.data->>'day'=slot.dy::text AND v.data->>'templateId'=slot.template
     WHERE e."restaurantId"=r AND e.status='ACTIVE' AND e.department=slot.d->>'department' AND e.position=slot.d->>'position'
    ), shifts AS (
     SELECT s."employeeId" emp,s.day,s."startAt" b,s."endAt" f,CASE WHEN t.rest THEN 0 ELSE extract(epoch FROM s."endAt"-s."startAt")/60-t.minutes END mins,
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
    SELECT p.*,coalesce(weekly,0)+duration load,coalesce(problem,CASE WHEN collision THEN 'REST'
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

-- Reports retain bounded evidence references. Reasons, contact fields, course content
-- and applicant identifiers never enter the queue.
CREATE FUNCTION people_projection(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
 r text:=a."restaurantId"; cfg jsonb:=a.policy->'people'; m text:=cfg->>'month'; lo text:=m||'-01';
 hi text:=((lo::date+interval '1 month')::date)::text; today date:=(now() AT TIME ZONE (a.policy->>'zone'))::date;
 items jsonb; facts jsonb:='{}'; summary jsonb; category text; issues int; token text; ready boolean; run "PayrollRun";
BEGIN
 CASE a.kind
 WHEN 'SCHEDULER' THEN
  category:='SHIFT_DRAFT';summary:=people_schedule(a);
 WHEN 'ATTENDANCE_OFFICER' THEN
  category:='TIME_REVIEW';
  WITH plan AS (
   SELECT s.* FROM "WorkShift" s JOIN "ShiftTemplate" t ON t."restaurantId"=r AND t.id=s."templateId" AND NOT t.rest
   WHERE s."restaurantId"=r AND s.state='PUBLISHED' AND s.day>=lo AND s.day<hi AND s."startAt"<now() AT TIME ZONE 'UTC'
  ), intervals AS (
   SELECT * FROM "WorkInterval" WHERE "restaurantId"=r AND day>=lo AND day<hi
  ), signals AS (
   SELECT i.id,i."employeeId",i.day,i.version,i.zone,i."startAt",i."endAt",s.id shift,
    array_remove(ARRAY[
     CASE WHEN i."endAt" IS NULL THEN 'OPEN_CLOCK' END,
     CASE WHEN i."pausedAt" IS NOT NULL THEN 'BREAK' END,
     CASE WHEN i."endAt"<=i."startAt"+make_interval(secs=>i.seconds) OR i."endAt">now() AT TIME ZONE 'UTC' OR i.seconds<0 THEN 'INVALID' END,
     CASE WHEN EXISTS(SELECT FROM "WorkInterval" j WHERE j."restaurantId"=r AND j.id<>i.id AND j."employeeId"=i."employeeId"
       AND j."startAt"<coalesce(i."endAt",'infinity') AND coalesce(j."endAt",'infinity')>i."startAt") THEN 'OVERLAP' END,
     CASE WHEN EXISTS(SELECT FROM "AttendanceEvent" j WHERE j."restaurantId"=r AND j."intervalId"=i.id GROUP BY j.kind,j.at HAVING count(*)>1) THEN 'DUPLICATE' END,
     CASE WHEN s.id IS NULL THEN 'UNPLANNED' END,
     CASE WHEN i."startAt">s."startAt" THEN 'LATE' END,CASE WHEN i."endAt"<s."endAt" THEN 'EARLY' END,
     CASE WHEN i."endAt">s."endAt" OR i."startAt"<s."startAt" THEN 'EXTRA' END,
     CASE WHEN EXISTS(SELECT FROM "WorkforceRequest" q WHERE q."restaurantId"=r AND q.kind='CORRECTION' AND q."intervalId"=i.id AND q.state='PENDING') THEN 'PENDING' END
    ],NULL) flags
   FROM intervals i LEFT JOIN LATERAL (SELECT * FROM plan s WHERE s."employeeId"=i."employeeId" AND s."startAt"<coalesce(i."endAt",'infinity') AND s."endAt">i."startAt" ORDER BY s."startAt",s.id LIMIT 1)s ON true
  ), exceptions AS (
   SELECT id,day,to_jsonb(i)||CASE WHEN NOT 'PENDING'=ANY(flags) THEN jsonb_build_object('action',category) ELSE '{}' END detail
   FROM signals i WHERE cardinality(flags)>0
   UNION ALL SELECT s.id,s.day,jsonb_build_object('id',s.id,'day',s.day,'employeeId',s."employeeId",'flags',ARRAY['NO_IN'])
   FROM plan s
   -- Absence records use the shift's local start day. Approved leave has
   -- explicit instants and can cover an overnight shift across two records.
   WHERE NOT EXISTS(SELECT FROM "WorkforceRequest" w WHERE w."restaurantId"=r AND w."employeeId"=s."employeeId"
     AND w.state='APPROVED' AND w.kind='ABSENCE' AND w.day=s.day)
    AND NOT coalesce((SELECT range_agg(tstzrange((w.payload->>'startAt')::timestamptz,(w.payload->>'endAt')::timestamptz,'[)'))
      @> tstzrange(s."startAt" AT TIME ZONE 'UTC',least(s."endAt" AT TIME ZONE 'UTC',now()),'[)')
      FROM "WorkforceRequest" w WHERE w."restaurantId"=r AND w."employeeId"=s."employeeId"
       AND w.state='APPROVED' AND w.kind='LEAVE' AND w.payload ?& ARRAY['startAt','endAt']
       AND w.day BETWEEN (s.day::date-1)::text AND (s.day::date+2)::text),false)
    AND NOT EXISTS(SELECT FROM "WorkInterval" i WHERE i."restaurantId"=r AND i."employeeId"=s."employeeId"
      AND i."startAt"<s."endAt" AND coalesce(i."endAt",now() AT TIME ZONE 'UTC')>s."startAt")
  )
  SELECT count(*),jsonb_agg(detail ORDER BY day,id) FILTER(WHERE n<=100) INTO issues,items FROM
   (SELECT *,row_number() OVER(ORDER BY day,id)n FROM exceptions) q;
  facts:=jsonb_build_object('exceptions',issues,'pending',(SELECT count(*) FROM "WorkforceRequest" WHERE "restaurantId"=r AND kind='CORRECTION' AND state='PENDING' AND day>=lo AND day<hi),
   'missingSheets',(SELECT count(DISTINCT i."employeeId") FROM "WorkInterval" i WHERE i."restaurantId"=r AND i.day>=lo AND i.day<hi
    AND NOT EXISTS(SELECT FROM "Timesheet" s WHERE s."restaurantId"=r AND s."employeeId"=i."employeeId" AND s.month=m)));
  issues:=issues+(facts->>'missingSheets')::int;
 WHEN 'LEAVE_COORDINATOR' THEN
  category:='LEAVE_COVER';
  WITH requests AS (
   SELECT q.*,e.department FROM "WorkforceRequest" q JOIN "Employee" e ON e."restaurantId"=r AND e.id=q."employeeId"
   WHERE q."restaurantId"=r AND q.kind IN ('LEAVE','CANCEL') AND q.day>=lo AND q.day<hi
  ), checks AS (
   SELECT q.id,q.day,q.kind,q."employeeId",q.department,q."originalId",
    CASE WHEN q.kind='CANCEL' THEN EXISTS(SELECT FROM requests j WHERE j.id=q."originalId" AND j.state='APPROVED')
     ELSE coalesce(q."leavePolicyId"=(SELECT p.id FROM "LeavePolicy" p WHERE p."restaurantId"=r AND p.category=q.payload->>'category' AND p.effective<=q.day ORDER BY p.effective DESC LIMIT 1)
      AND q.payload->>'zone'=a.policy->>'zone' AND q.payload ?& ARRAY['startAt','endAt','minutes'],false) END valid,
    (SELECT min(balance) FROM (SELECT day,sum(sum((payload->>'minutes')::int*CASE WHEN kind='BALANCE' THEN 1 ELSE -1 END)) OVER(ORDER BY day) balance
      FROM "WorkforceRequest" WHERE "restaurantId"=r AND "employeeId"=q."employeeId" AND kind IN ('BALANCE','LEAVE') AND (state='APPROVED' OR id=q.id)
       AND payload->>'category'=q.payload->>'category' GROUP BY day) b WHERE day>=q.day)>=0 sufficient,
    (SELECT count(*) FROM requests j WHERE j.id<>q.id AND j.department=q.department AND j.kind='LEAVE' AND j.state IN ('PENDING','APPROVED')
     AND (j.payload->>'startAt')::timestamptz<(q.payload->>'endAt')::timestamptz AND (j.payload->>'endAt')::timestamptz>(q.payload->>'startAt')::timestamptz) concurrent,
    (SELECT count(*) FROM "WorkShift" s WHERE s."restaurantId"=r AND s."employeeId"=q."employeeId" AND s.state<>'REPLACED'
     AND s."startAt" AT TIME ZONE 'UTC'<(q.payload->>'endAt')::timestamptz AND s."endAt" AT TIME ZONE 'UTC'>(q.payload->>'startAt')::timestamptz) conflicts,
    row_number() OVER(ORDER BY q.day,q.id)n FROM requests q WHERE q.state='PENDING'
  )
  SELECT count(*),jsonb_agg(to_jsonb(c)-'n'||jsonb_build_object('action',category) ORDER BY n) FILTER(WHERE n<=100),
   jsonb_build_object('pending',count(*),'approved',(SELECT count(*) FROM requests WHERE state='APPROVED' AND kind='LEAVE'),
    'cancelled',(SELECT count(*) FROM requests WHERE state='CANCELLED')) INTO issues,items,facts FROM checks c;
 WHEN 'HR_ADMIN' THEN
  category:='HR_CHECK';
  WITH reviews AS (
   SELECT e.id,e.department,e."startDate",e."endDate",
    array_remove(ARRAY[
     CASE WHEN e."startDate" BETWEEN today::text AND (today+30)::text THEN 'ONBOARD' END,
     CASE WHEN e."endDate" <=(today+30)::text THEN 'OFFBOARD' END,
     CASE WHEN (e.status='ACTIVE' AND u.id IS NULL) OR (e.status<>'ACTIVE' AND u.id IS NOT NULL) THEN 'ACCESS' END,
     CASE WHEN NOT EXISTS(SELECT FROM people_latest v WHERE v."restaurantId"=r AND v.kind='CHECKLIST' AND v."employeeId"=e.id AND v.key=e.id||':ONBOARD' AND v.data->>'done'='true') THEN 'INCOMPLETE' END
    ],NULL) flags,
    (SELECT jsonb_agg(jsonb_build_object('id',v.id,'item',v.data->>'item','due',v.data->>'due') ORDER BY v.key) FROM people_latest v
      WHERE v."restaurantId"=r AND v.kind='CHECKLIST' AND v."employeeId"=e.id AND (v.data->>'done'='false' OR (v.data->>'item' IN ('DOCUMENT','AGREEMENT') AND v.data->>'due'<=(today+30)::text))) deadlines
   FROM "Employee" e LEFT JOIN "RestaurantUser" u ON u.id=e."accountId" AND u."restaurantId"=r AND u."isActive" AND 'SELF'=ANY(u.permissions)
    WHERE e."restaurantId"=r AND e.status<>'ARCHIVED'
  ), queue AS (SELECT *,row_number() OVER(ORDER BY id)n FROM reviews WHERE cardinality(flags)>0 OR deadlines IS NOT NULL)
  SELECT count(*),jsonb_agg(to_jsonb(q)-'n'||jsonb_build_object('action',category) ORDER BY n) FILTER(WHERE n<=100),
   jsonb_build_object('departments',(SELECT count(DISTINCT department) FROM queue),'pending',(SELECT count(*) FROM "WorkforceRequest" WHERE "restaurantId"=r AND kind IN ('LEAVE','BALANCE','CANCEL') AND state='PENDING'))
   INTO issues,items,facts FROM queue q;
 WHEN 'TRAINING' THEN
  category:='TRAIN_ASSIGN';
  WITH needs AS (
   SELECT e.id "employeeId",v.id course,h.id assignment,p.revision progress,h.data->>'due' due,
    CASE WHEN h.id IS NULL THEN 'NEW' WHEN p.data->>'percent' IS DISTINCT FROM '100' THEN 'STUDY'
      WHEN v.data->>'verify'='true' AND k.id IS NULL THEN 'VERIFY'
      WHEN (v.data->>'repeat')::int>0 AND (coalesce(k."createdAt",p."createdAt") AT TIME ZONE 'UTC' AT TIME ZONE (a.policy->>'zone'))::date+(v.data->>'repeat')::int<=today THEN 'RENEW'
      ELSE 'COMPLETE' END reason
   FROM "Employee" e JOIN people_latest v ON v."restaurantId"=r AND v.kind='COURSE' AND v.data->>'active'='true' AND v.data->>'position'=e.position
   LEFT JOIN people_latest h ON h."restaurantId"=r AND h.kind='ENROL' AND h.key=e.id||':'||v.id
   LEFT JOIN people_latest p ON p."restaurantId"=r AND p.kind='PROGRESS' AND p.key=h.id
   LEFT JOIN people_latest k ON k."restaurantId"=r AND k.kind='VERIFY' AND k.key=h.id
   WHERE e."restaurantId"=r AND e.status='ACTIVE' AND e."startDate"<=today::text AND (e."endDate" IS NULL OR e."endDate">=today::text)
  ), ranked AS (SELECT *,row_number() OVER(ORDER BY reason='COMPLETE',due,"employeeId",course)n FROM needs)
  SELECT count(*) FILTER(WHERE reason<>'COMPLETE'),jsonb_agg(to_jsonb(q)-'n'||CASE WHEN reason IN ('NEW','RENEW') THEN
    jsonb_build_object('id',course||':'||"employeeId",'action',category,'proposal',(today+7)::text) ELSE '{}' END ORDER BY n)
    FILTER(WHERE reason<>'COMPLETE' AND n<=100),jsonb_build_object('complete',count(*) FILTER(WHERE reason='COMPLETE'),'overdue',count(*) FILTER(WHERE reason='STUDY' AND due<today::text))
   INTO issues,items,facts FROM ranked q;
 WHEN 'RECRUITMENT' THEN
  category:='INTAKE_CHECK';
  SELECT jsonb_build_object('pending',count(*),'missing',count(*) FILTER(WHERE state='MISSING'),'handoffs',count(*) FILTER(WHERE state='HIRED'),
   'interviews',count(*) FILTER(WHERE state='INTERVIEW'),'followUp',count(*) FILTER(WHERE "interviewAt"<now() AT TIME ZONE 'UTC' AND state='INTERVIEW'))
   INTO facts FROM "Applicant" WHERE "restaurantId"=r AND "retainUntil">now() AT TIME ZONE 'UTC' AND state NOT IN ('HANDOFF','CLOSED');
  issues:=(facts->>'pending')::int;
  IF issues>0 THEN items:=jsonb_build_array(facts||jsonb_build_object('id','intake','action',category,'proposal',(today+1)::text||' 10:00')); END IF;

 WHEN 'PAYROLL_PREP' THEN
  category:='PAY_CALC';
  SELECT * INTO run FROM "PayrollRun" WHERE "restaurantId"=r AND month=m;
  -- Fingerprint source identities and revisions. The authoritative payroll engine
  -- still validates every sheet snapshot and computes all amounts on conversion.
  WITH roster AS (
   SELECT e.id,e."endDate",c.id terms,c.basis,c.currency,c.effective,t.id sheet,t.snapshot,t.overtime,t.payable
   FROM "Employee" e LEFT JOIN LATERAL (SELECT * FROM "Compensation" WHERE "restaurantId"=r AND "employeeId"=e.id AND effective<hi ORDER BY effective DESC LIMIT 1)c ON true
   LEFT JOIN LATERAL (SELECT * FROM "Timesheet" WHERE "restaurantId"=r AND "employeeId"=e.id AND month=m ORDER BY revision DESC LIMIT 1)t ON true
   WHERE e."restaurantId"=r AND e."startDate"<hi AND (e."endDate" IS NULL OR e."endDate">=lo)
  ), entries AS (
   SELECT q.id,q."employeeId",q.state,q.kind,q.payload->>'paid' paid,(q.payload ? 'currency' AND q.payload->>'currency' IS DISTINCT FROM e.currency) mismatch,
     (q."reviewerId" IS NULL OR q."reviewerId"=q."actorId") unverified
   FROM "WorkforceRequest" q JOIN roster e ON e.id=q."employeeId"
   WHERE q."restaurantId"=r AND q.day>=lo AND q.day<hi AND q.kind NOT IN ('OFF_CREDIT','OFF_DEBIT','OFF_COMPENSATION') AND q.state IN ('PENDING','APPROVED')
  ), records AS (
   SELECT id,"employeeId",version,"endAt" FROM "WorkInterval" WHERE "restaurantId"=r AND day>=lo AND day<hi
  ), planned AS (
   SELECT s.id,s."employeeId" FROM "WorkShift" s JOIN "ShiftTemplate" t ON t."restaurantId"=r AND t.id=s."templateId" AND NOT t.rest
   WHERE s."restaurantId"=r AND s.day>=lo AND s.day<hi AND s.state='PUBLISHED'
  ), policy AS (
   SELECT id FROM "PayrollPolicy" WHERE "restaurantId"=r AND effective<=lo ORDER BY effective DESC LIMIT 1
  ), inputs AS (
    SELECT concat_ws(':','e',id,"endDate",terms,sheet) ref FROM roster
    UNION ALL SELECT 'q:'||id||':'||state FROM entries
    UNION ALL SELECT 't:'||id||':'||version FROM records
    UNION ALL SELECT 's:'||id FROM "WorkShift" WHERE "restaurantId"=r AND day>=lo AND day<hi AND state='PUBLISHED'
    UNION ALL SELECT 'p:'||id FROM policy
  )
  SELECT jsonb_build_object('employees',count(*),'missingTerms',count(*) FILTER(WHERE terms IS NULL OR effective>greatest(lo,(SELECT "startDate" FROM "Employee" WHERE id=e.id AND "restaurantId"=r))),
    'missingSheets',count(*) FILTER(WHERE sheet IS NULL AND (basis='HOURLY' OR EXISTS(SELECT FROM records i WHERE i."employeeId"=e.id))),
    -- An independently reviewed allocation may differ from recorded time.
    -- Treat that difference as informational. Block only invalid or stale evidence.
    'allocations',count(*) FILTER(WHERE sheet IS NOT NULL AND
      (payable+overtime<>(snapshot#>>'{totals,recorded}')::int OR overtime<>(snapshot#>>'{totals,potential}')::int)),
    'discrepancies',count(*) FILTER(WHERE sheet IS NOT NULL AND (
       payable<0 OR overtime<0 OR payable+overtime>(snapshot#>>'{totals,recorded}')::int
       OR jsonb_array_length(snapshot->'records') IS DISTINCT FROM (SELECT count(*) FROM records i WHERE i."employeeId"=e.id)
       OR EXISTS(SELECT FROM records i WHERE i."employeeId"=e.id AND NOT (snapshot->'records' @> jsonb_build_array(jsonb_build_object('id',i.id,'version',i.version))))
       OR ARRAY(SELECT x->>'id' FROM jsonb_array_elements(snapshot->'planned') x ORDER BY 1)
          <>ARRAY(SELECT s.id FROM planned s WHERE s."employeeId"=e.id ORDER BY 1)
       OR ARRAY(SELECT x FROM jsonb_array_elements_text(snapshot->'requests') x ORDER BY 1)
          <>ARRAY(SELECT w.id FROM entries w WHERE w."employeeId"=e.id AND w.kind IN ('ABSENCE','LEAVE') AND w.state='APPROVED' ORDER BY 1))),
    'openClocks',(SELECT count(*) FROM records WHERE "endAt" IS NULL),
    'policy',EXISTS(SELECT FROM policy),'pending',(SELECT count(*) FROM entries WHERE state='PENDING' OR unverified),
    'currencyErrors',(SELECT count(*) FROM entries WHERE mismatch),'adjustments',(SELECT count(*) FROM entries WHERE state='APPROVED' AND kind IN ('CREDIT','DEBIT','BONUS','DEDUCTION')),
    'paid',(SELECT count(*) FROM entries WHERE kind='LEAVE' AND state='APPROVED' AND paid='true'),
    'unpaid',(SELECT count(*) FROM entries WHERE kind='LEAVE' AND state='APPROVED' AND paid='false'),
    'state',coalesce(run.state,'NEW'),'closedMonth',hi<=today::text),
   (SELECT encode(sha256(convert_to(coalesce(string_agg(ref,',' ORDER BY ref),''),'UTF8')),'hex') FROM inputs)
   INTO facts,token FROM roster e;
  issues:=(SELECT sum(value::int) FROM jsonb_each_text(facts) WHERE key IN ('pending','missingTerms','missingSheets','discrepancies','openClocks','currencyErrors'))
    +(facts->>'employees'='0')::int+(facts->>'policy'='false')::int+(hi>today::text)::int;
  ready:=issues=0 AND coalesce(run.state,'NEW') IN ('NEW','DRAFT','CALCULATED');
  facts:=facts||jsonb_build_object('ready',ready);
  IF ready THEN items:=jsonb_build_array(jsonb_build_object('id',m,'revision',coalesce(run.revision,0),'evidence',token,'action',category)); END IF;
 ELSE RAISE EXCEPTION 'unsupported service';
 END CASE;
 RETURN jsonb_build_object('definition',3,'category',category,'month',m,'week',cfg->>'week','day',today,
  'facts',facts,'issues',issues,'rows',coalesce(items,'[]'))||coalesce(summary,'{}');
END $$;

CREATE FUNCTION agent_people_refresh(p text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF agent_allowed(p) THEN RETURN (SELECT people_projection(i) FROM "AgentInstance" i WHERE i.id=p AND i.version=3); END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION people_wall(timestamp,text),people_away(text,text,date,date,timestamp,timestamp),
 people_schedule("AgentInstance"),people_projection("AgentInstance"),agent_people_refresh(text) FROM PUBLIC;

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
   ELSE CASE a.kind
    WHEN 'INVENTORY' THEN SELECT id INTO signal FROM "InventoryMovement" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'PROCUREMENT' THEN SELECT id||':'||extract(epoch from "updatedAt") INTO signal FROM "PurchaseRequest" WHERE "restaurantId"=r ORDER BY "updatedAt" DESC,id DESC LIMIT 1;
    WHEN 'OPERATIONS' THEN SELECT id INTO signal FROM "ServiceEvent" WHERE "restaurantId"=r AND "orderId" IS NOT NULL ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'WORKFORCE' THEN SELECT id INTO signal FROM "WorkShift" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'EXECUTIVE' THEN SELECT id INTO signal FROM "AgentTask" WHERE "restaurantId"=r AND principal<>a.id AND state='DONE' AND EXISTS(SELECT FROM "AgentInstance" i WHERE i.id=principal AND (i.version=1 OR i.policy#>>'{finance,brief}'='true' OR (i.kind<>'RECRUITMENT' AND i.policy#>>'{people,brief}'='true'))) ORDER BY finished DESC,id DESC LIMIT 1;
   END CASE; END IF;
   IF signal IS NOT NULL THEN PERFORM agent_enqueue(a.id,'EVENT',signal); END IF;
 END IF;
 RETURN true;
END $$;


CREATE OR REPLACE FUNCTION agent_brief(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE x "AgentInstance"; t "AgentTask"; refs jsonb:='[]'; omissions text[]:='{}'; people jsonb:='[]'; financial jsonb:='[]'; pending int:=0; n int; stock text[]:='{}'; supply boolean:=false; delays boolean:=false; staffing boolean:=false;
BEGIN
 FOR x IN SELECT * FROM "AgentInstance" WHERE "restaurantId"=a."restaurantId" AND kind<>'EXECUTIVE' AND (version=1 OR policy#>>'{finance,brief}'='true' OR (kind<>'RECRUITMENT' AND policy#>>'{people,brief}'='true')) ORDER BY kind LOOP
  SELECT * INTO t FROM "AgentTask" q WHERE principal=x.id AND state='DONE' AND finished>now()-interval '24 hours' AND agent_current(q)
  ORDER BY finished DESC,id DESC LIMIT 1;
  IF NOT FOUND OR NOT agent_allowed(x.id) THEN omissions:=array_append(omissions,x.kind); CONTINUE; END IF;
  SELECT count(*) INTO n FROM "AgentAction" z JOIN "AgentTask" j ON j.id=z."taskId" AND j."restaurantId"=z."restaurantId"
   WHERE j.principal=x.id AND z.state='OPEN' AND agent_current(j) AND j.finished>now()-interval '24 hours';
  pending:=pending+n;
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
 RETURN jsonb_build_object('rows',refs,'finance',financial,'people',people,'missing',4-jsonb_array_length(refs),'unavailable',omissions,'decisions',pending,
 'supplyConflict',supply,'coverageConflict',delays AND staffing, 'issues',pending+(supply)::int+(delays AND staffing)::int);
END $$;

CREATE OR REPLACE FUNCTION agent_run(job text,ticket text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t "AgentTask"; a "AgentInstance"; report jsonb; item jsonb; level_no int; started timestamptz:=clock_timestamp(); category text; final_state text; suppressed int:=0;
BEGIN
 SELECT * INTO t FROM "AgentTask" WHERE id=job AND state='RUNNING' AND lease=ticket AND expires>started FOR UPDATE;
 IF NOT FOUND THEN RETURN 'IGNORED'; END IF;
 BEGIN
  IF NOT agent_allowed(t.principal) OR NOT agent_current(t) OR t."createdAt"<started-interval '24 hours' THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
  SELECT * INTO a FROM "AgentInstance" WHERE id=t.principal;
  level_no:=(a.policy->>'level')::int;
  IF a.version IN (2,3) THEN
   report:=CASE WHEN a.version=3 THEN people_projection(a) ELSE finance_projection(a) END;category:=report->>'category';
   IF level_no=1 THEN
    IF a.kind IN ('SCHEDULER','PAYROLL_PREP') THEN report:=jsonb_set(report,'{rows}','[]'); END IF;
    report:=jsonb_set(report-'category','{rows}',coalesce((SELECT jsonb_agg(v-'action'-'proposal'-'suggested'-'lines'-'candidate' ORDER BY n)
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
   IF a.version IN (2,3) THEN
    FOR item IN SELECT value FROM jsonb_array_elements(report->'rows') WHERE value ? 'action' LIMIT (CASE WHEN a.version=3 THEN 100 ELSE 10 END) LOOP
     IF EXISTS(SELECT FROM "AgentAction" z JOIN "AgentTask" q ON z."taskId"=q.id AND q."restaurantId"=z."restaurantId"
      WHERE z."restaurantId"=a."restaurantId" AND z.type=item->>'action' AND z.state='OPEN' AND z.detail=item
      AND q.principal=a.id AND q.finished>now()-interval '24 hours' AND agent_current(q)
      AND (a.version=3 OR z.type IN ('MATCH','JOURNAL') OR q.output->'facts'=report->'facts') AND q.output->>'periodState' IS NOT DISTINCT FROM report->>'periodState' AND q.output->>'day'=report->>'day') THEN
      suppressed:=suppressed+1;
     ELSE
      INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,item->>'action',item,'OPEN');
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
   INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,'NOTICE',CASE WHEN a.version IN (2,3) OR a.kind='EXECUTIVE' THEN '{}'::jsonb ELSE jsonb_build_object('issues',report->'issues') END,'NOTICE');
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