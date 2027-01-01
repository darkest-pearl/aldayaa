-- Run only as a cluster administrator on a dedicated database, before migrations.
BEGIN;
DO $roles$
DECLARE n text;
BEGIN
 IF current_setting('server_version_num')::int < 150000 THEN RAISE EXCEPTION 'Requires PostgreSQL 15+';END IF;
 FOREACH n IN ARRAY ARRAY['ald_schema','ald_web','ald_delivery','ald_billing','ald_notice','ald_agent','ald_connector','ald_monitor','ald_backup'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=n) THEN
    EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',n);
   ELSIF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=n AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR pg_has_role(oid,'pg_read_all_data','MEMBER'))) THEN
    RAISE EXCEPTION 'Unsafe existing group %',n;
   END IF;
 END LOOP;
 EXECUTE format('REVOKE CREATE,TEMPORARY ON DATABASE %I FROM PUBLIC',current_database());
END $roles$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE,CREATE ON SCHEMA public TO ald_schema;
COMMIT;
