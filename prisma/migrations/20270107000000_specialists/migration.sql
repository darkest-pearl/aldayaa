BEGIN;
-- Native, opt-in definitions. No enrollments or commercial price changes.
INSERT INTO "AgentDefinition"(kind,version,department,requires,capabilities) VALUES
 ('PRODUCTION',6,'Operations','{WEBSITE,MENU,ONLINE_ORDERING,KITCHEN_QUEUE,RESERVATIONS,INVENTORY,SUPPLIER_REQUESTS,RECIPE_CONSUMPTION}','{DAYPART,RECIPE,PREP_SHEET}'),
 ('WASTE',6,'Operations','{WEBSITE,MENU,ONLINE_ORDERING,INVENTORY,SUPPLIER_REQUESTS,RECIPE_CONSUMPTION,TAX_REPORTS}','{CONSUMPTION,YIELD,WASTE_VALUE}'),
 ('MAINTENANCE',6,'Operations','{WEBSITE}','{EQUIPMENT,SERVICE_REQUEST}'),
 ('SAFETY',6,'Operations','{WEBSITE}','{CHECKLIST,ESCALATE}'),
 ('COMPLIANCE',6,'Operations','{WEBSITE}','{REGISTER,RENEWAL}'),
 ('ENERGY',6,'Operations','{WEBSITE}','{METER,SCENARIO}'),
 ('LOSS',6,'Operations','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,RECIPE_CONSUMPTION,TAX_REPORTS}','{RECONCILE,INVESTIGATE}');
CREATE TABLE "OpsEntry"(
 id text PRIMARY KEY,"restaurantId" text NOT NULL,author text NOT NULL,kind text NOT NULL,category text NOT NULL,
 code text NOT NULL,revision int NOT NULL CHECK(revision>0),data jsonb NOT NULL,state text NOT NULL CHECK(state IN ('PENDING','APPROVED','REJECTED')),
 reviewer text,reviewed timestamptz(3),"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 FOREIGN KEY("restaurantId",author) REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY("restaurantId",reviewer) REFERENCES "RestaurantUser"("restaurantId",id),
 UNIQUE("restaurantId",category,code,revision),
 CHECK(category NOT IN ('CORRECT','SERVICE') OR state<>'APPROVED' OR (reviewer IS NOT NULL AND reviewer<>author))
);
CREATE INDEX ops_events ON "OpsEntry"("restaurantId",kind,"createdAt");
CREATE TABLE "OpsAssignment"(
 id text PRIMARY KEY,"restaurantId" text NOT NULL,kind text NOT NULL,"userId" text NOT NULL,enabled boolean NOT NULL,revision int NOT NULL,
 FOREIGN KEY("restaurantId","userId") REFERENCES "RestaurantUser"("restaurantId",id),
 UNIQUE("restaurantId",kind,"userId")
);
CREATE TABLE "OpsReview"(
 id text PRIMARY KEY,"restaurantId" text NOT NULL,"taskId" text NOT NULL,actor text NOT NULL,responsible text NOT NULL,
 outcome text NOT NULL,evidence text NOT NULL,finding int,version int NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 CHECK((outcome IN ('CONFIRMED','DISMISSED') AND finding IS NOT NULL AND finding BETWEEN 0 AND 59)
   OR (outcome IN ('ACCEPTED','REJECTED','FOLLOWED') AND finding IS NULL)),
 UNIQUE("restaurantId","taskId",finding),
 UNIQUE("restaurantId","taskId",version),
 FOREIGN KEY("restaurantId","taskId") REFERENCES "AgentTask"("restaurantId",id),
 FOREIGN KEY("restaurantId",actor) REFERENCES "RestaurantUser"("restaurantId",id),
 FOREIGN KEY("restaurantId",responsible) REFERENCES "RestaurantUser"("restaurantId",id)
);
CREATE TRIGGER ops_review_frozen BEFORE UPDATE OR DELETE ON "OpsReview" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();
CREATE TRIGGER ops_record_frozen BEFORE UPDATE OR DELETE ON "OpsEntry" FOR EACH ROW WHEN(OLD.state<>'PENDING') EXECUTE FUNCTION preserve_ticket();
CREATE VIEW ops_live AS SELECT DISTINCT ON ("restaurantId",category,code) * FROM "OpsEntry"
 WHERE state='APPROVED' ORDER BY "restaurantId",category,code,revision DESC;
REVOKE ALL ON ops_live FROM PUBLIC;

