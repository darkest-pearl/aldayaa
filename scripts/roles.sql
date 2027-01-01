-- Install after migrations and after bootstrap-roles.sql on a dedicated cluster.
BEGIN;
GRANT USAGE ON SCHEMA public TO ald_web,ald_billing,ald_delivery,ald_monitor,ald_notice,ald_agent,ald_connector,ald_backup;
GRANT USAGE,CREATE ON SCHEMA public TO ald_schema;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ald_web,ald_delivery,ald_billing,ald_monitor,ald_notice,ald_agent,ald_connector,ald_backup;
GRANT SELECT ON ops_live TO ald_web;
GRANT SELECT, INSERT, UPDATE(state,reviewer,reviewed) ON "OpsEntry" TO ald_web;
GRANT SELECT, INSERT, UPDATE(enabled,revision) ON "OpsAssignment" TO ald_web;
GRANT SELECT, INSERT ON "OpsReview" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "IntegrationGate","DataFeed" TO ald_web;
GRANT SELECT, INSERT, UPDATE(state,cursor,tries,due,records,facts) ON "SyncBatch" TO ald_web;
GRANT SELECT, INSERT ON "IntegrationLog" TO ald_web;
GRANT EXECUTE ON FUNCTION integration_epoch("DataFeed"),stock_match(text,jsonb) TO ald_web;
GRANT SELECT,INSERT,UPDATE(state) ON "ServiceOffer" TO ald_web;
GRANT SELECT ON "ServiceOffer" TO ald_billing;
GRANT SELECT,UPDATE(state) ON "ServicePass" TO ald_web,ald_billing;
GRANT INSERT ON "ServicePass" TO ald_billing;
GRANT EXECUTE ON FUNCTION market_manual(text,text,text,timestamptz,timestamptz,text,text),market_live(text) TO ald_web;
GRANT SELECT ON "AgentDefinition","AgentTask","AgentAction","AgentControl","AgentAudit","AgentInstance" TO ald_web;
GRANT INSERT ON "AgentControl","AgentInstance","AgentAudit" TO ald_web;
GRANT UPDATE ON "AgentControl","AgentInstance" TO ald_web;
GRANT UPDATE(state,finished,lease,expires,failure) ON "AgentTask" TO ald_web;
GRANT UPDATE(state,reviewer,decided,note,closed) ON "AgentAction" TO ald_web;
GRANT SELECT,INSERT ON "PeopleRecord","Applicant" TO ald_web;
GRANT SELECT ON people_latest TO ald_web;
GRANT UPDATE(state,"actorId","interviewAt","hiredBy","hiredAt",revision,"updatedAt"),DELETE ON "Applicant" TO ald_web;
GRANT SELECT, INSERT ON "GuestWork","GuestChange","GuestFrequency" TO ald_web;
GRANT UPDATE(state,revision,"assignedId",data,"updatedAt"),DELETE ON "GuestWork" TO ald_web;
GRANT UPDATE(until),DELETE ON "GuestFrequency" TO ald_web;
GRANT SELECT,INSERT ON "CoordinationGate","GuideRevision","ManagerPlan","ManagerStep" TO ald_web;
GRANT UPDATE ON "CoordinationGate" TO ald_web;
GRANT UPDATE(state,reviewer) ON "GuideRevision" TO ald_web;
GRANT UPDATE(decision,"decidedBy","usageId",insight) ON "ManagerPlan" TO ald_web;
GRANT EXECUTE ON FUNCTION manager_current(text),manager_verify(text),manager_stop(text,text) TO ald_web;
GRANT EXECUTE ON FUNCTION agent_guest_refresh(text,text) TO ald_web;
GRANT EXECUTE ON FUNCTION agent_people_refresh(text) TO ald_web;
GRANT EXECUTE ON FUNCTION agent_finance_refresh(text) TO ald_web;
GRANT EXECUTE ON FUNCTION agent_allowed(text),agent_current("AgentTask"),agent_enqueue(text,text,text),agent_stock("AgentInstance") TO ald_web;
GRANT EXECUTE ON FUNCTION feed_claim(),feed_finish(text,text,int,jsonb) TO ald_connector;
GRANT EXECUTE ON FUNCTION feed_fence() TO ald_web;
GRANT EXECUTE ON FUNCTION agent_tick(),agent_claim(),agent_run(text,text) TO ald_agent;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ald_backup;
REVOKE ALL ON "TenantIntegrityCounts" FROM ald_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ald_backup;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO ald_web;
GRANT SELECT ON "OperationalHealth" TO ald_monitor,ald_web;
GRANT SELECT,UPDATE ON "DeliveryJob" TO ald_delivery;
GRANT SELECT(digest,purpose,recipient,"usedAt","revokedAt","expiresAt") ON "CommercialInvite","SecurityTicket" TO ald_delivery;
GRANT EXECUTE ON FUNCTION public.expire_notices() TO ald_notice;
GRANT EXECUTE ON FUNCTION public.expire_operational_rows() TO ald_delivery;

