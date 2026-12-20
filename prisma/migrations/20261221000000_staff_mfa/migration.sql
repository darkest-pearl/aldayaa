BEGIN;
ALTER TABLE "RestaurantUser"
  ADD COLUMN "mfaCipher" TEXT,
  ADD COLUMN "mfaStep" BIGINT,
  ADD COLUMN "backupHashes" TEXT[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT staff_factor CHECK (("mfaCipher" IS NULL AND "mfaStep" IS NULL AND cardinality("backupHashes")=0)
    OR ("mfaCipher" IS NOT NULL AND "mfaStep" IS NOT NULL AND "mfaStep">=0 AND cardinality("backupHashes")<=8));
CREATE TRIGGER revoke_staff_factor BEFORE UPDATE ON "RestaurantUser"
FOR EACH ROW WHEN (OLD."mfaCipher" IS DISTINCT FROM NEW."mfaCipher")
EXECUTE FUNCTION bump_session_version();
COMMIT;