-- One reviewed menu standard per menu item and service window. Historical
-- portions and reservation estimates are independent lower bounds, never added.
CREATE FUNCTION ops_prep(r text, d date, z text) RETURNS jsonb LANGUAGE sql SET jit=off AS $$
 WITH standards AS (
 SELECT o.id,o.code,o.data b,o.data->>'menu' menu,(o.data->>'start')::int h,(o.data->>'end')::int e,
 (o.data->>'batchYield')::int batch,(o.data->>'yieldPercent')::numeric yield_pct,(o.data->>'historyDays')::int days
 FROM ops_live o WHERE o."restaurantId"=r AND category='PREP'
 ), session AS (
 SELECT s.*,sold.*,booking.*, (d+1+s.h*interval '1 hour') AT TIME ZONE z AS starts,
 NOT EXISTS(SELECT FROM ops_live f WHERE f."restaurantId"=r AND f.category='FAULT' AND f.data->>'equipment'=s.b->>'equipment'
  AND NOT EXISTS(SELECT FROM ops_live v WHERE v."restaurantId"=r AND v.category='SERVICE' AND v.data->>'fault'=f.id))
 AND EXISTS(SELECT FROM ops_live eq WHERE eq."restaurantId"=r AND eq.category='EQUIPMENT' AND eq.id=s.b->>'equipment'
 AND greatest((eq.data->>'last')::date,(SELECT max((v.data->>'completed')::date) FROM ops_live v JOIN ops_live f ON f.id=v.data->>'fault'
 WHERE v."restaurantId"=r AND f."restaurantId"=r AND v.category='SERVICE' AND f.category='FAULT' AND f.data->>'equipment'=eq.id))+(eq.data->>'interval')::int>=d+1) equipment
 FROM standards s
 CROSS JOIN LATERAL (SELECT count(DISTINCT (o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE z)::date) sample,
   sum(i.quantity) portions FROM "Order" o JOIN "OrderItem" i ON i."restaurantId"=r AND i."orderId"=o.id
   WHERE o."restaurantId"=r AND i."menuItemId"=s.menu AND o.status IN ('COMPLETED','DELIVERED','SERVED','COLLECTED')
   AND o."createdAt">=((d-s.days)::timestamp AT TIME ZONE z AT TIME ZONE 'UTC')
   AND o."createdAt"<(d::timestamp AT TIME ZONE z AT TIME ZONE 'UTC')
   AND extract(hour FROM o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE z)>=s.h AND extract(hour FROM o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE z)<s.e) sold
 CROSS JOIN LATERAL (SELECT coalesce(sum(guests),0) guests FROM "Reservation" WHERE "restaurantId"=r AND status='CONFIRMED'
   AND "bookingZone"=z AND date>=((d+1+s.h*interval '1 hour') AT TIME ZONE z AT TIME ZONE 'UTC')
   AND date<((d+1+s.e*interval '1 hour') AT TIME ZONE z AT TIME ZONE 'UTC')) booking
 ), demand AS (
 SELECT *,CASE WHEN sample>=(b->>'minimumDays')::int THEN ceil(portions::numeric/sample) END baseline,
 ceil(guests*(b->>'sharePercent')::numeric/100) booked FROM session
 ), plans AS (
 SELECT *,EXISTS(SELECT FROM "MenuItem" m WHERE m."restaurantId"=r AND m.id=demand.menu AND m."isAvailable"
   AND (m."unavailableUntil" IS NULL OR m."unavailableUntil"<=(starts AT TIME ZONE 'UTC'))) listed,
   ceil(greatest(baseline,booked)/batch)*batch proposed, starts-(b->>'leadMinutes')::int*interval '1 minute' prep_at FROM demand
 ), needs AS (
 SELECT p.id,p.prep_at,i.id item,i.unit,i."currentStock"::numeric available,
   ceil(g.quantity::numeric*p.proposed*100000000/p.yield_pct)/1000000 need,
   i."isActive" AND i.unit=g.unit AND g.quantity>0 AND g.quantity::text NOT IN ('NaN','Infinity') AND i."currentStock">=0 AND i."currentStock"::text NOT IN ('NaN','Infinity')
    AND (last_move."afterMicros" IS NULL OR last_move."afterMicros"=i."currentStock"::numeric*1000000) consistent
 FROM plans p JOIN "MenuItemIngredient" g ON g."restaurantId"=r AND g."menuItemId"=p.menu
 JOIN "InventoryItem" i ON i."restaurantId"=r AND i.id=g."inventoryItemId"
 LEFT JOIN LATERAL (SELECT "afterMicros" FROM "InventoryMovement" m WHERE m."restaurantId"=r AND m."itemId"=i.id ORDER BY "createdAt" DESC,id DESC LIMIT 1) last_move ON true
 ), totals AS (
 SELECT item,unit,sum(need) need,bool_and(consistent) consistent,max(available) available,min(prep_at) due FROM needs GROUP BY item,unit
 ), shortages AS (
 SELECT t.*,s.incoming,greatest(0,t.need-t.available-coalesce(s.incoming,0)) gap FROM totals t
 CROSS JOIN LATERAL (SELECT sum(l."orderedMicros"-l."receivedMicros")/1000000 incoming
 FROM "PurchaseRequestLine" l JOIN "PurchaseRequest" p ON p.id=l."purchaseRequestId" AND p."restaurantId"=r
 WHERE l."restaurantId"=r AND l."inventoryItemId"=t.item AND l.unit=t.unit AND p.status IN ('ORDERED','PARTIAL')
 AND p."expectedDate"<=(t.due AT TIME ZONE 'UTC') AND p."expectedDate">=(d::timestamp AT TIME ZONE z AT TIME ZONE 'UTC') AND l."orderedMicros">l."receivedMicros") s
 ), rows AS (
 SELECT p.*,x.*,sum(proposed) OVER(PARTITION BY h,e,b->>'equipment') load
 FROM plans p CROSS JOIN LATERAL (
 SELECT bool_and(s.consistent) ready,bool_or(s.gap>0) short,jsonb_agg(jsonb_build_object('item',s.item,'unit',s.unit,'required',n.need,
 'combined',s.need,'stock',s.available,'incoming',coalesce(s.incoming,0),'shortage',s.gap) ORDER BY s.item) ingredients
 FROM needs n JOIN shortages s USING(item) WHERE n.id=p.id) x)
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',id,'code',code,'menu',menu,'start',h,'end',e,'days',sample,'confirmedGuests',guests,
 'estimatedFromGuests',booked,'historical',baseline,'batchYield',batch,'portion',b->'portion','yieldPercent',yield_pct,
 'menuReady',listed,'stockConsistent',ready,'batchLoad',load,'equipment',b->'equipment',
 'suggested',CASE WHEN listed AND ready AND equipment AND baseline IS NOT NULL AND load<=(b->>'capacity')::int THEN proposed END,
 'capacity',b->'capacity','leadMinutes',b->'leadMinutes','prepareAt',prep_at AT TIME ZONE z,'ingredients',ingredients,'equipmentReady',equipment,
 'priority',CASE WHEN NOT listed OR NOT coalesce(ready,false) OR NOT equipment OR baseline IS NULL OR load>(b->>'capacity')::int THEN 'BLOCKED'
 WHEN short THEN 'SHORTAGE' ELSE 'REVIEW' END) ORDER BY prep_at,id),'[]') FROM rows