GRANT DELETE ON "Order","OrderItem","Reservation" TO ald_web;
GRANT SELECT,INSERT,UPDATE,DELETE ON "MenuCategory","MenuItem","GalleryCategory","Photo",
 "RestaurantMedia","MenuItemIngredient","AdminUser" TO ald_web;
GRANT SELECT,INSERT,UPDATE ON "RestaurantTable","PurchaseRequestLine","PurchaseInvoiceLine","Announcement","Reservation","Order","OrderItem","Restaurant","RestaurantUser","RestaurantSettings",
 "RestaurantProfile","InventoryItem","Supplier","PurchaseRequest","PurchaseInvoice","PurchaseInvoicePayment",
 "GatewayLead","RequestLimit","CommercialModule","CommercialPackage","PackageVersion","ModuleGrant",
 "CommercialCustomer","Quotation","CommercialInvite","CommercialSession","Onboarding","SecurityTicket","DeliveryJob",
 "PlatformVersion","CheckoutIntent","PaymentAttempt","RefundRequest","PaymentProviderEvent","BillingException",
 "RenewalSetup","TenantDomain" TO ald_web;
GRANT SELECT,INSERT,UPDATE ON "TableSession" TO ald_web;
GRANT SELECT,INSERT ON "ServiceEvent","OperationalNotice" TO ald_web;
GRANT SELECT,INSERT ON "NoticeConsent","GoodsReceipt" TO ald_web;
GRANT SELECT,INSERT,UPDATE ON "CashShift" TO ald_web;
GRANT SELECT ON "NetCollection" TO ald_web;
GRANT UPDATE(state,attempts,"nextAttempt",lease,"leaseUntil","lastCode","deliveredAt","finishedAt") ON "OperationalNotice" TO ald_web,ald_notice;
GRANT SELECT ON "OperationalNotice","NoticeConsent","CommercialModule" TO ald_notice;
GRANT SELECT(id,slug,status) ON "Restaurant" TO ald_notice;
GRANT SELECT("restaurantId","enabledFeatures") ON "RestaurantProfile" TO ald_notice;
GRANT SELECT(id,"restaurantId","noticePolicy") ON "RestaurantSettings" TO ald_notice;
GRANT SELECT("restaurantId","moduleKey",source,state,"startsAt","expiresAt") ON "ModuleGrant" TO ald_notice;
GRANT SELECT(id,merchant,"databaseName") ON "PaymentSandbox" TO ald_notice;
GRANT SELECT(id,"restaurantId",status,phone,"notifyWhenReady","orderSource") ON "Order" TO ald_notice;
GRANT SELECT(id,"restaurantId",status,phone,consent,date,version) ON "Reservation" TO ald_notice;
GRANT SELECT,INSERT ON "OrderRecipeConsumption","RestaurantAuditLog","InventoryMovement","CommercialAudit",
 "QuoteRevision","Agreement","Activation","SubscriptionRevision","SubscriptionEvent" TO ald_web;
