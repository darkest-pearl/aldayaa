BEGIN;
ALTER TABLE "AdminUser"
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "RestaurantUser" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- Cover password resets and administrative changes outside the application as well.
CREATE FUNCTION bump_session_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."sessionVersion" := OLD."sessionVersion" + 1;
  RETURN NEW;
END;
$$;

CREATE TRIGGER admin_revoke BEFORE UPDATE ON "AdminUser"
FOR EACH ROW WHEN (
  (OLD."passwordHash", OLD.email, OLD.role, OLD."isActive") IS DISTINCT FROM
  (NEW."passwordHash", NEW.email, NEW.role, NEW."isActive")
) EXECUTE FUNCTION bump_session_version();

CREATE TRIGGER staff_revoke BEFORE UPDATE ON "RestaurantUser"
FOR EACH ROW WHEN (
  (OLD."passwordHash", OLD.email, OLD.role, OLD."isActive", OLD."restaurantId") IS DISTINCT FROM
  (NEW."passwordHash", NEW.email, NEW.role, NEW."isActive", NEW."restaurantId")
) EXECUTE FUNCTION bump_session_version();

CREATE TABLE "RequestLimit" (
  "key" TEXT PRIMARY KEY,
  "count" INTEGER NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "RequestLimit_expiresAt_idx" ON "RequestLimit" ("expiresAt");
COMMIT;