$$;

-- Match immutable recipe quantities to actual movements by order and item.
CREATE FUNCTION ops_variance(r text, lo timestamp, hi timestamp) RETURNS TABLE(ref text,item text,expected numeric,recorded numeric)
LANGUAGE sql AS $$
 WITH sales AS (
 SELECT o.id,o."recipeSnapshot" recipe FROM "Order" o WHERE o."restaurantId"=r AND o."createdAt">=lo AND o."createdAt"<hi
 AND o.status IN ('COMPLETED','DELIVERED','SERVED','COLLECTED')
 ), need AS (
 SELECT id,part->>'id' item,sum(CASE WHEN part->>'micros'~'^[0-9]{1,15}$' THEN (part->>'micros')::numeric END) amount
 FROM sales LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(recipe)='array' THEN recipe ELSE '[]' END) part ON true GROUP BY 1,2
 ), used AS (
 SELECT m."orderId" id,m."itemId" item,sum(CASE WHEN disposition='REUSE' THEN -1 ELSE 1 END*m."quantityMicros") amount
 FROM "InventoryMovement" m JOIN sales s ON s.id=m."orderId" WHERE m."restaurantId"=r AND disposition IN ('CONSUME','REUSE') GROUP BY 1,2
 )
 SELECT id,item,need.amount,used.amount FROM need FULL JOIN used USING(id,item)
$$;

