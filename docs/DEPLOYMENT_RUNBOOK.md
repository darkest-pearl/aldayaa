# Production release controls

Source integrates on main. Vercel tracks production at the original b1bda89 baseline with preview deployments disabled and All Deployments authentication retained. Verify these controls before publishing changes. Production branch updates can deploy automatically. This document grants no release authorization. See [development workflow](DEVELOPMENT.md). Rebuild the release inventory and rehearse every included migration before authorizing a new candidate.

## PR merge gate

Before integration compare the approved head and candidate tree with CI, close review findings, and verify the protected production branch and project-level deployment suppression. Merge into main with a merge commit. Fetch origin and fast-forward local main with `git merge --ff-only origin/main` in a clean checkout. Verify the resulting main checks and unchanged deployment history. Release authorization remains separate.

## Current readiness

Batches 76 through 82 were merged into main. Use the [Batch 83 checklist](READINESS_83.md) for the full migration inventory, [worker roles](WORKER_PRIVILEGES.md) for provisioning and [domain runbook](CUSTOM_DOMAINS.md) before changing ingress. Do not apply the historical Batch 76-only sequence to current main. No hosted target has been rehearsed for Batch 83.

## Historical Batch 76 rehearsal only

Use the exact reviewed Batch 76 checkout at `b5a5f0b41019d126ed08ada2cd95c081c6374a5f` for this release. The Batch 77 through 81 trees include additional gated migrations. Keep those out of the Batch 76 release.

