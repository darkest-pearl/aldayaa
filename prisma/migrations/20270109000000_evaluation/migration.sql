BEGIN;
-- Only the matching department can opt in to a briefing.
CREATE OR REPLACE FUNCTION agent_brief(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE x "AgentInstance"; t "AgentTask"; refs jsonb:='[]'; omissions text[]:='{}'; guest jsonb:='[]'; people jsonb:='[]'; financial jsonb:='[]'; pending int:=0; n int; stock text[]:='{}'; supply boolean:=false; delays boolean:=false; staffing boolean:=false;
BEGIN
 FOR x IN SELECT * FROM "AgentInstance" WHERE "restaurantId"=a."restaurantId" AND kind<>'EXECUTIVE' AND (version=1
    OR (version=2 AND policy#>>'{finance,brief}'='true')
    OR (version=4 AND policy#>>'{guest,brief}'='true')
    OR (version=3 AND kind<>'RECRUITMENT' AND policy#>>'{people,brief}'='true')) ORDER BY kind LOOP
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
-- An empty in-scope order book has zero commitments. Unknown prices stay unknown.
CREATE OR REPLACE FUNCTION plan_commitments(r text,cc text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('committed',CASE WHEN count(*)=0 THEN '0' ELSE sum(round(l."unitMinor"*(l."orderedMicros"-l."receivedMicros")/1000000))::text END,
 'unpriced',count(*) FILTER(WHERE l."unitMinor" IS NULL OR l."orderedMicros" IS NULL),'openLines',count(*))
 FROM "PurchaseRequestLine" l JOIN "PurchaseRequest" p ON p."restaurantId"=r AND p.id=l."purchaseRequestId"
 WHERE l."restaurantId"=r AND p.status IN ('ORDERED','PARTIAL') AND p.currency=cc AND (l."orderedMicros" IS NULL OR l."orderedMicros">l."receivedMicros")
$$;
-- The same evidence cannot be attributed twice, even across services or protocols.
CREATE UNIQUE INDEX pilot_evidence ON "StewardRecord" ((data->>'evidence'),(kind='OBSERVE'))
 WHERE scope='PILOT98' AND category='OBSERVATION';
COMMIT;