CREATE FUNCTION ops_waste(r text,lo timestamp,hi timestamp,d date) RETURNS jsonb LANGUAGE sql SET jit=off AS $$
 WITH movements AS (
 SELECT m.id,m."itemId" item,m."quantityMicros" amount,m.disposition,v.currency,-v.change cost
 FROM "InventoryMovement" m LEFT JOIN "BookEvent" e ON e."restaurantId"=r AND e.kind='STOCK' AND e."recordId"=m.id
 LEFT JOIN "BookJournal" j ON j."restaurantId"=r AND j."eventId"=e.id AND j.state='POSTED'
  AND NOT EXISTS(SELECT FROM "BookJournal" k WHERE k."restaurantId"=r AND k."linkId"=j.id AND k.state='POSTED')
 LEFT JOIN "StockValue" v ON v."restaurantId"=r AND v."journalId"=j.id AND v."itemId"=m."itemId" AND v.change<=0
 WHERE m."restaurantId"=r AND m.disposition IN ('WASTE','DAMAGE','SPOILAGE') AND m."createdAt">=lo AND m."createdAt"<hi
 ), output AS (
 SELECT jsonb_build_object('code',disposition,'ref',min(id),'item',item,'occurrences',count(*),
  'measuredMicros',CASE WHEN count(amount)=count(*) THEN sum(amount)::text END,'currency',currency,
  'postedMinor',CASE WHEN count(cost)=count(*) THEN sum(cost)::text END,'priority',CASE WHEN count(*)>1 THEN 'RECURRING' ELSE 'REVIEW' END) v
 FROM movements GROUP BY item,disposition,currency
 UNION ALL
 SELECT jsonb_build_object('code','VARIANCE','ref',ref,'item',item,'expectedMicros',expected::text,'consumedMicros',recorded::text,
 'varianceMicros',(recorded-expected)::text,'priority',CASE WHEN expected IS NULL OR recorded IS NULL THEN 'MISSING' WHEN expected<>recorded THEN 'CHECK' ELSE 'OBSERVED' END)
 FROM ops_variance(r,lo,hi)
 UNION ALL
 SELECT jsonb_build_object('code','YIELD','ref',id,'menu',data->'menu','day',data->'day','surplus',(data->>'prepared')::int-(data->>'served')::int,
 'yieldVariance',(data->>'prepared')::int-(data->>'planned')::int,'portionVariance',(data->>'actualPortion')::int-(data->>'standardPortion')::int,
 'accuracyPercent',CASE WHEN (data->>'served')::int>0 THEN greatest(0,round(100-100.0*abs((data->>'planned')::int-(data->>'served')::int)/nullif((data->>'served')::int,0),2)) END,
 'priority','REVIEW') FROM ops_live WHERE "restaurantId"=r AND category='YIELD' AND (data->>'day')::date BETWEEN d-6 AND d
 UNION ALL
 SELECT jsonb_build_object('code','EXPIRY','ref',id,'lot',data->'lot','item',data->'item','expiry',data->'expiry',
 'priority',CASE WHEN (data->>'expiry')::date<=d THEN 'URGENT' ELSE 'VERIFY' END)
 FROM ops_live WHERE "restaurantId"=r AND category='EXPIRY'
 )
 SELECT coalesce(jsonb_agg(v ORDER BY (v->>'priority'='URGENT') DESC,(v->>'priority'='OBSERVED'),v->>'priority',v->>'ref',v::text),'[]') FROM output
$$;

CREATE FUNCTION ops_energy(r text) RETURNS jsonb LANGUAGE sql AS $$
 WITH readings AS (
 SELECT id,code,data b,(data->>'from')::date start_day,(data->>'to')::date end_day,
 (data->>'closing')::numeric-(data->>'opening')::numeric+
 CASE data->>'mode' WHEN 'RESET' THEN NULL WHEN 'ROLLOVER' THEN (data->>'maximum')::numeric ELSE 0 END delta
 FROM ops_live WHERE "restaurantId"=r AND category='BILL'
 ), normalized AS (
 SELECT *,delta/(CASE b->>'unit' WHEN 'L' THEN 1000 ELSE 1 END) measured FROM readings
 ), periods AS (
 SELECT *,lag(b) OVER w prior,lag(end_day-start_day) OVER w duration,lag(end_day) OVER w last_day
 FROM normalized WINDOW w AS (PARTITION BY b->>'utility',b->>'meter' ORDER BY start_day)
 ), checked AS (
 SELECT *,CASE WHEN last_day+1=start_day AND prior->>'mode'<>'RESET' AND
 (prior->>'closing')::numeric/(CASE prior->>'unit' WHEN 'L' THEN 1000 ELSE 1 END)
 <> (b->>'opening')::numeric/(CASE b->>'unit' WHEN 'L' THEN 1000 ELSE 1 END) THEN NULL ELSE measured END consumption FROM periods
 ), compared AS (
 SELECT *,lag(consumption) OVER (PARTITION BY b->>'utility',b->>'meter' ORDER BY start_day) prev FROM checked
 ), results AS (
 SELECT *, CASE WHEN duration=end_day-start_day AND prior->>'season'=b->>'season' AND last_day+1=start_day AND prev>0
 THEN round(100*(consumption-prev)/prev,2) END pct FROM compared
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',id,'code',code,'from',start_day,'to',end_day,'utility',b->'utility','meter',b->'meter',
 'unit',CASE b->>'utility' WHEN 'ELECTRICITY' THEN 'KWH' ELSE 'M3' END,'consumption',consumption,'changePercent',pct,
 'perHour',round(consumption/(b->>'hours')::numeric,4),'currency',b->'currency','expenseMinor',b->'expenseMinor',
 'costDeltaMinor',CASE WHEN pct IS NOT NULL AND prior->>'currency'=b->>'currency' THEN (b->>'expenseMinor')::numeric-(prior->>'expenseMinor')::numeric END,
 'tariffRef',b->'tariffRef','invoice',b->'invoice','hours',b->'hours','alertPercent',b->'alertPercent','season',b->'season','rateMinor',b->'rateMinor','assumedPercent',b->'scenarioPercent','hypotheticalMinor',round(consumption*(b->>'rateMinor')::numeric*(b->>'scenarioPercent')::numeric/100)::text,
 'priority',CASE WHEN consumption IS NULL THEN 'MISSING' WHEN pct IS NULL THEN 'BASELINE' WHEN abs(pct)>=(b->>'alertPercent')::int THEN 'CHECK' ELSE 'OBSERVED' END)
 ORDER BY start_day DESC,id),'[]') FROM results
