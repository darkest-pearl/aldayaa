BEGIN;
-- Version 1 principals, queue entries and approvals remain untouched.
INSERT INTO "AgentDefinition" (kind,version,department,requires,capabilities) VALUES
 ('BOOKKEEPING',2,'Finance','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,RECIPE_CONSUMPTION,TAX_REPORTS}','{EVENTS,JOURNAL}'),
 ('CONTROLLER',2,'Finance','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,RECIPE_CONSUMPTION,TAX_REPORTS,EMPLOYEE_MANAGEMENT,PAYROLL}','{LEDGER,VARIANCE}'),
 ('PAYABLES',2,'Finance','{WEBSITE,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,TAX_REPORTS}','{RECEIPTS,PAYABLE}'),
 ('RECEIVABLES',2,'Finance','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,TAX_REPORTS}','{COLLECTIONS,RECEIVABLE}'),
 ('RECONCILIATION',2,'Finance','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,RECIPE_CONSUMPTION,TAX_REPORTS}','{BANK,MATCH}'),
 ('TAX_ASSISTANT',2,'Finance','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,TAX_REPORTS}','{FISCAL,TAX_CHECK}'),
 ('PAYROLL_FINANCE',2,'Finance','{WEBSITE,EMPLOYEE_MANAGEMENT,PAYROLL}','{ACCRUALS,PAY_CHECK}'),
 ('INTERNAL_AUDIT',2,'Finance','{WEBSITE,MENU,ONLINE_ORDERING,CASH_RECONCILIATION,INVENTORY,SUPPLIER_REQUESTS,INVOICE_TRACKING,RECIPE_CONSUMPTION,TAX_REPORTS}','{CONTROLS,AUDIT_CHECK}');
ALTER TABLE "AgentAction" DROP CONSTRAINT "AgentAction_check",
 ADD CONSTRAINT agent_decisions CHECK(type IN ('VERIFY','DRAFT','FOLLOW','COVER','BRIEF','NOTICE',
 'JOURNAL','BOOK_CHECK','VARIANCE','PAYABLE','RECEIVABLE','DOCUMENT','MATCH','RECON_CHECK','TAX_CHECK','PAY_CHECK','AUDIT_CHECK')
 AND state IN ('OPEN','ACCEPTED','MODIFIED','REJECTED','NOTICE','OBSOLETE'));
CREATE INDEX agent_finance_posted ON "BookJournal"("restaurantId",currency,day,kind) WHERE state='POSTED';
CREATE INDEX agent_finance_events ON "BookEvent"("restaurantId",currency,day,seq);
CREATE INDEX agent_finance_review ON "AgentAction"("restaurantId",type,"createdAt") WHERE state='OPEN';
CREATE INDEX agent_finance_links ON "BookJournal"("restaurantId","linkId",kind) WHERE state='POSTED';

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