At the time of Batch 76 the authenticated CLI verified the expected repository, main production branch, automatic promotion and canonical origin `https://aldayaa.vercel.app`. After enabling [All Deployments authentication](https://vercel.com/docs/deployment-protection), anonymous static requests received Vercel authentication redirects on eight deployment URLs and six aliases. Review exceptions, automation grants and shareable links separately. All 13 shared entries were restricted to Production. Existing deployments keep their previous environment. Retire old credentials only with coordinated approval. The root [Vercel configuration](../vercel.json) disables Git deployments separately for batch-77-tenant-data-integrity, batch-78-commercial-entitlements, batch-79-commercial-quotations-onboarding and batch-80-platform-administration-activation. Retain all four rules during review. Independent Preview signing and limiter keys are configured. The hosted database, origin and trusted ingress are still pending.

Use an empty isolated PostgreSQL 15+ project with distinct migration and runtime roles, TLS verification and synthetic fixtures. Rehearse the exact Batch 76 checkout first. Use separate disposable targets for later migration sets. Keep All Deployments protection and verify trusted IP forwarding only on a newly authorized protected staging deployment. Do not exercise historical deployments or reuse production credentials.

Record pass/fail, revision, environment and reviewer. Check variable names and target scopes only. Keep values, cookies and raw logs out of reports.

| Owner check before release | Required evidence |
| --- | --- |
| Git and environments | Confirm repository, production branch, automatic builds, ignored build rules, protection of generated URLs, domain auto-assignment and any promotion gate. Verify preview, staging and production have separate databases, roles, JWT keys, limiter keys, origins and integration accounts. Check branch overrides. Never point a PR deployment at production data. |
| Build and runtime | Confirm root directory, Next.js preset and any command overrides. Reproduce CI with `npm ci` (postinstall runs `prisma generate`), then `npm run build`. No migrations or seed in install/build. [Vercel supports Node 24.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). Verify actual build and function versions satisfy `>=24.24.0 <25` and the lockfile installs cleanly. The local pin is 24.24.0. |
| Required configuration | Check presence per target of `DATABASE_URL`, `ADMIN_JWT_SECRET`, `RESTAURANT_STAFF_JWT_SECRET`, `RATE_LIMIT_SECRET`, `APP_ORIGIN`, `TRUSTED_CLIENT_IP_HEADER` and public link setting `NEXT_PUBLIC_BASE_URL`. Supply integration-specific settings only where enabled. Keep seed credentials out of runtime. |
| Public origin | **The production APP_ORIGIN value is unverified.** Confirm the canonical HTTPS domain in Domains and verify exact origin equality there, including any nonstandard port, without path or final slash. Do not infer it from the unique deployment hostname. Redirect aliases before login. Set an independent stable staging origin and matching build-time public URL. A preview needs its own exact origin. Preserve Origin and Host. |
| Trusted ingress | [Vercel request headers](https://vercel.com/docs/headers/request-headers) describe overwriting X-Forwarded-For and the related x-vercel-forwarded-for. Confirm actual CDN, proxy and Trusted Proxy settings. Use a header only after isolated staging proves the ingress replaces supplied values with one authentic client IP. A proxy peer can collapse all users into one bucket. Verify unwanted direct, generated, preview, historical and alternate-domain routes cannot bypass that ingress or reach protected data. Restrict them before release. No header name alone establishes trust. |
| Database | The [Prisma 7 pg adapter](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections) uses Node and TCP PostgreSQL. Verify provider network reachability, CA and hostname verification, transaction support, pooler compatibility and privileges in staging. Runtime needs application permissions and RequestLimit read/insert/update. Reserve a direct migration connection with DDL and trigger permissions. The app allows five connections per pool with a 5 s connect timeout. Budget five times peak concurrent pools across functions, overlap and replicas, plus maintenance headroom, against actual provider limits. Cap concurrency or use a tested pooler. |
| Limiter cleanup | Confirm an owner, schedule and alerts. Prefer an hourly provider database job or private worker with a maintenance role running the [expired-row cleanup](SECURITY_REMEDIATION_REGISTER.md#required-deployment-configuration). Check backlog, job failures, locks and duration. Limit batch size at scale. [Vercel Cron](https://vercel.com/docs/cron-jobs) would require a supported schedule and an authenticated HTTP handler. This repository ships neither a cleanup endpoint nor a cron schedule. Expiry is enforced independently of deletion. |

## Historical release rehearsal

1. Freeze the reviewed head, verify CI, mergeability, the [security register](SECURITY_REMEDIATION_REGISTER.md) and [acceptance gates](RELEASE_ACCEPTANCE_CRITERIA.md). Recheck after any change. Name a release owner and rollback operator. Arrange a maintenance window and an independently controlled traffic hold.
2. Restore a recent backup into an isolated, sanitized staging database. Verify restore time, point-in-time coverage, row counts and access with the database owner. Disable real notifications and external writes. Rehearse from the previous schema as well as on a clean cluster. Test the previous artifact before and after migration under isolation.
3. Run `npx prisma migrate status` with the reviewed CLI and a direct process-scoped connection. Compare migration names, checksums, failed or unfinished rows and actual schema with source. Expect only `20261216000000_session_revocation_and_throttling` on an up-to-date Batch 75 database. Inspect every pending SQL file. Stop on unexplained drift, extra changes, partial execution or missing permissions. Measure lock duration and check long transactions.
4. The transaction adds defaulted active/version columns, two update triggers and indexed RequestLimit. Old clients can omit the columns and continue ordinary writes. **Old code ignores revocation and still accepts reference-only requests.** Drain it and restrict previous deployment URLs. New code needs the migration before traffic. Never rely on old and new instances enforcing the same controls. No reference rewrite or second migration is required.
5. Rehearse the sequence below, including cookie transition and failure handling. Test real edge behavior on staging, two tenants, platform and staff login, copied and stale sessions, password boundaries, cross-origin denial, verified and denied order support, limiter 429 and outage 503, and parallel database load. Confirm logs redact bodies, cookies, tokens and connection details. Practice restoration and roll-forward before authorizing production.

## Release order under separate approval

1. Reconfirm the exact head, configuration and backup. Take a fresh recoverable backup and record its restore point. Pause writes, drain traffic and prevent unreviewed promotion. Prepare the [rotation plan](SECRETS_ROTATION_RUNBOOK.md) in the secret manager. Generate independent random signing and limiter keys of at least 32 bytes each. Stage them consistently for the new deployment. Expect forced login and fresh limiter budgets. Coordinate database credential rotation with pool draining. Never expose production secrets to previews or CI.
2. Before a separately approved production branch update, verify staged promotion or a traffic hold. Keep the release inaccessible until migration completes. Block release if deployment isolation changes.
3. Under the hold, repeat migration inspection on the intended database. Run `npx prisma migrate deploy` once using the reviewed migration tree and dedicated role. On Windows use `npx.cmd prisma migrate deploy` if the shim cannot start. Verify committed history, both triggers, defaults, table and expiry index before permitting any new traffic. Stop on failure. Never run db push or production seed.
4. Compare the production candidate tree, migration checksums and approved revision. Verify install, generated client, build and target settings. Release only the approved artifact under a separate authorization. Retire old instances, revoke superseded credentials and confirm prior deployment URLs stay protected.
5. Before fresh login, clear legacy domain cookies for both `aldayaa_admin` and `aldayaa_restaurant_staff`. Inventory old Domain and Path scopes privately. From an eligible HTTPS host expire each legacy tuple using separate Set-Cookie headers with the original Domain and Path, empty value, Max-Age=0, past Expires, HttpOnly, Secure and SameSite=Lax. Use a reviewed edge transition or managed browser cleanup. Remove the temporary rule after verification. Leave COOKIE_DOMAIN unset. Host-only deletion cannot reliably remove parent-domain duplicates. Check a returning browser has only the new host-only cookies at path /.
6. Under controlled access confirm canonical HTTPS, public pages, expected build SHA, database health, authorized test-account login and logout for both roles, denial of stale sessions and mismatched origins, and tenant isolation. Use approved synthetic fixtures for order checks. Keep destructive, outage and load drills in staging. Monitor database connections, limiter cleanup, 401/403, 429, 5xx and latency. Reopen traffic gradually only after sign-off.

## Failure recovery

Keep traffic held on migration errors, inconsistent versions, unexpected access, TLS or pool failures, or persistent 403/503. Preserve sanitized evidence. Inspect transaction state and migration history before any retry. Never edit migration history directly. Prefer a corrected forward release. If needed, switch to a rehearsed compatible secure artifact with the additive schema intact. Keep maintenance mode if the only fallback bypasses these controls. Do not restore compromised keys. For data loss, have the database owner restore to a separate target, verify integrity and reconcile post-backup writes before controlled cutover. Repeat smoke and access checks before reopening.

## Safe PowerShell DATABASE_URL Pattern

Use this pattern in a local PowerShell process. Do not paste the value into chat.

```powershell
$secureDatabaseUrl = Read-Host "Paste DATABASE_URL for this process only" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureDatabaseUrl)
try {
  $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

try {
  npx prisma migrate deploy
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}
```

If PowerShell secure input is unavailable in the current host, use masked local input with no echo, keep the value only in `Env:DATABASE_URL`, and clear it in `finally`.

## Verification Query Checklist

Do not print secrets while verifying database state.

- `_prisma_migrations` includes the expected migration name.
- Newly introduced tables exist.
- Required columns are `NOT NULL`.
- Expected indexes exist.
- Expected foreign keys use the documented delete behavior.
- Run row-count verification for newly introduced tables.
- Confirm newly introduced table row counts match the deploy plan, usually `0` for foundation tables.

## No-Seed Boundary

No seed unless explicitly planned for an isolated test environment. Production seed is excluded from this release.

## Batch 79 hosting prerequisites

Hosting selection is deferred. The status of a provider console or an inactive project does not identify production storage. No staging or production access is required to run local tests.

- On Vercel, a VPS, dedicated or self-hosted infrastructure use the same pinned Node runtime, standard Next server, Prisma PostgreSQL adapter and PostgreSQL 15+ with transaction and trigger support. Keep migrations separate from builds. Verify connection limits, pooling, TLS hostname and CA, scoped network access and independent runtime, migration and maintenance roles.
- Staging requires a separately provisioned empty database, synthetic accounts, independent origins and secrets, a protected ingress that strips supplied client IP headers, and a trusted header proven before connecting application traffic. Reconfirm on a newly authorized protected staging target. Do not use historical deployments.
- Production requires independently verified database identity, preflight counts, ownership reconciliation, timed backup restore, tested locking and rollback, a reviewed grant transition, approved credential retirement and release approval. Check rate-limiter cleanup and incident monitoring.
- Keep synthetic IPC delivery disabled outside the disposable test runner. No production delivery provider is configured. Before enabling customer invitations, verify the [identity controls](CUSTOMER_IDENTITY.md), protect request bodies from logging and review exact-origin and secure cookie behavior.

## Batch 80 review hold

Verify all five exact false rules in the committed vercel.json, the repository association, root, main, All Deployments protection and absence of unintended deployments before and after publishing review branches. No hosted action is part of the local rehearsal. Keep delivery and commercial issuance off. Provision MFA encryption and the worker trust boundary only with separate approval. Refer to [key separation](INVITATION_RECOVERY.md), [permissions](PLATFORM_OPERATIONS.md) and [consolidated evidence](INTEGRATION_76_80.md). Apply the ordered migration only to a separately authorized target after reconciliation. No production seed, automatic permission assignment or live grants. During restore hold traffic and outbound jobs, reconcile immutable evidence, invalidate restored credentials and verify permissions and tenant grants before reopening.

## Batch 81 review only

Preserve exact Git suppression for branches 77 through 81 including `batch-81-sandbox-payments-activation`. Require the reviewed Batch 80 base. Keep production checkout, webhook execution and billing jobs disabled. No production migrations or seed.

Review migration 34 (`20261221000000_staff_mfa`) independently. Existing rows receive empty recovery arrays and null factor state. Check staff version triggers, staged [cutover](PLATFORM_OPERATIONS.md#restaurant-staff-mfa-rollout) and backup key recovery. Migration 35 (`20261221010000_sandbox_ledger`) replaces event uniqueness transactionally, preserves historical events and adds the ledger, partial unique attempt index, checks and immutable evidence triggers. Measure index rebuild and table lock time on an isolated copy before any hosted rollout. The marker remains empty after migration. The historical Batch 77 audit reports all events without restaurant ownership, including commercial rows. Separate PLATFORM counts before investigating unresolved RESTAURANT events.

Follow [sandbox provisioning, scheduling and recovery](PAYMENT_INTEGRATION_81.md). Give runtime roles no DDL, marker provisioning or evidence deletion rights. Separate worker insertion privileges for verified payments, refunds, service and activation from web privileges before hosted use. Restore into a quarantined database with worker and provider access disabled. Verify ownership, event keys, evidence joins and amounts before reconnecting anything. No automatic migration reversal after financial writes.