$$;

CREATE FUNCTION ops_loss(r text,lo timestamp,hi timestamp,d date) RETURNS jsonb LANGUAGE sql SET jit=off AS $$
 WITH policy AS (SELECT data b FROM ops_live WHERE "restaurantId"=r AND category='LIMITS'), exceptions AS (
 SELECT disposition signal,id ref,(CASE WHEN type='STOCK_OUT' THEN -1 ELSE 1 END*"quantityMicros")::text delta,NULL::text currency FROM "InventoryMovement",policy
 WHERE "restaurantId"=r AND "createdAt">=lo AND "createdAt"<hi AND disposition IN ('COUNT','ADD','REMOVE') AND "quantityMicros">=(b->>'stockMicros')::numeric
 UNION ALL SELECT 'CASH',id,(counted-expected)::text,currency FROM "CashShift",policy
 WHERE "restaurantId"=r AND "submittedAt">=lo AND "submittedAt"<hi AND currency=b->>'currency' AND abs(counted-expected)>=(b->>'cashMinor')::numeric
 UNION ALL SELECT 'CONSUMPTION',ref,(recorded-expected)::text,NULL FROM ops_variance(r,lo,hi) WHERE expected IS NOT NULL AND recorded IS DISTINCT FROM expected
 UNION ALL SELECT 'CANCELLATION',id,NULL,NULL FROM "Order" WHERE "restaurantId"=r AND status='CANCELLED' AND "createdAt">=lo AND "createdAt"<hi
 UNION ALL SELECT 'REVERSAL',id,NULL,currency FROM "ServiceEvent" WHERE "restaurantId"=r AND kind IN ('REVERSAL','REFUND') AND "createdAt">=lo AND "createdAt"<hi
 UNION ALL SELECT 'UNMATCHED',id,NULL,currency FROM "BankRow" s WHERE "restaurantId"=r AND day BETWEEN (d-6)::text AND d::text
 AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."bankId"=s.id AND m.state='APPROVED')
 UNION ALL SELECT 'INVOICE',p.id,NULL,p.currency FROM "PurchaseInvoice" p WHERE p."restaurantId"=r AND p.status='RECORDED'
 AND p."createdAt">=lo AND p."createdAt"<hi AND (p."supplierId" IS NULL OR p."totalAmount"<=0 OR EXISTS(
 SELECT FROM "PurchaseInvoice" q WHERE q."restaurantId"=r AND q.status='RECORDED' AND q.id<>p.id AND q."supplierId"=p."supplierId" AND q.currency=p.currency
 AND (lower(trim(q."invoiceNumber"))=lower(trim(p."invoiceNumber")) OR (q."invoiceDate"=p."invoiceDate" AND q."totalAmount"=p."totalAmount"))))
 UNION ALL SELECT 'RECEIVING',l.id,NULL,NULL FROM "PurchaseRequestLine" l
 WHERE l."restaurantId"=r AND l."updatedAt">=lo AND l."updatedAt"<hi AND (l."receivedMicros">l."orderedMicros" OR
 l."receivedMicros"<>coalesce((SELECT sum(g.received) FROM "GoodsReceipt" g WHERE g."restaurantId"=r AND g."lineId"=l.id),0))
 ), numbered AS (SELECT *,count(*) OVER(PARTITION BY signal) n FROM exceptions)
 SELECT CASE WHEN NOT EXISTS(SELECT FROM policy) THEN '[]'::jsonb ELSE coalesce(jsonb_agg(jsonb_build_object('code',signal,
 'ref',ref,'delta',delta,'currency',currency,'occurrences',n,'repeat',b->'repeat',
 'threshold',CASE WHEN signal='CASH' THEN b->'cashMinor' WHEN signal IN ('COUNT','REMOVE','ADD') THEN b->'stockMicros' END,'priority',CASE WHEN n>=(b->>'repeat')::int THEN 'RECURRING' ELSE 'CHECK' END)
 ORDER BY n DESC,signal,ref,delta),'[]') END FROM numbered,policy
