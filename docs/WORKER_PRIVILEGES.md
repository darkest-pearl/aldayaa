# Database identities and worker operation

Use a dedicated isolated PostgreSQL 15+ cluster. Roles are cluster-wide. Check for pre-existing memberships, inherited privileges, custom defaults, object owners and PUBLIC grants before installation. Stop if role names are already in use outside this service. The SQL creates NOLOGIN groups. Provision separate short-lived login identities through the approved secret manager. Assign just one group to each identity. Never give routine identities ownership, role administration, schema creation, BYPASSRLS or a shared migration credential.

1. A cluster administrator runs `psql -X -v ON_ERROR_STOP=1 -f scripts/bootstrap-roles.sql` using a verified service profile for the intended empty database. This removes PUBLIC create and temporary object privileges in the dedicated database.
2. Use the migration login with ald_schema as current role and the direct TLS endpoint. Confirm current_user, current_database() and server version before `npx prisma migrate deploy`. Existing objects require a reviewed ownership transfer by their owner before upgrades. The scripts do not transfer ownership. No production run is authorized.
3. The administrator applies `psql -X -v ON_ERROR_STOP=1 -f scripts/roles.sql` after all migrations and on every grant revision. Inspect effective grants again after schema changes. Verify that the application cannot create objects or insert payment evidence. Keep migration history and integrity diagnostics inaccessible to web and worker accounts.
4. Use separate process environments and small connection pools. Enforce certificate verification and connection budgets. Never send a database URL on the command line. Only the delivery process receives the private delivery key. Only approved isolated billing processes and checkout handlers receive the necessary Stripe test configuration. Keep the scheduler outside the public web application.

| Group | Intended action | Explicit checks |
| --- | --- | --- |
| ald_schema | Own and migrate application objects in public | Empty database migrations, DDL probe |
| ald_web | Web requests, tenant CRUD, controlled billing requests and owner health view | Reject payment evidence insertion and DDL |
| ald_delivery | Run npm run delivery, claim the encrypted queue and read selected ticket fields | Reject direct session deletion. Fixed-window cleanup via a restricted SECURITY DEFINER function with pinned search path |
| ald_billing | Run node scripts/billing.js for sandbox reconciliation, grants and renewal | Reject staff password reads. Contract tests run the worker with this role |
| ald_monitor | SELECT * FROM "OperationalHealth" | Reject raw account reads |
| ald_backup | Read application tables and sequences for pg_dump -Fc | Reject data writes. Keep archives encrypted and restrict restores to a separate network |

Monitor queue age, volume, failed deliveries, open billing exceptions and expired limiter rows in the owner dashboard. A read failure means health is unknown. The view reports outstanding delivery work, platform event and selected unfinished payment/renewal work, not every scheduled reconciliation poll. Check scheduler liveness and outbox expiry independently. Do not publish this view. Run delivery often enough to drain batches of 25 and retention chunks of 500. Do not retry an uncertain charge manually. Record only sanitized counts, job categories and timestamps.

tests/roles.js verifies representative reads and denials under SET ROLE and runs the empty delivery drain. The disposable suite includes a fresh install, upgrade and archive comparison. Those checks do not establish effective grants at an external pooler or prove recovery of a hosted backup. Require an independently witnessed restore, verified recovery point, archive retention and RTO measurement before declaring backup health.

## Restaurant service

After the Batch 84 migration reapply scripts/roles.sql. ald_web may read, insert and update TableSession, append and read ServiceEvent, and insert and read OperationalNotice with updates limited to state, attempts and nextAttempt. A manager or owner runs the bounded simulation under the same tenant and staff locks as a service action. No external worker is registered. ald_delivery and ald_billing receive no grant on these tables. Never reuse invitation keys or subscription credentials for diner delivery. Before enabling a separate worker, prove tenant and recipient checks, cancellation suppression, bounded retry and deduplication with synthetic destinations. Compare all three tables on backup restoration.

## Restaurant queue

Bootstrap ald_notice before applying roles.sql. Give the scheduler a separate non-owner login with only membership in ald_notice. Select that role on every connection and require UTC sessions. Run `npm run notices` with NOTICE_DATABASE_URL and the dedicated identity material described in [restaurant communications](RESTAURANT_COMMUNICATIONS.md). Never supply commercial delivery keys, invitation access, billing tokens or owner database credentials. Only LOCAL simulation is available. Sandbox grants requiring the payment boundary fail closed outside that boundary. Use the authenticated tenant Process queue action for those isolated rehearsals.

The group reads notice state, consent digests and limited identity, eligibility, resource and policy fields. Updates are limited to job progression columns. It cannot read invitations, billing attempts, financial or receiving evidence. The bounded expire_notices function has a fixed search path and no public execute privilege. Cash, receiving and inventory changes stay in authenticated web transactions. No unattended financial writer exists.

## Workforce

No workforce worker is provisioned. Reapply scripts/roles.sql after the workforce migration. ald_web reads and appends workforce rows. UPDATE is limited to Employee, WorkShift, WorkInterval, WorkforceRequest and PayrollRun, subject to database guards. No workforce delete is granted. No pay data is needed by ald_notice, ald_delivery, ald_monitor or ald_billing. tests/roles.js checks denials on both fresh and upgraded databases. Restrict ald_backup to controlled backup execution because it can read sensitive records. Restore to a separate isolated database, compare evidence and revalidate roles before any recovery decision.

## Batch 87 accounting

The tenant application owns the journal transactions and finance audit entries. Apply the updated roles script after migrations in the isolated rehearsal. The web role uses sequences and reads the chart, period, source and related operational evidence. Writes to lines, events, stock positions, bank rows, documents, off-cycle settlements and audit records are append-only. Review state transitions are constrained in PostgreSQL. No scheduler, billing, notice or external delivery worker receives a restaurant accounting grant. Verify restored role isolation again on hosted staging.

## Batch 88

Apply roles.sql after the assistant migration. ald_web reads, inserts and updates AssistantSetting and AssistantUsage and reads and inserts AssistantAudit. Database triggers restrict completed usage and audit mutation. Assistant requests run on the web server. Background workers require no assistant tables, model keys or external model egress. Test denied reads for each restricted worker and restore the three tables with the backup role. Sort settings by restaurantId for comparison.
