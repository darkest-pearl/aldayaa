-- Additive to Batch 85. Existing accounts keep their exact permissions.
ALTER TABLE "RestaurantUser" DROP CONSTRAINT "RestaurantUser_permissions_check",
 ADD CHECK (permissions <@ ARRAY['WAITER','CASHIER','KITCHEN','INVENTORY','PROCUREMENT','RESERVATIONS','HR','SCHEDULING','TIMEKEEPING','PAY_PREPARE','PAY_APPROVE','SELF']);

CREATE TABLE "Employee" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "number" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "contact" TEXT NOT NULL,
  "position" TEXT NOT NULL,
  "department" TEXT NOT NULL,
  "startDate" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "endDate" TEXT,
  "managerId" TEXT,
  "accountId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "accountId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "Employee_restaurantId_id_key" ON "Employee"("restaurantId", "id");
CREATE UNIQUE INDEX "Employee_restaurantId_number_key" ON "Employee"("restaurantId", "number");
CREATE UNIQUE INDEX "Employee_restaurantId_accountId_key" ON "Employee"("restaurantId", "accountId");
CREATE INDEX "Employee_restaurantId_status_name_idx" ON "Employee"("restaurantId", "status", "name");

CREATE TABLE "ShiftTemplate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "start" TEXT NOT NULL,
  "end" TEXT NOT NULL,
  "minutes" INTEGER NOT NULL,
  "rest" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "ShiftTemplate_restaurantId_id_key" ON "ShiftTemplate"("restaurantId", "id");
CREATE UNIQUE INDEX "ShiftTemplate_restaurantId_name_key" ON "ShiftTemplate"("restaurantId", "name");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "ShiftTemplate" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "WorkShift" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "zone" TEXT NOT NULL,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3) NOT NULL,
  "state" TEXT NOT NULL,
  "override" TEXT,
  "previousId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "templateId") REFERENCES "ShiftTemplate"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "WorkShift_restaurantId_id_key" ON "WorkShift"("restaurantId", "id");
CREATE INDEX "WorkShift_restaurantId_employeeId_day_idx" ON "WorkShift"("restaurantId", "employeeId", "day");
CREATE UNIQUE INDEX "WorkShift_restaurantId_previousId_key" ON "WorkShift"("restaurantId", "previousId");

CREATE TABLE "WorkInterval" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "zone" TEXT NOT NULL,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3),
  "pausedAt" TIMESTAMP(3),
  "seconds" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "source" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "WorkInterval_restaurantId_id_key" ON "WorkInterval"("restaurantId", "id");
CREATE INDEX "WorkInterval_restaurantId_employeeId_day_idx" ON "WorkInterval"("restaurantId", "employeeId", "day");

CREATE TABLE "AttendanceEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "intervalId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL,
  "source" TEXT NOT NULL,
  "reason" TEXT,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "intervalId") REFERENCES "WorkInterval"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "AttendanceEvent_restaurantId_id_key" ON "AttendanceEvent"("restaurantId", "id");
CREATE INDEX "AttendanceEvent_restaurantId_employeeId_at_idx" ON "AttendanceEvent"("restaurantId", "employeeId", "at");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "AttendanceEvent" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "LeavePolicy" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "effective" TEXT NOT NULL,
  "paid" BOOLEAN NOT NULL,
  "partial" BOOLEAN NOT NULL,
  "minutes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "LeavePolicy_restaurantId_id_key" ON "LeavePolicy"("restaurantId", "id");
CREATE UNIQUE INDEX "LeavePolicy_restaurantId_category_effective_key" ON "LeavePolicy"("restaurantId", "category", "effective");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "LeavePolicy" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "Compensation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "effective" TEXT NOT NULL,
  "basis" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "rate" DECIMAL(15,0) NOT NULL,
  "allowance" DECIMAL(15,0) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "Compensation_restaurantId_id_key" ON "Compensation"("restaurantId", "id");
CREATE UNIQUE INDEX "Compensation_restaurantId_employeeId_effective_key" ON "Compensation"("restaurantId", "employeeId", "effective");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "Compensation" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "PayrollPolicy" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "effective" TEXT NOT NULL,
  "rounding" TEXT NOT NULL,
  "proration" TEXT NOT NULL,
  "overtimeBps" INTEGER NOT NULL,
  "monthlyHours" INTEGER NOT NULL,
  "unpaid" TEXT NOT NULL,
  "retentionMonths" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "PayrollPolicy_restaurantId_id_key" ON "PayrollPolicy"("restaurantId", "id");
CREATE UNIQUE INDEX "PayrollPolicy_restaurantId_effective_key" ON "PayrollPolicy"("restaurantId", "effective");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "PayrollPolicy" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "Timesheet" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "payable" INTEGER NOT NULL,
  "overtime" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "Timesheet_restaurantId_id_key" ON "Timesheet"("restaurantId", "id");
CREATE UNIQUE INDEX "Timesheet_restaurantId_employeeId_month_revision_key" ON "Timesheet"("restaurantId", "employeeId", "month", "revision");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "Timesheet" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "PayrollRun" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "reviewerId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "finalizedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "PayrollRun_restaurantId_id_key" ON "PayrollRun"("restaurantId", "id");
CREATE UNIQUE INDEX "PayrollRun_restaurantId_month_key" ON "PayrollRun"("restaurantId", "month");

CREATE TABLE "PayLine" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  "currency" TEXT NOT NULL,
  "net" DECIMAL(15,0) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "runId") REFERENCES "PayrollRun"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "PayLine_restaurantId_id_key" ON "PayLine"("restaurantId", "id");