$$;

CREATE FUNCTION ops_assets(r text,d date) RETURNS jsonb LANGUAGE sql AS $$
 WITH devices AS (
 SELECT e.id,e.code,e.data b,greatest((e.data->>'last')::date,max((s.data->>'completed')::date))+(e.data->>'interval')::int due,
 count(f.id) FILTER(WHERE s.id IS NULL) faults,coalesce(sum(coalesce((s.data->>'completed')::date,d)-(f.data->>'since')::date),0) downtime
 FROM ops_live e LEFT JOIN ops_live f ON f."restaurantId"=r AND f.category='FAULT' AND f.data->>'equipment'=e.id
 LEFT JOIN ops_live s ON s."restaurantId"=r AND s.category='SERVICE' AND s.data->>'fault'=f.id
 WHERE e."restaurantId"=r AND e.category='EQUIPMENT' GROUP BY e.id,e.code,e.data)
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',id,'code',code,'serviceDue',due,'faults',faults,'downtimeDays',downtime,
 'overdue',due<d,'warranty',b->'warranty','contract',b->'contract','priority',CASE WHEN faults>0 THEN 'URGENT' WHEN due<=d THEN 'DUE' ELSE 'OBSERVED' END)
 ORDER BY due,id),'[]') FROM devices
$$;

CREATE FUNCTION ops_checks(r text,d date) RETURNS jsonb LANGUAGE sql AS $$
 WITH rules AS (
 SELECT *, (data->>'effective')::date eff,(data->>'until')::date expiry,(data->>'everyDays')::int freq
 FROM ops_live WHERE "restaurantId"=r AND category='RULE'
 ), checks AS (
 SELECT o.*,p.code policy,p.data b, (o.data->>'day')::date dt FROM "OpsEntry" o JOIN "OpsEntry" p ON p.id=o.data->>'rule' AND p."restaurantId"=r
 WHERE o."restaurantId"=r AND o.category='CHECK' AND o.state='APPROVED'
 ), events AS (
 SELECT jsonb_build_object('ref',p.id,'code',p.code,'category',p.data->'category','policy',p.data->'policy','procedure',p.data->'procedure','due',eff+((d-eff)/freq)*freq,'expiry',expiry,
 'completed',count(c.id),'missed',CASE WHEN eff<=d THEN greatest(0,(least(d,expiry)-eff)/freq+1-count(DISTINCT ((dt-eff)/freq))) END,
 'priority',CASE WHEN expiry<d THEN 'EXPIRED' WHEN eff>d THEN 'UPCOMING' WHEN count(c.id) FILTER(WHERE dt>=eff+((d-eff)/freq)*freq)=0 THEN CASE WHEN p.data->>'priority'='URGENT' THEN 'URGENT' ELSE 'MISSING' END
 ELSE 'OBSERVED' END) v FROM rules p LEFT JOIN checks c ON c.data->>'rule'=p.id GROUP BY p.id,p.code,p.data,eff,expiry,freq
 UNION ALL
 SELECT jsonb_build_object('ref',c.id,'code',c.policy,'day',dt,'category',b->'category','readingC',c.data->'readingC','policy',b->'policy','trace',c.data->'trace','minimumC',b->'minimumC','maximumC',b->'maximumC',
 'outcome',c.data->'outcome','reviewRecorded',EXISTS(SELECT FROM ops_live y WHERE y."restaurantId"=r AND category='CORRECT' AND y.data->>'check'=c.id),
 'priority','URGENT') FROM checks c WHERE c.data->>'outcome'<>'RECORDED' OR
 (b->>'category'='TEMPERATURE' AND ((c.data->>'readingC')::numeric NOT BETWEEN (b->>'minimumC')::numeric AND (b->>'maximumC')::numeric OR c.data->>'readingC' IS NULL))
 )
 SELECT coalesce(jsonb_agg(v ORDER BY (v->>'priority'='URGENT') DESC,v->>'ref'),'[]') FROM events
$$;

