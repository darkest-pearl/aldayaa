-- The cutover is a separate, independently approved action.
ALTER TABLE "Order" ADD COLUMN "taxSnapshot" JSONB;
ALTER TABLE "RestaurantUser" DROP CONSTRAINT "RestaurantUser_permissions_check",
 ADD CHECK (permissions <@ ARRAY['WAITER','CASHIER','KITCHEN','INVENTORY','PROCUREMENT','RESERVATIONS','HR','SCHEDULING','TIMEKEEPING','PAY_PREPARE','PAY_APPROVE','SELF','FINANCE_PREPARE','FINANCE_APPROVE','FINANCE_REPORT','TAX_ADMIN']);

CREATE TABLE "OffSettlement" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "OffSettlement_restaurantId_id_key" ON "OffSettlement"("restaurantId", "id");
CREATE UNIQUE INDEX "OffSettlement_restaurantId_requestId_key" ON "OffSettlement"("restaurantId", "requestId");
CREATE UNIQUE INDEX "OffSettlement_restaurantId_reference_key" ON "OffSettlement"("restaurantId", "reference");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "OffSettlement" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "BookAccount" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "parentId" TEXT,
  "active" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BookAccount_restaurantId_id_key" ON "BookAccount"("restaurantId", "id");
CREATE UNIQUE INDEX "BookAccount_restaurantId_code_key" ON "BookAccount"("restaurantId", "code");
CREATE INDEX "BookAccount_restaurantId_category_active_idx" ON "BookAccount"("restaurantId", "category", "active");

CREATE TABLE "BookPeriod" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "fromDay" TEXT NOT NULL,
  "thruDay" TEXT NOT NULL,
  "zone" TEXT NOT NULL,
  "adjustment" BOOLEAN NOT NULL,
  "state" TEXT NOT NULL,
  "reviewerId" TEXT,
  "closedAt" TIMESTAMP(3),
  "evidence" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BookPeriod_restaurantId_id_key" ON "BookPeriod"("restaurantId", "id");
CREATE UNIQUE INDEX "BookPeriod_restaurantId_fromDay_adjustment_key" ON "BookPeriod"("restaurantId", "fromDay", "adjustment");
CREATE INDEX "BookPeriod_restaurantId_thruDay_state_idx" ON "BookPeriod"("restaurantId", "thruDay", "state");

CREATE TABLE "BookRule" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "effective" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "state" TEXT NOT NULL,
  "reviewerId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "evidence" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BookRule_restaurantId_id_key" ON "BookRule"("restaurantId", "id");
CREATE INDEX "BookRule_restaurantId_kind_effective_state_idx" ON "BookRule"("restaurantId", "kind", "effective", "state");

CREATE TABLE "BookEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "currency" TEXT,
  "data" JSONB NOT NULL,
  "seq" SERIAL NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BookEvent_restaurantId_id_key" ON "BookEvent"("restaurantId", "id");
CREATE UNIQUE INDEX "BookEvent_restaurantId_kind_recordId_key" ON "BookEvent"("restaurantId", "kind", "recordId");
CREATE INDEX "BookEvent_restaurantId_day_seq_idx" ON "BookEvent"("restaurantId", "day", "seq");
CREATE INDEX "BookEvent_restaurantId_kind_seq_idx" ON "BookEvent"("restaurantId", "kind", "seq");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "BookEvent" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "BookJournal" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "periodId" TEXT NOT NULL,
  "eventId" TEXT,
  "linkId" TEXT,
  "day" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "reviewerId" TEXT,
  "postedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BookJournal_restaurantId_id_key" ON "BookJournal"("restaurantId", "id");
CREATE INDEX "BookJournal_restaurantId_day_currency_state_idx" ON "BookJournal"("restaurantId", "day", "currency", "state");
CREATE INDEX "BookJournal_restaurantId_linkId_kind_idx" ON "BookJournal"("restaurantId", "linkId", "kind");
CREATE INDEX "BookJournal_restaurantId_periodId_state_idx" ON "BookJournal"("restaurantId", "periodId", "state");
CREATE INDEX "BookJournal_restaurantId_kind_reference_idx" ON "BookJournal"("restaurantId", "kind", "reference");
CREATE INDEX "BookJournal_restaurantId_eventId_idx" ON "BookJournal"("restaurantId", "eventId");
CREATE INDEX "BookJournal_restaurantId_sourceKey_idx" ON "BookJournal"("restaurantId", "sourceKey");