CREATE UNIQUE INDEX "PayLine_restaurantId_employeeId_month_key" ON "PayLine"("restaurantId", "employeeId", "month");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "PayLine" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "Disbursement" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "lineId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "lineId") REFERENCES "PayLine"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "Disbursement_restaurantId_id_key" ON "Disbursement"("restaurantId", "id");
CREATE UNIQUE INDEX "Disbursement_restaurantId_lineId_key" ON "Disbursement"("restaurantId", "lineId");
CREATE UNIQUE INDEX "Disbursement_restaurantId_reference_key" ON "Disbursement"("restaurantId", "reference");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "Disbursement" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

CREATE TABLE "WorkforceRequest" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "intervalId" TEXT,
  "shiftId" TEXT,
  "originalId" TEXT,
  "lineId" TEXT,
  "leavePolicyId" TEXT,
  "state" TEXT NOT NULL,
  "reviewerId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "decision" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "employeeId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "intervalId") REFERENCES "WorkInterval"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "shiftId") REFERENCES "WorkShift"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "lineId") REFERENCES "PayLine"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "leavePolicyId") REFERENCES "LeavePolicy"("restaurantId", id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "reviewerId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "WorkforceRequest_restaurantId_id_key" ON "WorkforceRequest"("restaurantId", "id");
CREATE INDEX "WorkforceRequest_restaurantId_employeeId_day_idx" ON "WorkforceRequest"("restaurantId", "employeeId", "day");
CREATE INDEX "WorkforceRequest_restaurantId_kind_state_day_idx" ON "WorkforceRequest"("restaurantId", "kind", "state", "day");

CREATE TABLE "WorkforceEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"(id) ON DELETE RESTRICT,
  FOREIGN KEY ("restaurantId", "actorId") REFERENCES "RestaurantUser"("restaurantId", id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "WorkforceEvent_restaurantId_id_key" ON "WorkforceEvent"("restaurantId", "id");
CREATE INDEX "WorkforceEvent_restaurantId_subject_createdAt_idx" ON "WorkforceEvent"("restaurantId", "subject", "createdAt");
CREATE TRIGGER preserve_workforce BEFORE UPDATE OR DELETE ON "WorkforceEvent" FOR EACH ROW EXECUTE FUNCTION preserve_ticket();

ALTER TABLE "Employee" ADD CHECK ("endDate" IS NULL OR "endDate">="startDate"), ADD CHECK ("managerId"<>id);
CREATE UNIQUE INDEX one_active_clock ON "WorkInterval" ("restaurantId","employeeId") WHERE "endAt" IS NULL;
ALTER TABLE "WorkInterval" ADD CHECK (seconds>=0 AND "endAt">="startAt");
ALTER TABLE "WorkShift" ADD CHECK ("endAt">"startAt");
ALTER TABLE "PayrollRun" ADD CHECK ("reviewerId"<>"actorId");
ALTER TABLE "WorkforceRequest" ADD CHECK ("reviewerId"<>"actorId");
CREATE FUNCTION workforce_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' OR (TG_TABLE_NAME='PayrollRun' AND OLD.state='FINALIZED')
 OR (TG_TABLE_NAME='WorkforceRequest' AND OLD.state<>'PENDING' AND NOT
    (OLD.state='APPROVED' AND NEW.state='CANCELLED' AND to_jsonb(OLD)-'state'=to_jsonb(NEW)-'state'))
 OR (TG_TABLE_NAME='WorkShift' AND OLD.state='REPLACED') THEN
   RAISE EXCEPTION 'immutable evidence';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER freeze_run BEFORE UPDATE OR DELETE ON "PayrollRun" FOR EACH ROW EXECUTE FUNCTION workforce_guard();
CREATE TRIGGER freeze_request BEFORE UPDATE OR DELETE ON "WorkforceRequest" FOR EACH ROW EXECUTE FUNCTION workforce_guard();
CREATE TRIGGER freeze_shift BEFORE UPDATE OR DELETE ON "WorkShift" FOR EACH ROW EXECUTE FUNCTION workforce_guard();

ALTER TABLE "Employee" ADD FOREIGN KEY ("restaurantId", "managerId") REFERENCES "Employee"("restaurantId", id) ON DELETE RESTRICT;

ALTER TABLE "WorkShift" ADD FOREIGN KEY ("restaurantId", "previousId") REFERENCES "WorkShift"("restaurantId", id) ON DELETE RESTRICT;

ALTER TABLE "WorkforceRequest" ADD FOREIGN KEY ("restaurantId", "originalId") REFERENCES "WorkforceRequest"("restaurantId", id) ON DELETE RESTRICT;

-- Availability only. No grants, profile or agreement updates.
UPDATE "CommercialModule" SET availability='AVAILABLE', dependencies=CASE WHEN key='EMPLOYEE_MANAGEMENT' THEN ARRAY['WEBSITE'] ELSE ARRAY['EMPLOYEE_MANAGEMENT'] END,
 description=CASE key WHEN 'EMPLOYEE_MANAGEMENT' THEN 'Employee profiles, scheduling and leave.' WHEN 'ATTENDANCE' THEN 'Clock events, corrections and approved timesheets.' ELSE 'Controlled payroll preparation and private payslips. No transfers.' END
 WHERE key IN ('EMPLOYEE_MANAGEMENT','ATTENDANCE','PAYROLL') AND availability='PLANNED';