CREATE FUNCTION ops_duties(r text,d date) RETURNS jsonb LANGUAGE sql AS $$
 WITH records AS (
 SELECT o.id,o.code,o.data b,p.id document,p.data doc,
 (o.data->>'due')::date due,(o.data->>'interval')::int freq
 FROM ops_live o LEFT JOIN LATERAL (SELECT * FROM ops_live v WHERE v."restaurantId"=r AND v.category='DOCUMENT' AND v.data->>'duty'=o.id
 ORDER BY v.data->>'reviewed' DESC,v."createdAt" DESC,id DESC LIMIT 1)p ON true
 WHERE o."restaurantId"=r AND o.category='DUTY'
 ), schedule AS (
 SELECT *,CASE WHEN doc->>'result'='VERIFIED' THEN least((doc->>'validUntil')::date,(doc->>'reviewed')::date+freq) ELSE due END next_due FROM records)
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',code,'ref',id,'category',b->'category','document',document,'responsible',b->'responsible',
 'nextDue',next_due,'result',doc->'result','priority',CASE WHEN (b->>'effective')::date>d THEN 'UPCOMING' WHEN next_due<d THEN 'EXPIRED'
 WHEN document IS NULL OR doc->>'result'<>'VERIFIED' THEN 'MISSING' WHEN next_due<=d+(b->>'reminder')::int THEN 'DUE' ELSE 'OBSERVED' END)
 ORDER BY next_due,id),'[]') FROM schedule
$$;

