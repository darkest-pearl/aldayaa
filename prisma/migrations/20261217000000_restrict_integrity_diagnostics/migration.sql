-- The diagnostic view belongs to the migration role. Remove inherited default ACL grants.
REVOKE ALL ON "TenantIntegrityCounts" FROM PUBLIC;
DO $$
DECLARE grantee_name text;
BEGIN
  FOR grantee_name IN
    SELECT DISTINCT r.rolname FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) acl
    JOIN pg_roles r ON r.oid = acl.grantee
    WHERE c.oid = '"TenantIntegrityCounts"'::regclass AND acl.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON "TenantIntegrityCounts" FROM %I CASCADE', grantee_name);
  END LOOP;
END $$;