-- Explicit source coverage, also used for event wakeups.
CREATE FUNCTION finance_sources(k text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE k
 WHEN 'PAYABLES' THEN ARRAY['INVOICE','VOID_INVOICE','VENDOR_PAYMENT','VOID_PAYMENT','SUPPLIER_CREDIT']
 WHEN 'RECEIVABLES' THEN ARRAY['SALE','COLLECT','REVERSAL','ACKNOWLEDGE','CUSTOMER_RETURN']
 WHEN 'TAX_ASSISTANT' THEN ARRAY['SALE','ACKNOWLEDGE','INVOICE','VOID_INVOICE','SUPPLIER_CREDIT']
 WHEN 'PAYROLL_FINANCE' THEN ARRAY['PAY','PAY_SETTLED','OFF','OFF_SETTLED']
 ELSE ARRAY['SALE','COLLECT','IN','OUT','FLOAT','CLOSE_DRAWER','REVERSAL','ACKNOWLEDGE','CUSTOMER_RETURN','TERMINAL',
 'INVOICE','VOID_INVOICE','VENDOR_PAYMENT','VOID_PAYMENT','SUPPLIER_CREDIT','STOCK','EXPENSE','EXPENSE_PAID','OPENING','MANUAL','REVERSE']
 || CASE WHEN k='CONTROLLER' THEN ARRAY['PAY','PAY_SETTLED','OFF','OFF_SETTLED'] ELSE '{}'::text[] END END
$$;

-- All amounts are signed integer strings in one currency. No free-text source
-- fields, beneficiary names, employee details, account numbers or bank memos.
CREATE FUNCTION finance_projection(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE
 r text:=a."restaurantId"; f jsonb:=a.policy->'finance'; cur text:=f->>'currency'; p "BookPeriod";
 lo text; hi text; today text; prior text; coverage text[]:=finance_sources(a.kind);
 book text; facts jsonb:='{}'; entries jsonb:='[]'; missing int; issues int:=0; category text; usable boolean;
BEGIN
 SELECT * INTO STRICT p FROM "BookPeriod" WHERE "restaurantId"=r AND id=f->>'periodId';
 lo:=p."fromDay"; hi:=p."thruDay"; prior:=(lo::date-(hi::date-lo::date+1))::text;
 today:=to_char(now() AT TIME ZONE p.zone,'YYYY-MM-DD');
 SELECT id INTO STRICT book FROM "BookRule" WHERE "restaurantId"=r AND kind='BOOK' AND state='APPROVED';
 usable:=p.state='OPEN' AND NOT p.adjustment;
 SELECT count(*) INTO missing FROM "BookEvent" e WHERE e."restaurantId"=r AND e.currency=cur AND e.day BETWEEN lo AND hi
 AND e.kind=ANY(coverage) AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=r AND j."eventId"=e.id AND j.state='POSTED' AND j.day<=hi)
 AND NOT EXISTS(SELECT FROM "BookRule" x WHERE x."restaurantId"=r AND x.kind='RESOLVE' AND x.state='APPROVED' AND x.data->>'eventId'=e.id);
 CASE a.kind
 WHEN 'BOOKKEEPING' THEN
 category:='BOOK_CHECK';
 WITH events AS (
 SELECT e.id,e.kind,e."recordId",e.day,e.seq,e.data,
 (SELECT count(*) FROM "BookJournal" j WHERE j."restaurantId"=r AND j."eventId"=e.id AND j.state<>'REJECTED') live,
 (SELECT count(*) FROM "BookJournal" j WHERE j."restaurantId"=r AND j."eventId"=e.id AND j.state='REJECTED') rejected,
 EXISTS(SELECT FROM "BookRule" x WHERE x."restaurantId"=r AND x.kind='RESOLVE' AND x.state IN ('APPROVED','PENDING') AND x.data->>'eventId'=e.id) held
 FROM "BookEvent" e WHERE e."restaurantId"=r AND e.currency=cur AND e.day BETWEEN lo AND hi AND e.kind=ANY(coverage)
 AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=r AND j."eventId"=e.id AND j.state='POSTED')
 ), eligible AS (
 SELECT *,CASE WHEN kind='FLOAT' THEN (data->>'opening')::numeric ELSE (data->>'amount')::numeric END amount,
 coalesce((data#>>'{tax,tax}')::numeric,0) tax FROM events WHERE kind IN ('SALE','FLOAT','IN','OUT') AND live=0 AND NOT held
 AND usable AND day<=today
 ), proposals AS (
 SELECT *,CASE WHEN kind='SALE' THEN jsonb_build_array(
 jsonb_build_object('code','110','debit',amount::text,'credit','0'),
 jsonb_build_object('code','400','debit','0','credit',(amount-tax)::text))
 || CASE WHEN tax>0 THEN jsonb_build_array(jsonb_build_object('code','220','debit','0','credit',tax::text)) ELSE '[]'::jsonb END
 ELSE jsonb_build_array(jsonb_build_object('code','101','debit',CASE WHEN kind='OUT' THEN '0' ELSE amount::text END,'credit',CASE WHEN kind='OUT' THEN amount::text ELSE '0' END),
 jsonb_build_object('code',CASE WHEN kind='FLOAT' THEN '100' ELSE '301' END,'debit',CASE WHEN kind='OUT' THEN amount::text ELSE '0' END,'credit',CASE WHEN kind='OUT' THEN '0' ELSE amount::text END)) END lines
 FROM eligible WHERE amount>tax AND tax>=0 AND amount=trunc(amount) AND amount<=999999999999999
 AND (kind<>'SALE' OR (data#>>'{tax,currency}'=cur AND (data#>>'{tax,total}')::numeric=amount AND (data#>>'{tax,base}')::numeric+tax=amount
 AND EXISTS(SELECT FROM "BookRule" x WHERE x."restaurantId"=r AND x.id=eligible.data#>>'{tax,policyId}' AND x.kind='TAX' AND x.state='APPROVED' AND x.effective<=day)
 AND EXISTS(SELECT FROM "Order" o WHERE o."restaurantId"=r AND o.id="recordId" AND o.status='COMPLETED' AND o.currency=cur AND o."totalMinor"=amount AND o."taxSnapshot"=data->'tax')))
 ), checked AS (
 SELECT * FROM proposals x WHERE NOT EXISTS(SELECT FROM jsonb_array_elements(x.lines) l WHERE NOT EXISTS(
 SELECT FROM "BookAccount" c WHERE c."restaurantId"=r AND c.code=l->>'code' AND c.active))
 ), queue AS (
 SELECT e.*,x.lines FROM events e LEFT JOIN checked x USING(id) ORDER BY x.lines IS NULL,e.seq LIMIT 20
 )
 SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',q.id,'sourceId',q."recordId",'kind',q.kind,'day',q.day,
 'action',CASE WHEN lines IS NOT NULL THEN 'JOURNAL' ELSE category END,'lines',lines,'taxPolicy',q.data#>>'{tax,policyId}',
 'reason',CASE WHEN lines IS NOT NULL THEN 'UNPOSTED' WHEN live>1 THEN 'DUPLICATE' WHEN live>0 THEN 'DRAFT' WHEN held THEN 'HELD'
 WHEN NOT usable THEN 'CLOSED' WHEN q.kind='STOCK' THEN 'VALUATION' WHEN rejected>0 THEN 'REJECTED' ELSE 'CHECK_SOURCE' END)) ORDER BY lines IS NULL,q.seq),'[]'),
 jsonb_build_object('rejected',coalesce((SELECT sum(rejected) FROM events),0),'duplicateSources',(SELECT count(*) FROM events WHERE live>1),
 'unvalued',(SELECT count(*) FROM events WHERE kind='STOCK'),'held',(SELECT count(*) FROM events WHERE held),
 'unsupportedAccounts',(SELECT count(*) FROM proposals)-(SELECT count(*) FROM checked),
 'oldDrafts',(SELECT count(*) FROM "BookJournal" WHERE "restaurantId"=r AND currency=cur AND day BETWEEN lo AND hi AND state IN ('DRAFT','REVIEW') AND kind=ANY(coverage) AND "createdAt"<now()-interval '1 day'),
 'openingRecorded',EXISTS(SELECT FROM "BookJournal" WHERE "restaurantId"=r AND currency=cur AND day<=hi AND state='POSTED' AND kind='OPENING'),
 'historicalSales',(SELECT count(*) FROM "Order" o WHERE o."restaurantId"=r AND o.currency=cur AND o.status='COMPLETED' AND o."finishedAt"<((lo::timestamp AT TIME ZONE p.zone) AT TIME ZONE 'UTC')
 AND NOT EXISTS(SELECT FROM "BookEvent" e WHERE e."restaurantId"=r AND e.kind='SALE' AND e."recordId"=o.id)))
 INTO entries,facts FROM queue q;
 issues:=greatest(missing,jsonb_array_length(entries))+(facts->>'historicalSales')::int+(NOT (facts->>'openingRecorded')::boolean)::int;
 WHEN 'CONTROLLER' THEN
 category:='VARIANCE';
 WITH lines AS (
 SELECT j.day,j.id,j.kind,b.code,b.category class,l.debit-l.credit n
 FROM "BookJournal" j JOIN "BookLine" l ON l."restaurantId"=r AND l."journalId"=j.id
 JOIN "BookAccount" b ON b."restaurantId"=r AND b.id=l."accountId"
 WHERE j."restaurantId"=r AND j.state='POSTED' AND j.currency=cur AND j.day<=hi AND j.kind=ANY(coverage)
 ), periods AS (
 SELECT (day>=lo) recent,coalesce(-sum(n) FILTER(WHERE class='REVENUE'),0) revenue,
 coalesce(sum(n) FILTER(WHERE class='EXPENSE'),0) expense,coalesce(sum(n) FILTER(WHERE class='COST'),0) cost,
 -sum(n) FILTER(WHERE class IN ('REVENUE','EXPENSE','COST')) profit
 FROM lines WHERE day>=prior GROUP BY 1
 ), totals AS (
 SELECT coalesce(sum(n) FILTER(WHERE code='110'),0) ar,coalesce(-sum(n) FILTER(WHERE code='200'),0) ap,
 coalesce(sum(n) FILTER(WHERE code='120'),0) stock,coalesce(sum(n) FILTER(WHERE day>=lo AND code='500'),0) ingredients,
 coalesce(sum(n) FILTER(WHERE day>=lo AND code IN ('100','101','102')),0) cash,
 coalesce(sum(n) FILTER(WHERE day>=lo AND code='110' AND kind IN ('COLLECT','REVERSAL')),0) collections,
 coalesce(sum(n) FILTER(WHERE day>=lo AND code IN ('600','601','602','603')),0) labor,
 coalesce(sum(n) FILTER(WHERE code='102' AND EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."journalId"=lines.id AND m.state='APPROVED')),0) matched,
 count(*) FILTER(WHERE code='102' AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."journalId"=lines.id AND m.state='APPROVED')) unmatched
 FROM lines
 )
 SELECT jsonb_build_object('revenue',x.revenue::text,'cost',x.cost::text,'expenses',x.expense::text,'result',x.profit::text,
 'marginBps',CASE WHEN x.revenue>0 THEN trunc(x.profit*10000/x.revenue)::text END,'previousFrom',prior,'expenseChange',(x.expense-y.expense)::text,
 'marginDown',x.revenue>0 AND y.revenue>0 AND x.profit*y.revenue<y.profit*x.revenue,
 'target',f->>'targetMinor','aboveTarget',x.expense>(f->>'targetMinor')::numeric,
 'receivable',ar::text,'payable',ap::text,'stock',stock::text,'ingredients',ingredients::text,
 'cashMovement',cash::text,'linkedBankMovement',matched::text,'unmatched',unmatched,'collections',(-collections)::text,
 'labor',CASE WHEN (SELECT count(DISTINCT pl."employeeId") FROM "PayLine" pl JOIN "BookJournal" j ON j."restaurantId"=r AND j."sourceKey"='PAY:'||pl.id
 WHERE pl."restaurantId"=r AND j.state='POSTED' AND j.currency=cur AND j.day BETWEEN lo AND hi)>=3 THEN labor::text END,
 'salesEvents',(SELECT sum((data->>'amount')::numeric)::text FROM "BookEvent" WHERE "restaurantId"=r AND day BETWEEN lo AND hi AND currency=cur AND kind='SALE'),
 'days',(SELECT count(DISTINCT day) FROM lines WHERE day>=lo))
 INTO facts FROM totals LEFT JOIN periods x ON x.recent LEFT JOIN periods y ON NOT y.recent;
 SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.day),'[]') INTO entries FROM (
 SELECT j.day,(-sum(l.debit-l.credit))::text result FROM "BookJournal" j JOIN "BookLine" l ON l."restaurantId"=r AND l."journalId"=j.id
 JOIN "BookAccount" b ON b."restaurantId"=r AND b.id=l."accountId" AND b.category IN ('REVENUE','EXPENSE','COST')
 WHERE j."restaurantId"=r AND j.currency=cur AND j.state='POSTED' AND j.day BETWEEN lo AND hi AND j.kind=ANY(coverage)
 GROUP BY j.day ORDER BY j.day DESC LIMIT 20) d;
 issues:=missing+(facts->>'unmatched')::int+coalesce((facts->>'marginDown')::boolean::int,0)+coalesce((facts->>'aboveTarget')::boolean::int,0);
 WHEN 'PAYABLES' THEN
 category:='PAYABLE';
 WITH invoices AS (
 SELECT i.id,i."purchaseRequestId" request,i."supplierId",i."invoiceNumber",i."dueDate"::date due,i.status,j.id journal,
 (j.snapshot#>>'{meta,amount}')::numeric gross,(j.snapshot#>>'{meta,variance}')::numeric variance,
 j.snapshot#>'{meta,allocations}' allocations,pr.status stage,pr."supplierId" IS DISTINCT FROM i."supplierId" OR pr.currency IS DISTINCT FROM cur mismatch,
 count(*) OVER(PARTITION BY i."supplierId",lower(trim(i."invoiceNumber")))>1 duplicate
 FROM "PurchaseInvoice" i LEFT JOIN "PurchaseRequest" pr ON pr."restaurantId"=r AND pr.id=i."purchaseRequestId"
 LEFT JOIN "BookJournal" j ON j."restaurantId"=r AND j."sourceKey"='INVOICE:'||i.id AND j.currency=cur AND j.state='POSTED' AND j.day<=hi
 WHERE i."restaurantId"=r AND i.currency=cur AND i.status IN ('VOID','RECORDED') AND (j.id IS NOT NULL OR i."invoiceDate"<(hi::date+1))
 ), qty AS (
 SELECT i.request,l."inventoryItemId" item,l.unit,sum(l.quantity::text::numeric*1000000) billed
 FROM invoices i JOIN "PurchaseInvoiceLine" l ON l."restaurantId"=r AND l."purchaseInvoiceId"=i.id
 WHERE i.status='RECORDED' GROUP BY 1,2,3
 ), detail AS (
 SELECT i.*,v.paid,v.credits,v.voided,i.gross-v.paid-v.credits balance,
 EXISTS(SELECT FROM qty q WHERE q.request=i.request AND q.billed>coalesce((SELECT sum(l."receivedMicros") FROM "PurchaseRequestLine" l
 WHERE l."restaurantId"=r AND l."purchaseRequestId"=i.request AND l."inventoryItemId"=q.item AND l.unit=q.unit),0)) overlap,
 (SELECT count(*) FROM "PurchaseInvoicePayment" py WHERE py."restaurantId"=r AND py."purchaseInvoiceId"=i.id AND py.status='RECORDED'
 AND NOT EXISTS(SELECT FROM "BookJournal" k WHERE k."restaurantId"=r AND k."sourceKey"='VENDOR_PAYMENT:'||py.id AND k.currency=cur AND k.state='POSTED' AND k.day<=hi)) unlinked
 FROM invoices i CROSS JOIN LATERAL (
 SELECT coalesce(sum((c.snapshot#>>'{meta,amount}')::numeric) FILTER(WHERE c.kind='VENDOR_PAYMENT' AND NOT EXISTS(
 SELECT FROM "BookJournal" u WHERE u."restaurantId"=r AND u."linkId"=c.id AND u.state='POSTED' AND u.kind='VOID_PAYMENT' AND u.day<=hi)),0) paid,
 coalesce(sum((c.snapshot#>>'{meta,amount}')::numeric) FILTER(WHERE c.kind='SUPPLIER_CREDIT'),0) credits,
 coalesce(bool_or(c.kind='VOID_INVOICE'),false) voided
 FROM "BookJournal" c WHERE c."restaurantId"=r AND c.currency=cur AND c."linkId"=i.journal AND c.state='POSTED' AND c.day<=hi) v
 ), findings AS (
 SELECT *,CASE WHEN status='VOID' AND NOT voided THEN 'VOID' WHEN duplicate THEN 'DUPLICATE' WHEN overlap THEN 'QUANTITY'
 WHEN mismatch OR journal IS NULL OR stage NOT IN ('ORDERED','PARTIAL','RECEIVED','CLOSED') OR coalesce(jsonb_array_length(allocations),0)=0 THEN 'CHECK_SOURCE'
 WHEN unlinked>0 THEN 'SETTLEMENT' WHEN variance<>0 THEN 'PRICE' WHEN balance<0 THEN 'CREDIT'
 WHEN balance>0 THEN CASE WHEN due<today::date THEN 'OVERDUE' WHEN due<=today::date+7 THEN 'UPCOMING' ELSE 'BALANCE' END END reason
 FROM detail WHERE NOT voided
 )
 SELECT jsonb_build_object('postedDue',(SELECT sum(balance)::text FROM findings WHERE status='RECORDED'),
 'voided',(SELECT count(*) FROM detail WHERE voided),'recorded',(SELECT count(*) FROM invoices),
 'settlementGaps',coalesce(sum(unlinked),0),'differences',count(*) FILTER(WHERE variance<>0)),
 count(*) FILTER(WHERE reason IS NOT NULL),
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'journal',journal,'request',request,'due',due,'reason',reason,'amount',balance::text,'paid',paid::text,
 'credits',credits::text,'variance',variance::text,'action',category,'allocations',(SELECT count(*) FROM jsonb_array_elements(allocations)),
 'allocationEvidence',coalesce((SELECT jsonb_agg(jsonb_build_object('receipt',v->>'receipt','quantityMicros',v->>'quantity','unit',v->>'unit','costMinor',v->>'cost') ORDER BY n) FROM jsonb_array_elements(allocations) WITH ORDINALITY z(v,n) WHERE n<=10),'[]'),
 'suggested',CASE WHEN reason IN ('OVERDUE','UPCOMING','BALANCE') THEN balance::text END) ORDER BY due,id)
 FROM (SELECT * FROM findings WHERE reason IS NOT NULL ORDER BY due,id LIMIT 20) d),'[]')
 INTO facts,issues,entries FROM findings;

 WHEN 'RECEIVABLES' THEN
 category:='RECEIVABLE';
 WITH ledger AS (
 SELECT j.id,j.kind,j.snapshot#>>'{meta,orderId}' sale,j.day,j."linkId" parent,(j.snapshot#>>'{meta,amount}')::numeric amount
 FROM "BookJournal" j WHERE j."restaurantId"=r AND j.currency=cur AND j.state='POSTED' AND j.day<=hi AND j.kind=ANY(coverage)
 ), amounts AS (
 SELECT sale,sum(amount) FILTER(WHERE kind='SALE') gross,coalesce(sum(CASE WHEN kind='COLLECT' THEN amount WHEN kind='REVERSAL' THEN -amount ELSE 0 END),0) paid,
 coalesce(sum(amount) FILTER(WHERE kind='ACKNOWLEDGE'),0) credits FROM ledger GROUP BY sale
 ), findings AS (
 SELECT x.*,s.id,s.day,x.gross-x.paid balance,CASE WHEN o.status IS DISTINCT FROM 'COMPLETED' THEN 'CHECK_SOURCE'
 WHEN d.id IS NULL THEN 'DOCUMENT' WHEN x.gross<>x.paid THEN 'BALANCE' END reason
 FROM amounts x JOIN ledger s ON s.sale=x.sale AND s.kind='SALE' LEFT JOIN "Order" o ON o.id=x.sale AND o."restaurantId"=r
 LEFT JOIN "TaxDocument" d ON d."restaurantId"=r AND d."journalId"=s.id AND d.kind='INVOICE'
 )
 SELECT jsonb_build_object('recognized',sum(gross)::text,'collections',sum(paid)::text,'outstanding',sum(balance)::text,
 'creditLiability',sum(credits)::text,'returns',(SELECT sum(amount)::text FROM ledger WHERE kind='CUSTOMER_RETURN'),
 'missingDocuments',count(*) FILTER(WHERE reason='DOCUMENT')),
 count(*) FILTER(WHERE reason IS NOT NULL),
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'order',sale,'day',day,'amount',balance::text,'paid',paid::text,'credits',credits::text,
 'reason',reason,'action',CASE WHEN reason='DOCUMENT' THEN 'DOCUMENT' ELSE category END) ORDER BY day,id)
 FROM (SELECT * FROM findings WHERE reason IS NOT NULL ORDER BY day,id LIMIT 20) d),'[]')
 INTO facts,issues,entries FROM findings;
 issues:=issues+missing;
 WHEN 'RECONCILIATION' THEN
 category:='RECON_CHECK';
 WITH candidates AS (
 SELECT j.id,j.reference,j.day,sum(l.debit-l.credit) amount
 FROM "BookJournal" j JOIN "BookLine" l ON l."restaurantId"=r AND l."journalId"=j.id
 JOIN "BookAccount" b ON b."restaurantId"=r AND b.id=l."accountId" AND b.code='102'
 WHERE j."restaurantId"=r AND j.currency=cur AND j.day BETWEEN lo AND hi AND j.state='POSTED' AND j.kind=ANY(coverage)
 AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."journalId"=j.id AND m.state<>'REJECTED')
 GROUP BY j.id
 ), rows AS (
 SELECT s.id,s.day,s.reference,s.amount,count(*) OVER(PARTITION BY s.amount,s.reference) copies
 FROM "BankRow" s WHERE s."restaurantId"=r AND s.currency=cur AND s.day BETWEEN lo AND hi
 AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."bankId"=s.id AND m.state<>'REJECTED')
 ), amounts AS (
 SELECT amount,count(*) n,min(id) id FROM candidates GROUP BY 1
 ), refs AS (
 SELECT amount,reference,count(*) n,min(id) id FROM candidates GROUP BY 1,2
 ), proposed AS (
 SELECT s.id,s.amount,s.day,coalesce(x.n,0) alternatives,
 CASE WHEN s.copies>1 THEN 'DUPLICATE' WHEN y.n=1 AND trim(s.reference)<>'' THEN 'EXACT' WHEN x.n=1 THEN 'AMOUNT'
 WHEN x.n>1 THEN 'AMBIGUOUS' ELSE 'UNMATCHED' END reason,
 CASE WHEN y.n=1 THEN y.id WHEN x.n=1 THEN x.id END candidate
 FROM rows s LEFT JOIN amounts x ON x.amount=s.amount LEFT JOIN refs y ON y.amount=s.amount AND y.reference=s.reference
 ), terminal AS (
 SELECT coalesce(sum(CASE WHEN kind='COLLECT' AND snapshot#>>'{meta,method}'='EXTERNAL_TERMINAL' THEN (snapshot#>>'{meta,amount}')::numeric
 WHEN kind='TERMINAL' OR (kind='REVERSAL' AND EXISTS(SELECT FROM "BookJournal" z WHERE z."restaurantId"=r AND z.id=j."linkId" AND z.snapshot#>>'{meta,method}'='EXTERNAL_TERMINAL')) THEN -(snapshot#>>'{meta,amount}')::numeric ELSE 0 END),0) gap,
 sum((snapshot#>>'{meta,variance}')::numeric) FILTER(WHERE kind='TERMINAL') variance
 FROM "BookJournal" j WHERE j."restaurantId"=r AND currency=cur AND state='POSTED' AND day<=hi
 )
 SELECT jsonb_build_object('unmatched',(SELECT count(*) FROM proposed),'unlinkedBooks',(SELECT count(*) FROM candidates),
 'priorUnmatched',(SELECT count(*) FROM "BankRow" s WHERE s."restaurantId"=r AND currency=cur AND day<lo AND NOT EXISTS(
 SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."bankId"=s.id AND state='APPROVED')),
 'pendingMatches',(SELECT count(*) FROM "BankMatch" m JOIN "BankRow" b ON b.id=m."bankId" AND b."restaurantId"=r WHERE m."restaurantId"=r AND b.currency=cur AND b.day<=hi AND m.state='PENDING'),
 'drawerIssues',(SELECT count(*) FROM "CashShift" WHERE "restaurantId"=r AND currency=cur AND state<>'APPROVED' AND ("openedAt" AT TIME ZONE 'UTC' AT TIME ZONE p.zone)::date<=hi::date),
 'terminalGap',gap::text,'settlementVariance',variance::text,'fees',(SELECT sum(l.debit-l.credit)::text FROM "BookLine" l JOIN "BookAccount" b ON b.id=l."accountId" AND b."restaurantId"=r AND b.code='620'
 JOIN "BookJournal" j ON j.id=l."journalId" AND j."restaurantId"=r AND j.state='POSTED' AND j.kind='TERMINAL' AND j.day BETWEEN lo AND hi AND j.currency=cur WHERE l."restaurantId"=r)),
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'day',day,'amount',amount::text,'alternatives',alternatives,'candidate',candidate,
 'reason',reason,'action',CASE WHEN reason='EXACT' AND usable THEN 'MATCH' ELSE category END) ORDER BY reason='EXACT' DESC,day,id)
 FROM (SELECT * FROM proposed ORDER BY reason='EXACT' DESC,day,id LIMIT 20) d),'[]') INTO facts,entries FROM terminal;
 issues:=(facts->>'unmatched')::int+(facts->>'priorUnmatched')::int+(facts->>'pendingMatches')::int+(facts->>'drawerIssues')::int+
 (facts->>'unlinkedBooks')::int+((facts->>'terminalGap')::numeric<>0)::int+missing;
 WHEN 'TAX_ASSISTANT' THEN
 category:='TAX_CHECK';
 WITH policies AS (
 SELECT id,effective FROM "BookRule" WHERE "restaurantId"=r AND kind='TAX' AND state='APPROVED'
 ), journals AS (
 SELECT j.id,j.day,j.kind,j.snapshot->'meta' m,d.id doc FROM "BookJournal" j LEFT JOIN "TaxDocument" d ON d."restaurantId"=r AND d."journalId"=j.id
 WHERE j."restaurantId"=r AND j.state='POSTED' AND j.day BETWEEN lo AND hi AND j.currency=cur AND j.kind=ANY(coverage)
 ), inspected AS (
 SELECT *,CASE WHEN kind='SALE' AND (m#>>'{tax,policyId}' IS NULL OR NOT EXISTS(SELECT FROM policies h WHERE h.id=m#>>'{tax,policyId}' AND h.effective<=day)
 OR m#>>'{tax,currency}' IS DISTINCT FROM cur OR m#>>'{tax,total}' IS DISTINCT FROM m->>'amount' OR (m#>>'{tax,base}')::numeric+(m#>>'{tax,tax}')::numeric IS DISTINCT FROM (m->>'amount')::numeric) THEN 'SNAPSHOT'
 WHEN kind IN ('SALE','ACKNOWLEDGE') AND doc IS NULL THEN 'DOCUMENT'
 WHEN kind='INVOICE' AND (m->>'inputTax')::numeric>0 AND m->>'recover' IS DISTINCT FROM 'true' THEN 'INPUT' END reason FROM journals
 )
 SELECT jsonb_build_object('policyAtStart',(SELECT id FROM policies WHERE effective<=lo ORDER BY effective DESC LIMIT 1),
 'policyAtEnd',(SELECT id FROM policies WHERE effective<=hi ORDER BY effective DESC LIMIT 1),'deadline',f->>'deadline',
 'taxOutput',sum((m#>>'{tax,tax}')::numeric) FILTER(WHERE kind='SALE')::text,
 'taxCredits',sum((m->>'creditTax')::numeric) FILTER(WHERE kind='ACKNOWLEDGE')::text,
 'inputTax',sum((m->>'inputTax')::numeric)::text,'recoverable',sum((m->>'inputTax')::numeric) FILTER(WHERE m->>'recover'='true')::text,
 'exemptLines',(SELECT count(*) FROM journals CROSS JOIN LATERAL jsonb_array_elements(m#>'{tax,lines}') l WHERE l->>'category'='EXEMPT'),
 'mixed',(SELECT count(*) FROM journals WHERE (SELECT count(DISTINCT l->>'category') FROM jsonb_array_elements(m#>'{tax,lines}') l)>1),
 'documents',count(doc),'unsupported',count(*) FILTER(WHERE reason IS NOT NULL)),
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'day',day,'kind',kind,'reason',reason,'action',category) ORDER BY day,id)
 FROM (SELECT * FROM inspected WHERE reason IS NOT NULL ORDER BY day,id LIMIT 20) d),'[]') INTO facts,entries FROM inspected;
 issues:=missing+(facts->>'unsupported')::int+((facts->>'policyAtStart') IS NULL)::int+coalesce(((f->>'deadline')<=today)::int,0);
 WHEN 'PAYROLL_FINANCE' THEN
 category:='PAY_CHECK';
 WITH pay AS (
 SELECT l."employeeId",l.net,l.snapshot#>>'{employee,department}' dept,j.id,
 (j.snapshot#>>'{meta,amount}')::numeric booked,
 EXISTS(SELECT FROM "BookJournal" s WHERE s."restaurantId"=r AND s.currency=cur AND s."linkId"=j.id AND s.kind='PAY_SETTLED' AND s.state='POSTED' AND s.day<=hi) settled
 FROM "BookEvent" e JOIN "PayLine" l ON l.id=e."recordId" AND l."restaurantId"=r AND l.currency=cur
 JOIN "PayrollRun" y ON y."restaurantId"=r AND y.id=l."runId" AND y.state='FINALIZED'
 LEFT JOIN "BookJournal" j ON j."restaurantId"=r AND j."eventId"=e.id AND j.state='POSTED' AND j.currency=cur AND j.day<=hi
 WHERE e."restaurantId"=r AND e.kind='PAY' AND e.day BETWEEN lo AND hi AND e.currency=cur
 ), groups AS (
 SELECT dept,sum(net)::text net,count(DISTINCT "employeeId") members FROM pay GROUP BY dept HAVING count(DISTINCT "employeeId")>=3
 )
 SELECT jsonb_build_object('thresholdMet',count(DISTINCT "employeeId")>=3,
 'recordedNet',CASE WHEN count(DISTINCT "employeeId")>=3 THEN sum(net)::text END,
 'postedNet',CASE WHEN count(DISTINCT "employeeId") FILTER(WHERE id IS NOT NULL)>=3 THEN sum(booked)::text END,
 'unsettled',count(*) FILTER(WHERE id IS NOT NULL AND NOT settled AND net>0),'inconsistent',count(*) FILTER(WHERE id IS NOT NULL AND net<>booked),
 'approvedRuns',(SELECT count(*) FROM "PayrollRun" WHERE "restaurantId"=r AND month BETWEEN left(lo,7) AND left(hi,7) AND state='APPROVED'),
 'adjustments',(SELECT count(*) FROM "WorkforceRequest" WHERE "restaurantId"=r AND state='APPROVED' AND day BETWEEN lo AND hi AND payload->>'currency'=cur AND kind IN ('BONUS','DEDUCTION','CREDIT','DEBIT')),
 'pendingCorrections',(SELECT count(*) FROM "BookEvent" e WHERE e."restaurantId"=r AND e.currency=cur AND e.day BETWEEN lo AND hi AND e.kind='OFF'
 AND NOT EXISTS(SELECT FROM "BookJournal" j WHERE j."restaurantId"=r AND j."eventId"=e.id AND j.state='POSTED' AND j.day<=hi)),
 'offCycle',(SELECT count(*) FROM "BookEvent" WHERE "restaurantId"=r AND currency=cur AND day BETWEEN lo AND hi AND kind IN ('OFF','OFF_SETTLED'))),
 coalesce((SELECT jsonb_agg(jsonb_build_object('department',left(dept,60),'net',net,'members',members) ORDER BY dept) FROM (SELECT * FROM groups ORDER BY dept LIMIT 20) d),'[]')
 INTO facts,entries FROM pay;
 issues:=missing+(facts->>'unsettled')::int+(facts->>'inconsistent')::int+(facts->>'approvedRuns')::int;

 WHEN 'INTERNAL_AUDIT' THEN
 category:='AUDIT_CHECK';
 WITH journals AS (
 SELECT j.id,j.day,j.kind,j.state,j."eventId",j."sourceKey",j."actorId"=j."reviewerId" conflict,j.snapshot#>>'{meta,amount}' amount,
 count(*) FILTER(WHERE j.state<>'REJECTED') OVER(PARTITION BY j."sourceKey") copies,
 count(*) OVER(PARTITION BY j.kind,j.day) frequency
 FROM "BookJournal" j WHERE j."restaurantId"=r AND j.currency=cur AND j.day BETWEEN lo AND hi AND j.kind=ANY(coverage)
 ), audit AS (
 SELECT j.id,j.kind,j.day,j.state,CASE WHEN conflict OR copies>1 OR (state='POSTED' AND coalesce(z.unbalanced,true)) THEN 'INVARIANT'
 WHEN j."eventId" IS NOT NULL AND (e.id IS NULL OR e.currency IS DISTINCT FROM cur OR (j.kind='SALE' AND e.data->>'amount' IS DISTINCT FROM j.amount)) THEN 'MISMATCH'
 WHEN j.kind IN ('MANUAL','REVERSE','SUPPLIER_CREDIT','ACKNOWLEDGE') AND frequency>=3 THEN 'PATTERN'
 WHEN j.kind IN ('SALE','INVOICE','COLLECT','STOCK') AND j."eventId" IS NULL THEN 'CHECK_SOURCE'
 WHEN state='POSTED' AND z.bank AND NOT EXISTS(SELECT FROM "BankMatch" m WHERE m."restaurantId"=r AND m."journalId"=j.id AND m.state='APPROVED') THEN 'UNMATCHED' END reason,z.suspense
 FROM journals j LEFT JOIN "BookEvent" e ON e."restaurantId"=r AND e.id=j."eventId"
 CROSS JOIN LATERAL (SELECT count(*)<2 OR sum(l.debit)<>sum(l.credit) unbalanced,bool_or(b.code='102') bank,
 sum(l.debit-l.credit) FILTER(WHERE b.code='301') suspense FROM "BookLine" l JOIN "BookAccount" b ON b.id=l."accountId" AND b."restaurantId"=r
 WHERE l."restaurantId"=r AND l."journalId"=j.id) z
 )
 SELECT jsonb_build_object('invariants',count(*) FILTER(WHERE reason='INVARIANT'),'patterns',count(*) FILTER(WHERE reason='PATTERN'),
 'suspense',coalesce(sum(suspense) FILTER(WHERE state='POSTED'),0)::text),
 count(*) FILTER(WHERE reason IS NOT NULL),coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'kind',kind,'day',day,'reason',reason,'action',category)
 ORDER BY reason='INVARIANT' DESC,day,id) FROM (SELECT * FROM audit WHERE reason IS NOT NULL ORDER BY reason='INVARIANT' DESC,day,id LIMIT 20) d),'[]')
 INTO facts,issues,entries FROM audit;
 issues:=issues+missing+((facts->>'suspense')::numeric<>0)::int;
 ELSE RAISE EXCEPTION 'Unknown definition';
 END CASE;
 IF issues>0 AND NOT EXISTS(SELECT FROM jsonb_array_elements(entries) v WHERE v ? 'action') THEN
 entries:=entries||jsonb_build_array(jsonb_build_object('id',p.id,'action',category,'reason','REVIEW'));
 END IF;
 RETURN jsonb_build_object('facts',facts,'rows',entries,'issues',issues,'category',category,'unposted',missing,'definition',2,
 'book',book,'period',p.id,'from',lo,'to',hi,'periodState',p.state,'adjustment',p.adjustment,'currency',cur,'day',today,
 'severity',CASE WHEN coalesce((facts->>'invariants')::int,0)>0 THEN 'HIGH' WHEN issues>0 THEN 'REVIEW' ELSE 'INFO' END);
END $$;

CREATE FUNCTION agent_finance_refresh(principal_id text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE x "AgentInstance";
BEGIN
 IF NOT agent_allowed(principal_id) THEN RETURN NULL; END IF;
 SELECT * INTO x FROM "AgentInstance" WHERE id=principal_id AND version=2;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN finance_projection(x);
END $$;
REVOKE ALL ON FUNCTION finance_projection("AgentInstance"),finance_sources(text),agent_finance_refresh(text) FROM PUBLIC;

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
   ELSE CASE a.kind
    WHEN 'INVENTORY' THEN SELECT id INTO signal FROM "InventoryMovement" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'PROCUREMENT' THEN SELECT id||':'||extract(epoch from "updatedAt") INTO signal FROM "PurchaseRequest" WHERE "restaurantId"=r ORDER BY "updatedAt" DESC,id DESC LIMIT 1;
    WHEN 'OPERATIONS' THEN SELECT id INTO signal FROM "ServiceEvent" WHERE "restaurantId"=r AND "orderId" IS NOT NULL ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'WORKFORCE' THEN SELECT id INTO signal FROM "WorkShift" WHERE "restaurantId"=r ORDER BY "createdAt" DESC,id DESC LIMIT 1;
    WHEN 'EXECUTIVE' THEN SELECT id INTO signal FROM "AgentTask" WHERE "restaurantId"=r AND principal<>a.id AND state='DONE' AND EXISTS(SELECT FROM "AgentInstance" i WHERE i.id=principal AND (i.version=1 OR i.policy#>>'{finance,brief}'='true')) ORDER BY finished DESC,id DESC LIMIT 1;
   END CASE; END IF;
   IF signal IS NOT NULL THEN PERFORM agent_enqueue(a.id,'EVENT',signal); END IF;
 END IF;
 RETURN true;
END $$;


CREATE OR REPLACE FUNCTION agent_brief(a "AgentInstance") RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE x "AgentInstance"; t "AgentTask"; refs jsonb:='[]'; omissions text[]:='{}'; financial jsonb:='[]'; pending int:=0; n int; stock text[]:='{}'; supply boolean:=false; delays boolean:=false; staffing boolean:=false;
BEGIN
 FOR x IN SELECT * FROM "AgentInstance" WHERE "restaurantId"=a."restaurantId" AND kind<>'EXECUTIVE' AND (version=1 OR policy#>>'{finance,brief}'='true') ORDER BY kind LOOP
  SELECT * INTO t FROM "AgentTask" q WHERE principal=x.id AND state='DONE' AND finished>now()-interval '24 hours' AND agent_current(q)
  ORDER BY finished DESC,id DESC LIMIT 1;
  IF NOT FOUND OR NOT agent_allowed(x.id) THEN omissions:=array_append(omissions,x.kind); CONTINUE; END IF;
  SELECT count(*) INTO n FROM "AgentAction" z JOIN "AgentTask" j ON j.id=z."taskId" AND j."restaurantId"=z."restaurantId"
   WHERE j.principal=x.id AND z.state='OPEN' AND agent_current(j) AND j.finished>now()-interval '24 hours';
  pending:=pending+n;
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
 RETURN jsonb_build_object('rows',refs,'finance',financial,'missing',4-jsonb_array_length(refs),'unavailable',omissions,'decisions',pending,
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
  IF a.version=2 THEN
   report:=finance_projection(a);category:=report->>'category';
   IF level_no=1 THEN
    report:=jsonb_set(report-'category','{rows}',coalesce((SELECT jsonb_agg(v-'action'-'suggested'-'lines'-'candidate' ORDER BY n)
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
  IF level_no>=3 AND (report->>'issues')::int>0 THEN
   IF a.version=2 THEN
    FOR item IN SELECT value FROM jsonb_array_elements(report->'rows') WHERE value ? 'action' LIMIT 10 LOOP
     IF EXISTS(SELECT FROM "AgentAction" z JOIN "AgentTask" q ON z."taskId"=q.id AND q."restaurantId"=z."restaurantId"
      WHERE z."restaurantId"=a."restaurantId" AND z.type=item->>'action' AND z.state='OPEN' AND z.detail=item
      AND q.principal=a.id AND q.finished>now()-interval '24 hours' AND agent_current(q)
      AND (z.type IN ('MATCH','JOURNAL') OR q.output->'facts'=report->'facts') AND q.output->>'periodState'=report->>'periodState' AND q.output->>'day'=report->>'day') THEN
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
   INSERT INTO "AgentAction" ("restaurantId","taskId",type,detail,state) VALUES(a."restaurantId",job,'NOTICE',CASE WHEN a.version=2 OR a.kind='EXECUTIVE' THEN '{}'::jsonb ELSE jsonb_build_object('issues',report->'issues') END,'NOTICE');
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