CREATE FUNCTION ops_report(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql SET jit=off AS $$
DECLARE z text:=a.policy->>'zone'; d date:=(now() AT TIME ZONE z)::date; r text:=a."restaurantId"; items jsonb;
 lo timestamp:=((d-6)::timestamp AT TIME ZONE z) AT TIME ZONE 'UTC';
 hi timestamp:=((d+1)::timestamp AT TIME ZONE z) AT TIME ZONE 'UTC';
 total int; issues int; urgent int; missing boolean; page jsonb;
BEGIN
 CASE a.kind
 WHEN 'PRODUCTION' THEN items:=ops_prep(r,d,z);
 WHEN 'WASTE' THEN items:=ops_waste(r,lo,hi,d);
 WHEN 'MAINTENANCE' THEN items:=ops_assets(r,d);
 WHEN 'SAFETY' THEN items:=ops_checks(r,d);
 WHEN 'COMPLIANCE' THEN items:=ops_duties(r,d);
 WHEN 'ENERGY' THEN items:=ops_energy(r);
 WHEN 'LOSS' THEN items:=ops_loss(r,lo,hi,d);
 ELSE RAISE EXCEPTION 'invalid specialist'; END CASE;
 total:=jsonb_array_length(items);
 SELECT count(*) FILTER(WHERE x->>'priority' NOT IN ('OBSERVED','UPCOMING','BASELINE')),
  count(*) FILTER(WHERE x->>'priority'='URGENT'),
  coalesce(jsonb_agg(x ORDER BY n) FILTER(WHERE n<=60),'[]') INTO issues,urgent,page FROM jsonb_array_elements(items) WITH ORDINALITY v(x,n);
 missing:=(total=0 AND (a.kind<>'LOSS' OR NOT EXISTS(SELECT FROM ops_live WHERE "restaurantId"=r AND category='LIMITS'))) OR total>60;
 RETURN jsonb_build_object('source','SPECIALIST','kind',a.kind,'zone',z,'day',d,'from',
  CASE WHEN a.kind IN ('WASTE','LOSS') THEN d-6 WHEN a.kind='PRODUCTION' THEN d+1 ELSE d END,
  'to',CASE WHEN a.kind='PRODUCTION' THEN d+1 ELSE d END,'rows',page,'issues',issues,'urgent',urgent,'total',total,'incomplete',missing,
  'level',a.policy->'level');
END $$;
CREATE FUNCTION ops_facts(a "AgentInstance") RETURNS jsonb LANGUAGE sql AS $$
 SELECT (v-'rows'-'level'-'source')||jsonb_build_object('revisionTag',md5(v::text)) FROM (SELECT ops_report(a) v) q
$$;
REVOKE ALL ON FUNCTION ops_prep(text,date,text),ops_variance(text,timestamp,timestamp),ops_waste(text,timestamp,timestamp,date),
 ops_assets(text,date),ops_checks(text,date),ops_duties(text,date),ops_energy(text),ops_loss(text,timestamp,timestamp,date),
 ops_report("AgentInstance"),ops_facts("AgentInstance") FROM PUBLIC;
ALTER TABLE "AgentAction" DROP CONSTRAINT agent_decisions,
 ADD CONSTRAINT agent_decisions CHECK(type IN ('VERIFY','DRAFT','FOLLOW','COVER','BRIEF','NOTICE',
 'JOURNAL','BOOK_CHECK','VARIANCE','PAYABLE','RECEIVABLE','DOCUMENT','MATCH','RECON_CHECK','TAX_CHECK','PAY_CHECK','AUDIT_CHECK',
 'SHIFT_DRAFT','TIME_REVIEW','LEAVE_COVER','HR_CHECK','TRAIN_ASSIGN','INTAKE_CHECK','PAY_CALC',
 'SLOT_REVIEW','TABLE_HANDOFF','CASE_REPLY','CAMPAIGN_DRAFT','FEEDBACK_REPLY','POINT_REVIEW','EVENT_ESTIMATE','MENU_NOTE','SPECIAL')
 AND state IN ('OPEN','ACCEPTED','MODIFIED','REJECTED','NOTICE','OBSOLETE'));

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
 ELSIF a.version=6 AND a.kind IN ('PRODUCTION','WASTE','MAINTENANCE','SAFETY','COMPLIANCE','ENERGY','LOSS') THEN
   IF NOT EXISTS(SELECT FROM "RestaurantSettings" WHERE "restaurantId"=r AND "timeZone"=a.policy->>'zone' FOR SHARE)
      OR a.ceiling>4 OR a.policy->>'scope' IS DISTINCT FROM a.kind THEN RETURN false; END IF;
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
 IF a.version=6 THEN RETURN ops_facts(a); END IF;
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
CREATE OR REPLACE FUNCTION agent_tick() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a "AgentInstance"; r text; localtime_at timestamp; signal text; eligible boolean;
BEGIN
 -- Keep lifecycle lock order. Skip another scheduler's reservation within a bounded window.
 FOR a IN SELECT * FROM "AgentInstance" WHERE active AND licensed AND "nextTick"<=clock_timestamp()
 ORDER BY "nextTick",id LIMIT 32 LOOP
   EXIT WHEN pg_try_advisory_xact_lock(hashtextextended('tick:'||a.id,0));
   a.id:=NULL;
 END LOOP;
 IF a.id IS NULL THEN RETURN false; END IF;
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
   IF a.version=6 THEN
    SELECT a.revision||':'||id INTO signal FROM "OpsEntry" WHERE "restaurantId"=r AND state='APPROVED'
     AND (kind=a.kind OR (a.kind='PRODUCTION' AND kind='MAINTENANCE'))
     ORDER BY coalesce(reviewed,"createdAt") DESC,id DESC LIMIT 1;
   ELSIF a.version=2 THEN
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
  IF a.version=6 THEN
   report:=ops_report(a);
   IF NOT agent_allowed(a.id) OR NOT agent_current(t) THEN RAISE EXCEPTION 'stale' USING ERRCODE='A0001'; END IF;
   IF clock_timestamp()>=t.expires OR clock_timestamp()-started>interval '8 seconds' THEN RAISE EXCEPTION 'deadline'; END IF;
   IF (a.policy->>'level')::int>=3 AND NOT (report->>'incomplete')::boolean AND (report->>'total')::int>0 THEN
    INSERT INTO "AgentAction"("restaurantId","taskId",type,detail,state)
    VALUES(a."restaurantId",job,'SPECIAL',jsonb_build_object('kind',a.kind,'day',report->'day'),'OPEN');
   END IF;
   IF (a.policy->>'level')::int=4 AND (report->>'issues')::int>0 THEN
    INSERT INTO "AgentAction"("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,'NOTICE','{}','NOTICE');
   END IF;
   UPDATE "AgentTask" SET state='DONE',output=report||jsonb_build_object('queueMs',greatest(0,round(extract(epoch FROM started-t."createdAt")*1000))),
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

CREATE OR REPLACE FUNCTION agent_current(t "AgentTask") RETURNS boolean LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT FROM "AgentInstance" a JOIN "AgentControl" c ON c.scope=a."restaurantId" JOIN "AgentControl" g ON g.scope='*'
 WHERE a.id=t.principal AND a."restaurantId"=t."restaurantId" AND a.revision=t.revision AND c.revision=t."tenantRev" AND g.revision=t."globalRev"
 AND a."passId" IS NOT DISTINCT FROM t."passId" AND (a."passId" IS NULL OR agent_allowed(a.id))
 AND CASE WHEN a.version<>6 OR t.state NOT IN ('REVIEWED','DONE') THEN true
  WHEN NOT agent_allowed(a.id) OR t.finished<=now()-interval '24 hours' THEN false
  WHEN t.source='HANDOFF' THEN ops_facts(a)=t.output->'facts'
  ELSE ops_report(a)=t.output-'queueMs' END)
$$;
COMMIT;
