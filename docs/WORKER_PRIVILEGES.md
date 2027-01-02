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

## Agent worker

Use a dedicated login inheriting only ald_agent with no administrative attributes, ownership, DDL, schema writes, default grants or other memberships. Verify session and effective roles, PUBLIC function grants and database privileges after every restore. The only application entry points are agent_tick(), agent_claim() and agent_run(job,ticket). They use a fixed search path and the schema owner's reviewed static queries. Never install untrusted objects in public. The worker has no direct business table access. The web role can enqueue authorized work and manage decisions. It cannot claim jobs or invoke execution.

Run `node scripts/agents.js` in a separate minimal process with only AGENT_DATABASE_URL supplied by the operator secret store. Use an explicit database, username and password and no URL query parameters. Non-loopback hosts require verified TLS. Do not inherit the web environment, other database URLs, billing, mail, invite, signing, provider or migration secrets. Each invocation exits and emits aggregate counts. External supervision must enforce a hard process deadline, bounded invocations, alerts for missed passes, stale tasks, expired leases, retries and terminal failures. Size the cadence against the eligible principal count. No hosted scheduler is installed.

For recovery pause globally, stop scheduling, preserve affected task IDs and investigate failures without dumping outputs. Restore a verified backup into a different isolated database with independent credentials and no workers connected. Reinstall roles and grants, inspect owner and search paths, compare definitions, controls, audit, tasks, actions and SaaS records. Advance the pause revision in the restored database before any worker can connect. Reconcile accepted drafts against actual stock and commitments. Never replay decisions, restore provider traffic or edit terminal rows. After separate authorization resume services, allow old leases to expire and drain fenced work. Reissue only reviewed needs with new manual keys. For code rollback keep additive tables, pause all work and use the prior compatible source. Verify manual operation, restore point, monitoring and recovery time before reopening.

See [operating contract](AGENT_OPERATIONS.md) for limits and evidence.

## Batch 90 finance controls

The worker still has only agent_tick, agent_claim and agent_run as application entry points. Do not grant direct access to finance_projection, finance_sources, agent_finance_refresh, ledger, payroll or statements. The first two helpers run within pinned definer functions. Only ald_web can request a fresh review through the gated refresh function. Reapply scripts/roles.sql after migration. Verify direct projection, refresh and sensitive table reads are denied under ald_agent. Verify execution is denied under ald_web. Verify the schema owner and effective grants on every restore.

A poll chooses a due principal and takes a nonblocking scheduler lock before lifecycle, controls, principal and grants, then skips a contested row upgrade. A claim fences the task with its existing lease. Execution rechecks scope after projection and atomically issues bounded internal proposals. No accounting lock or financial business write occurs during worker execution. A human decision locks the tenant and current permissions, checks source scope and takes the ordinary book advisory lock before the conditional decision update and accounting service call. Retry a contention failure from a new transaction. Never loop without backoff. Use the existing lease and quota limits. Record counts and latency only.

Rehearse the [finance recovery controls](FINANCE_AGENTS.md). Statements and imported references are sensitive even in error paths.

## Workforce evaluation

Apply the Batch 91 migration and reapply roles.sql before running the web process. Only ald_web can request agent_people_refresh. Deny ald_agent direct reads of PeopleRecord, people_latest, Applicant, employee, clock, leave, pay and task tables and all projection helpers. Keep the three worker entry points unchanged. A pass now checks up to 32 due principals and claims up to 32 tasks. Twenty-eight services on one tenant fit a nominal single sweep. Allow at least ceiling(eligible principals / 32) passes per minute plus retry and task backlog capacity. Multiple triggers can enqueue more jobs than one pass can claim. Monitor oldest due time, queue wait, lease expiry and database load before increasing cadence.

## Batch 92

Apply the guest revenue migration and reapply scripts/roles.sql before starting either process. Only the scoped web role should call agent_guest_refresh. Deny worker access to guest_menu, guest_projection, GuestWork, GuestChange, GuestFrequency, raw consents and customer tables. Test with the runtime roles after both upgrade and restore. Keep the worker limited to tick, claim and run.

## Batch 93

Apply 20270104000000_management_coordination before reapplying roles.sql. Maintain the existing three ald_agent entry points. The worker receives no new grants. Internal manager_progress and manager_facts remain unavailable to public callers. The web role may check eligibility and freshness, stop objectives, insert plans, links and guides, manage gates and change only authorized decision, interpretation and publication columns. Restrict migration ownership and restore privileges separately. Verify denial of direct worker table reads after restore.

One worker pass still scans up to 32 principals and makes up to 32 claims. An eight-target plan can use nine claim iterations including parent finalization. A finalization has no ticket and contributes to the generic uncompleted counter. Use the objective state for the outcome. Monitor waiting age, lease expiry, stale revisions, pending failures and global lock contention before sizing hosted cadence. Pause coordination to fence pending work, stop specific waiting roots and verify the queue drains before maintenance.

## Batch 94

Apply 20270105000000_agent_commerce and reapply roles.sql before starting workers. The web identity can insert immutable service catalog data, advance status and request separately validated manual or trial periods. It cannot insert sandbox passes. The billing role issues sandbox passes in the same transaction as activated software grants. Both roles have limited status changes. Reapply role tests and verify restored terms, periods, grants, metering references and commercial history in an isolated database.

The worker still receives only agent_tick, agent_claim and agent_run. The internal market_live projection returns a boolean and is available for web entitlement checks. It joins only eligibility evidence under a fixed search path. The agent role cannot call it or the capacity function directly. Database approval is restricted to the local contract marker, merchant and database. Never replicate a marker to stand up a new environment.

Admission locks the tenant and checks principal and control revisions before the tenant advisory lock. The duplicate key is checked before counting period, package and monthly limits. Grant changes serialize on the restaurant row. Version changes take the catalog advisory lock. Model reservations reuse the global and tenant assistant locks. Keep transactions short and external calls outside them. Repeat concurrent admission and revocation tests after changes.

## Batch 95 integration boundary

The isolated web fixture advances one local page in an owner-authorized transaction. No new login, polling daemon, credential reference or access for ald_agent is introduced. The web role writes integration gates, feed lifecycle state, durable jobs and append-only audit events. Completed and terminal snapshots are frozen. The restricted agent entry points check live service and feed authority and return bounded evidence. Direct agent reads of feeds and jobs and execution of projection helpers are denied. Reapply scripts/roles.sql after migrating a disposable database.

## Batch 96 scheduling and recovery

The web role receives scoped register writes, append-only decisions and access to the current approved view. The worker still has only the existing tick, claim and execution paths. Verify denied reads on all three tables and the view, plus denied direct projection calls. A pass inspects at most 32 successful ticks and makes up to 32 claims. Each tick searches at most 32 due candidates in next-tick and ID order to skip a competing scheduler reservation. Selected principals move forward one minute. Claim order remains due time then ID. Retry bounded passes after contention. Expired tickets lose ownership and the existing attempt ceiling applies.

Monitor oldest due age by tenant and family, claim latency, incomplete projections, retries and sustained arrivals. Keep draining under supervision while backlogged. A single invocation cannot cover all 36 principals of a fully enrolled tenant. If the oldest age grows, investigate lock holders and admission rate, and qualify pass cadence under representative load before rollout. Never raise role privileges to clear a backlog. [Local measurements](LOCAL_ACCEPTANCE.md#batch-96) cover a finite burst.

## Batch 97

The ald_connector group has schema usage plus feed_claim and feed_finish only. Its isolated login must have no other memberships. Exclude web, billing, agent, schema and backup privileges. See [supervised synthetic scheduling](INTEGRATIONS.md).