GRANT SELECT,UPDATE ON "Subscription","RenewalCollection" TO ald_web;
GRANT SELECT ON "PaymentSandbox","RefundRecord","ServicePeriod","PaidActivation","RenewalCapture",
 "RenewalPeriod","BillingHold","PaymentBarrier","SettlementObservation","VerifiedPayment" TO ald_web;
GRANT UPDATE(id) ON "VerifiedPayment" TO ald_web;

GRANT SELECT ON "PaymentSandbox","Agreement","QuoteRevision","Quotation","CommercialCustomer","Onboarding",
 "Activation","PlatformVersion","CommercialModule","PackageVersion","CheckoutIntent","RestaurantSettings","GatewayLead" TO ald_billing;
GRANT UPDATE(id) ON "GatewayLead" TO ald_billing;
GRANT SELECT(id,"restaurantId",email,role,"isActive"),UPDATE("isActive","updatedAt") ON "RestaurantUser" TO ald_billing;
GRANT SELECT,UPDATE(status,"updatedAt") ON "Restaurant" TO ald_billing;
GRANT SELECT,UPDATE("enabledFeatures","updatedAt") ON "RestaurantProfile" TO ald_billing;
GRANT SELECT,UPDATE ON "RenewalSetup","PaymentAttempt","PaymentProviderEvent","RefundRequest" TO ald_billing;
GRANT SELECT,INSERT,UPDATE ON "Subscription","RenewalCollection","ModuleGrant","BillingException" TO ald_billing;
GRANT SELECT,INSERT ON "PaymentBarrier","VerifiedPayment","RefundRecord","ServicePeriod","PaidActivation",
 "RenewalCapture","RenewalPeriod","BillingHold","SettlementObservation","SubscriptionRevision","SubscriptionEvent",
 "CommercialAudit" TO ald_billing;
GRANT UPDATE(id) ON "VerifiedPayment" TO ald_billing;
GRANT SELECT, INSERT, UPDATE ON "Employee" TO ald_web;
GRANT SELECT, INSERT ON "ShiftTemplate" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "WorkShift" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "WorkInterval" TO ald_web;
GRANT SELECT, INSERT ON "AttendanceEvent" TO ald_web;
GRANT SELECT, INSERT ON "LeavePolicy" TO ald_web;
GRANT SELECT, INSERT ON "Compensation" TO ald_web;
GRANT SELECT, INSERT ON "PayrollPolicy" TO ald_web;
GRANT SELECT, INSERT ON "Timesheet" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "PayrollRun" TO ald_web;
GRANT SELECT, INSERT ON "PayLine" TO ald_web;
GRANT SELECT, INSERT ON "Disbursement" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "WorkforceRequest" TO ald_web;
GRANT SELECT, INSERT ON "WorkforceEvent" TO ald_web;
GRANT SELECT, INSERT ON "OffSettlement" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "BookAccount" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "BookPeriod" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "BookRule" TO ald_web;
GRANT SELECT, INSERT ON "BookEvent" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "BookJournal" TO ald_web;
GRANT SELECT, INSERT ON "BookLine" TO ald_web;
GRANT SELECT, INSERT ON "StockValue" TO ald_web;
GRANT SELECT, INSERT ON "BankRow" TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "BankMatch" TO ald_web;
GRANT SELECT, INSERT ON "TaxDocument" TO ald_web;
GRANT SELECT,INSERT,UPDATE(state,number,reviewed,"reviewerId") ON "FiscalRecord" TO ald_web;
GRANT SELECT,INSERT ON "StewardRecord" TO ald_web;
GRANT SELECT,INSERT,UPDATE ON "FeedSchedule" TO ald_web;
GRANT EXECUTE ON FUNCTION fiscal_balances(text,text,text),plan_actuals(text,text,text),plan_commitments(text,text),ar_integrity(text,text,text) TO ald_web;
GRANT SELECT, INSERT, UPDATE ON "AssistantSetting","AssistantUsage" TO ald_web;
GRANT SELECT, INSERT ON "AssistantAudit" TO ald_web;
GRANT SELECT, INSERT ON "FinanceAudit" TO ald_web;
COMMIT;