CREATE TABLE "BookLine" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "journalId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "debit" DECIMAL(18,0) NOT NULL,
  "credit" DECIMAL(18,0) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BookLine_restaurantId_id_key" ON "BookLine"("restaurantId", "id");
CREATE INDEX "BookLine_restaurantId_journalId_idx" ON "BookLine"("restaurantId", "journalId");
CREATE INDEX "BookLine_restaurantId_accountId_journalId_idx" ON "BookLine"("restaurantId", "accountId", "journalId");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "BookLine" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "StockValue" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "journalId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "before" DECIMAL(18,0) NOT NULL,
  "after" DECIMAL(18,0) NOT NULL,
  "value" DECIMAL(18,0) NOT NULL,
  "change" DECIMAL(18,0) NOT NULL,
  "prior" DECIMAL(18,0) NOT NULL,
  "currency" TEXT NOT NULL,
  "seq" SERIAL NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "StockValue_restaurantId_id_key" ON "StockValue"("restaurantId", "id");
CREATE UNIQUE INDEX "StockValue_restaurantId_journalId_key" ON "StockValue"("restaurantId", "journalId");
CREATE INDEX "StockValue_restaurantId_itemId_seq_idx" ON "StockValue"("restaurantId", "itemId", "seq");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "StockValue" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "BankRow" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "amount" DECIMAL(18,0) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BankRow_restaurantId_id_key" ON "BankRow"("restaurantId", "id");
CREATE UNIQUE INDEX "BankRow_restaurantId_reference_currency_key" ON "BankRow"("restaurantId", "reference", "currency");
CREATE INDEX "BankRow_restaurantId_day_currency_idx" ON "BankRow"("restaurantId", "day", "currency");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "BankRow" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "BankMatch" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "bankId" TEXT NOT NULL,
  "journalId" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "reviewerId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "evidence" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BankMatch_restaurantId_id_key" ON "BankMatch"("restaurantId", "id");
CREATE INDEX "BankMatch_restaurantId_bankId_state_idx" ON "BankMatch"("restaurantId", "bankId", "state");
CREATE INDEX "BankMatch_restaurantId_journalId_state_idx" ON "BankMatch"("restaurantId", "journalId", "state");

CREATE TABLE "TaxDocument" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "journalId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "TaxDocument_restaurantId_id_key" ON "TaxDocument"("restaurantId", "id");
CREATE UNIQUE INDEX "TaxDocument_restaurantId_number_key" ON "TaxDocument"("restaurantId", "number");
CREATE UNIQUE INDEX "TaxDocument_restaurantId_journalId_key" ON "TaxDocument"("restaurantId", "journalId");
CREATE INDEX "TaxDocument_restaurantId_day_currency_idx" ON "TaxDocument"("restaurantId", "day", "currency");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "TaxDocument" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "FinanceAudit" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "FinanceAudit_restaurantId_id_key" ON "FinanceAudit"("restaurantId", "id");
CREATE INDEX "FinanceAudit_restaurantId_subject_createdAt_idx" ON "FinanceAudit"("restaurantId", "subject", "createdAt");
CREATE TRIGGER preserve_finance BEFORE UPDATE OR DELETE ON "FinanceAudit" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

ALTER TABLE "OffSettlement" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "OffSettlement" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "OffSettlement" ADD FOREIGN KEY ("restaurantId", "requestId") REFERENCES "WorkforceRequest"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookAccount" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BookAccount" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookAccount" ADD FOREIGN KEY ("restaurantId", "parentId") REFERENCES "BookAccount"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookPeriod" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BookPeriod" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookPeriod" ADD FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookRule" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BookRule" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookRule" ADD FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookEvent" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BookJournal" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BookJournal" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookJournal" ADD FOREIGN KEY ("restaurantId", "periodId") REFERENCES "BookPeriod"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookJournal" ADD FOREIGN KEY ("restaurantId", "eventId") REFERENCES "BookEvent"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookJournal" ADD FOREIGN KEY ("restaurantId", "linkId") REFERENCES "BookJournal"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookJournal" ADD FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookLine" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BookLine" ADD FOREIGN KEY ("restaurantId", "journalId") REFERENCES "BookJournal"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BookLine" ADD FOREIGN KEY ("restaurantId", "accountId") REFERENCES "BookAccount"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "StockValue" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "StockValue" ADD FOREIGN KEY ("restaurantId", "journalId") REFERENCES "BookJournal"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "StockValue" ADD FOREIGN KEY ("restaurantId", "itemId") REFERENCES "InventoryItem"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BankRow" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BankRow" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BankMatch" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "BankMatch" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BankMatch" ADD FOREIGN KEY ("restaurantId", "bankId") REFERENCES "BankRow"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BankMatch" ADD FOREIGN KEY ("restaurantId", "journalId") REFERENCES "BookJournal"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "BankMatch" ADD FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "TaxDocument" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "TaxDocument" ADD FOREIGN KEY ("restaurantId", "journalId") REFERENCES "BookJournal"("restaurantId", id) ON DELETE RESTRICT;
ALTER TABLE "FinanceAudit" ADD FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceAudit" ADD FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX journal_event ON "BookJournal" ("restaurantId","eventId") WHERE state<>'REJECTED';
CREATE INDEX stock_source_order ON "BookEvent" ("restaurantId",(data->>'item'),seq) WHERE kind='STOCK';
CREATE INDEX journal_order ON "BookJournal" ("restaurantId",kind,(snapshot#>>'{meta,orderId}')) WHERE state='POSTED';
CREATE INDEX journal_request ON "BookJournal" ("restaurantId",kind,(snapshot#>>'{meta,request}')) WHERE state='POSTED';
CREATE UNIQUE INDEX journal_source ON "BookJournal" ("restaurantId","sourceKey") WHERE state<>'REJECTED';
CREATE UNIQUE INDEX book_rule_version ON "BookRule" ("restaurantId",kind,effective) WHERE state='APPROVED' AND kind IN ('BOOK','TAX');
CREATE UNIQUE INDEX one_cutover ON "BookRule" ("restaurantId") WHERE kind='BOOK' AND state='APPROVED';
CREATE UNIQUE INDEX bank_match_once ON "BankMatch" ("restaurantId","bankId") WHERE state<>'REJECTED';
CREATE UNIQUE INDEX bank_journal_once ON "BankMatch" ("restaurantId","journalId") WHERE state<>'REJECTED';
CREATE INDEX payroll_batch ON "Timesheet" ("restaurantId",month,"employeeId",revision DESC);
CREATE INDEX request_batch ON "WorkforceRequest" ("restaurantId",day,state,"employeeId");
CREATE INDEX time_batch ON "WorkInterval" ("restaurantId",day,"employeeId");
ALTER TABLE "BookAccount" ADD CHECK(category IN ('ASSET','LIABILITY','EQUITY','REVENUE','COST','EXPENSE'));
ALTER TABLE "BookLine" ADD CHECK((debit>0 AND credit=0) OR (debit=0 AND credit>0));
ALTER TABLE "BookJournal" ADD CHECK(state IN ('DRAFT','REVIEW','REJECTED','POSTED') AND currency ~ '^[A-Z]{3}$'
 AND "reviewerId"<>"actorId" AND (state<>'POSTED' OR ("postedAt" IS NOT NULL AND "reviewerId" IS NOT NULL)));
ALTER TABLE "BookPeriod" ADD CHECK("fromDay"<="thruDay" AND state IN ('OPEN','REVIEW','CLOSED') AND "actorId"<>"reviewerId");
ALTER TABLE "BankMatch" ADD CHECK ("actorId"<>"reviewerId");
ALTER TABLE "BookRule" ADD CHECK ("actorId"<>"reviewerId");
ALTER TABLE "StockValue" ADD CHECK ("after">=0 AND "before">=0 AND value>=0 AND prior+change=value);
CREATE FUNCTION book_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "BookPeriod"%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable accounting record'; END IF;
 IF TG_TABLE_NAME='BookLine' THEN
   IF (SELECT state FROM "BookJournal" WHERE id=NEW."journalId" AND "restaurantId"=NEW."restaurantId" FOR UPDATE)<>'DRAFT'
     THEN RAISE EXCEPTION 'immutable journal lines'; END IF;
 ELSIF TG_TABLE_NAME='BookJournal' THEN
   IF TG_OP='INSERT' AND NEW.state<>'DRAFT' THEN RAISE EXCEPTION 'draft required'; END IF;
   IF TG_OP='UPDATE' AND (OLD.state IN ('POSTED','REJECTED') OR
      (to_jsonb(OLD)-ARRAY['state','reviewerId','postedAt'])<>(to_jsonb(NEW)-ARRAY['state','reviewerId','postedAt'])
      OR (OLD.state='DRAFT' AND NEW.state NOT IN ('REVIEW','REJECTED')) OR (OLD.state='REVIEW' AND NEW.state NOT IN ('POSTED','REJECTED')))
      THEN RAISE EXCEPTION 'immutable journal'; END IF;
   SELECT * INTO STRICT p FROM "BookPeriod" WHERE id=NEW."periodId" AND "restaurantId"=NEW."restaurantId" FOR SHARE;
   IF p.state<>'OPEN' OR NEW.day NOT BETWEEN p."fromDay" AND p."thruDay" THEN RAISE EXCEPTION 'closed period'; END IF;
   IF NEW.state IN ('POSTED','REVIEW') AND NOT EXISTS (
     SELECT 1 FROM "BookLine" l JOIN "BookAccount" a ON a.id=l."accountId" AND a."restaurantId"=l."restaurantId"
     WHERE l."journalId"=NEW.id AND l."restaurantId"=NEW."restaurantId"
     HAVING count(*)>=2 AND sum(l.debit)=sum(l.credit) AND bool_and(a.active) AND count(distinct a.code)>=2
     AND jsonb_agg(jsonb_build_object('code',a.code,'debit',l.debit::text,'credit',l.credit::text) ORDER BY a.code,l.debit,l.credit)
     = (SELECT jsonb_agg(v ORDER BY v->>'code',(v->>'debit')::numeric,(v->>'credit')::numeric)
        FROM jsonb_array_elements(NEW.snapshot->'lines') v))
     THEN RAISE EXCEPTION 'unbalanced or inactive accounts'; END IF;
 ELSIF TG_TABLE_NAME='BookPeriod' THEN
   IF OLD.state='CLOSED' OR (to_jsonb(OLD)-ARRAY['state','reviewerId','closedAt','evidence'])<>(to_jsonb(NEW)-ARRAY['state','reviewerId','closedAt','evidence'])
      OR (OLD.state='OPEN' AND NEW.state<>'REVIEW') OR (NEW.state='CLOSED' AND (NEW."reviewerId" IS NULL OR NEW."closedAt" IS NULL))
     THEN RAISE EXCEPTION 'immutable period'; END IF;
 ELSIF OLD.state<>'PENDING' OR NEW.state NOT IN ('APPROVED','REJECTED') OR NEW."reviewerId" IS NULL
   OR to_jsonb(OLD)-ARRAY['state','reviewerId','reviewedAt']<>to_jsonb(NEW)-ARRAY['state','reviewerId','reviewedAt']
   THEN RAISE EXCEPTION 'immutable approval'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER line_check BEFORE INSERT ON "BookLine" FOR EACH ROW EXECUTE FUNCTION book_guard();
CREATE TRIGGER journal_check BEFORE INSERT OR UPDATE OR DELETE ON "BookJournal" FOR EACH ROW EXECUTE FUNCTION book_guard();
CREATE FUNCTION guard_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR NOT OLD.active OR NEW.active OR to_jsonb(OLD)-'active'<>to_jsonb(NEW)-'active'
 THEN RAISE EXCEPTION 'Immutable account definition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_check BEFORE UPDATE OR DELETE ON "BookAccount" FOR EACH ROW EXECUTE FUNCTION guard_account();
CREATE TRIGGER period_check BEFORE UPDATE OR DELETE ON "BookPeriod" FOR EACH ROW EXECUTE FUNCTION book_guard();
CREATE TRIGGER rule_check BEFORE UPDATE OR DELETE ON "BookRule" FOR EACH ROW EXECUTE FUNCTION book_guard();
CREATE TRIGGER match_check BEFORE UPDATE OR DELETE ON "BankMatch" FOR EACH ROW EXECUTE FUNCTION book_guard();

-- Capture eligible changes only after cutover. No commercial payment or subscription tables.
CREATE FUNCTION capture_restaurant_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 r text:=NEW."restaurantId"; k text; z text; cur text; original text:=NEW.id; d jsonb:='{}'; local_day text;
BEGIN
 IF r='demo-restaurant' THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('book:'||r,0));
 SELECT data->>'zone' INTO z FROM "BookRule" WHERE "restaurantId"=r AND kind='BOOK' AND state='APPROVED';
 IF z IS NULL THEN RETURN NEW; END IF;
 local_day:=to_char(clock_timestamp() AT TIME ZONE z,'YYYY-MM-DD');
 CASE TG_TABLE_NAME
 WHEN 'Order' THEN
   IF NEW.status<>'COMPLETED' THEN RETURN NEW; END IF;
   IF TG_OP='UPDATE' AND OLD.status='COMPLETED' THEN RETURN NEW; END IF;
   k:='SALE'; cur:=NEW.currency;
   d:=jsonb_build_object('amount',NEW."totalMinor"::text,'tax',NEW."taxSnapshot",'channel',NEW."orderSource",
     'orderId',NEW.id,'reference',NEW.reference,'start',NEW."startedAt",'ready',NEW."readyAt");
 WHEN 'CashShift' THEN
   IF TG_OP='INSERT' THEN k:='FLOAT';
   ELSIF NEW.state='APPROVED' AND OLD.state<>'APPROVED' THEN k:='CLOSE_DRAWER';
   ELSE RETURN NEW; END IF;
   cur:=NEW.currency; d:=jsonb_build_object('opening',NEW.opening::text,'expected',NEW.expected::text,'counted',NEW.counted::text,'shiftId',NEW.id);
 WHEN 'ServiceEvent' THEN
   IF NEW.kind NOT IN ('COLLECT','IN','OUT','REVERSAL','ACKNOWLEDGE') THEN RETURN NEW; END IF;
   k:=NEW.kind; cur:=NEW.currency;
   d:=jsonb_build_object('amount',coalesce(NEW."amountMinor",abs(NEW."deltaMinor"))::text,'method',NEW.method,'orderId',NEW."orderId",
    'shiftId',NEW."shiftId",'original',NEW."originalId",'caseId',NEW."requestId");
 WHEN 'InventoryMovement' THEN
   k:='STOCK';
   SELECT currency INTO cur FROM "RestaurantProfile" WHERE "restaurantId"=r;
   d:=jsonb_build_object('item',NEW."itemId",'before',NEW."beforeMicros"::text,'after',NEW."afterMicros"::text,
     'orderId',NEW."orderId",'operation',NEW.disposition,'quantity',NEW."quantityMicros"::text);
   IF NEW.disposition='RECEIPT' THEN
     SELECT d||jsonb_build_object('request',g."requestId",'uom',l.unit,'unit',l."unitMinor"::text,'receipt',g.id),p.currency INTO d,cur
     FROM "GoodsReceipt" g JOIN "PurchaseRequestLine" l ON l."restaurantId"=r AND l.id=g."lineId" AND l."inventoryItemId"=NEW."itemId"
     JOIN "PurchaseRequest" p ON p."restaurantId"=r AND p.id=g."requestId" WHERE g."restaurantId"=r AND g.id=NEW.reason;
   END IF;
 WHEN 'PurchaseInvoice' THEN
   IF TG_OP='UPDATE' AND OLD.status=NEW.status THEN RETURN NEW; END IF;
   IF NEW.status='RECORDED' THEN k:='INVOICE';
   ELSIF TG_OP='UPDATE' AND OLD.status='RECORDED' AND NEW.status='VOID' THEN k:='VOID_INVOICE';
   ELSE RETURN NEW; END IF;
   cur:=NEW.currency; d:=jsonb_build_object('request',NEW."purchaseRequestId",'subtotal',NEW.subtotal::text,'amount',NEW."totalAmount"::text,
      'tax',NEW."taxAmount"::text,'due',NEW."dueDate",'supplier',NEW."supplierId",'invoice',NEW.id);
 WHEN 'PurchaseInvoicePayment' THEN
   IF TG_OP='UPDATE' AND OLD.status=NEW.status THEN RETURN NEW; END IF;
   IF NEW.status='RECORDED' THEN k:='VENDOR_PAYMENT';
   ELSIF TG_OP='UPDATE' AND OLD.status='RECORDED' AND NEW.status='VOID' THEN k:='VOID_PAYMENT';
   ELSE RETURN NEW; END IF;
   cur:=NEW.currency; d:=jsonb_build_object('amount',NEW.amount::text,'invoice',NEW."purchaseInvoiceId",'method',NEW.method);
 WHEN 'PayLine' THEN
   k:='PAY';cur:=NEW.currency; d:=jsonb_build_object('month',NEW.month,'department',NEW.snapshot->'employee'->>'department',
     'pay',NEW.snapshot->'amounts','run',NEW."runId",'sheet',NEW.snapshot->'sheet');
 WHEN 'Disbursement' THEN
   k:='PAY_SETTLED';
   SELECT currency,jsonb_build_object('amount',net::text,'original',id) INTO cur,d FROM "PayLine" WHERE "restaurantId"=r AND id=NEW."lineId";
 WHEN 'WorkforceRequest' THEN
   IF NEW.kind NOT IN ('OFF_CREDIT','OFF_DEBIT','OFF_COMPENSATION') OR NEW.state<>'APPROVED' THEN RETURN NEW; END IF;
   k:='OFF';cur:=NEW.payload->>'currency';d:=NEW.payload||jsonb_build_object('operation',NEW.kind);
 WHEN 'OffSettlement' THEN
   k:='OFF_SETTLED';
   SELECT payload->>'currency',payload||jsonb_build_object('operation',kind,'original',id) INTO cur,d FROM "WorkforceRequest" WHERE "restaurantId"=r AND id=NEW."requestId";
 END CASE;
 INSERT INTO "BookEvent"(id,"restaurantId",kind,"recordId",day,currency,data)
 VALUES(gen_random_uuid()::text,r,k,original,local_day,cur,coalesce(d,'{}'::jsonb));
 RETURN NEW;
END $$;
CREATE TRIGGER capture_book AFTER INSERT OR UPDATE OF status ON "Order" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT OR UPDATE OF state ON "CashShift" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT ON "ServiceEvent" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT OR UPDATE OF status ON "PurchaseInvoice" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT OR UPDATE OF status ON "PurchaseInvoicePayment" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT ON "PayLine" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT ON "Disbursement" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER UPDATE ON "WorkforceRequest" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();
CREATE TRIGGER capture_book AFTER INSERT ON "OffSettlement" FOR EACH ROW EXECUTE FUNCTION capture_restaurant_event();

-- Catalog capability only. Existing packages, terms, grants and preferences stay unchanged.
DO $$
BEGIN
 UPDATE "CommercialModule" SET availability='AVAILABLE',dependencies=ARRAY['WEBSITE'],description='Approved tax policies, restaurant documents and reporting.' WHERE key='TAX_REPORTS' AND availability='PLANNED';
 IF NOT FOUND THEN RAISE EXCEPTION 'Inspect tax catalog before upgrade'; END IF;
END $$;
