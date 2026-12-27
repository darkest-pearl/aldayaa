# Batch 76 and 77 security remediation register

Reviewed 16 December 2026 from b1bda89cd732425a55242e0603d2d7810c2fd182. Coverage included the tracked tree (317 files, 250 JS/JSX files, 25 existing migrations), source and config scans, schema and query review, and selected runtime journeys. The [route matrix](ROUTE_INVENTORY.md) is generated from source. The [test gates](RELEASE_ACCEPTANCE_CRITERIA.md) distinguish these checks from behavior. This baseline covered source and local behavior. Later hosting checks used project metadata and anonymous static-path requests. Production records and secret values were excluded.

## Batch 82 changes

* Deployment separation now uses production tracking, project-level preview suppression and All Deployments protection. Recheck after every merge. Historical release warnings below describe earlier conditions.
* Recurring access requires isolated test configuration, current customer or operator scope, immutable agreements, fresh financial MFA and a canonical capture. Signed risk signals persist by merchant and charge. Generic grant management cannot mint or resume paid access. Lost responses reuse the same provider object. The owner archive permits scoped reads of prior orders and reservations after module expiry.
* Residual risk includes in-flight provider requests at cancellation, delayed external disputes, incomplete merchant exports, insufficient worker privileges or excessive database access, and compromised delivery. Monitor holds and uncertain captures independently. Do not erase observations to restore service. Require role rehearsal, private ingress, recovery, credentialed sandbox verification and owner decisions in the [runbook](PAYMENT_INTEGRATION_81.md#batch-82-contract).

## Framework and supply chain

| Component | Baseline lock or host | Batch 76 |
| --- | --- | --- |
| Next.js and eslint-config-next | 14.2.5 | 16.5.2 |
| React and React DOM | 18.3.1 | 19.3.1 |
| Node | Manifest 18 through 22, host 22.19.0 | 24.24.0 via .nvmrc and CI, engines >=24.24.0 <25 |
| ESLint | 8.57.0 | 10.17.0 flat config |
| Prisma CLI and client | 6.19.1 | 7.10.1 with same-version PostgreSQL adapter |
| pg, bcryptjs, jsonwebtoken | 8.16.3, 2.4.3, 9.0.2 | 8.23.1, 3.0.3, 9.0.3 |
| PostCSS, Zod, Framer Motion | 8.4.41, 4.1.13, 11.3.24 | 8.5.35, 4.6.7, 12.43.0 |
| Browser tests | None | Playwright 1.66.0 |

- The [Next support policy](https://nextjs.org/support-policy) lists 16 as active LTS. The [December proxy advisory](https://github.com/vercel/next.js/security/advisories/GHSA-v3w4-h9c5-whmh) includes 16.5.1 and is patched in 16.5.2. See also the [upstream image, HEAD and other advisories](https://github.com/vercel/next.js/security/advisories). The [v16 migration](https://nextjs.org/docs/app/guides/upgrading/version-16) includes async request APIs, Node proxy, explicit lint and Turbopack. The menu's browser-only import now lives behind a client boundary.
- The [React Server Components bulletin](https://github.com/react/react/security/advisories/GHSA-xqc2-xf4c-x3h3) identifies patched 19.3.1 server packages. Keep Next updated as it bundles server components. The [December Node release](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) covers HTTP/2 and TLS fixes. The machine-wide Node installation was left untouched.
- Full npm audit before upgrade reported 32 affected packages (2 critical, 20 high, 9 moderate, 1 low) including transitive parents. Full clean-install audit after upgrade reported zero. No forced fix. Removed unused direct cookie, uuid, ws, type and cross-env dependencies. Prisma 6.19.3 still included [deepmerge-ts](https://github.com/advisories/GHSA-ggr8-5vv4-36mx). Prisma 7 uses 8.0.2 but its config pins vulnerable Effect 3.20.0. A scoped override uses 3.22.6 for [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw). No application-controlled path to config regex construction was found. Remove the override when the CLI ships a patched dependency and repeat validation, generation and audit.
- npm 10 warns about older ESLint peer declarations on import, jsx-a11y and react plugins bundled with the Next config. ESLint executes under Node 24. The new React compiler set-state-in-effect diagnostic runs as a warning for existing client loaders. Resolve the effects and four config/directive warnings in a separate UI regression pass. No smoke groups were removed. Audit results are a snapshot and cannot establish application security.

## Findings and verification

| Risk | Evidence at baseline | Change and residual exposure |
| --- | --- | --- |
| Critical signing boundary | Production staff signing accepted an admin key alone in a local control. Middleware used a public development fallback. | Session module requires distinct strong values, HS256, issuer aldayaa, exact audience and token type, recognized role, ID, email, version, iat and exp within seven days. Unit negatives and independent positive controls pass. Existing cookies require fresh login. |
| High stale privileges | Platform claims were trusted without DB lookup. Seven tenant page shells used token-only checks. Staff password reset did not revoke a signed session. | DB checks on layouts, data-loading pages, server actions and protected APIs. Current activation, role, version and email must match. Staff also require tenant ID and slug. Proxy does cheap JWT and routing work only. Chromium checks both account types. |
| High mutation exposure | SameSite alone, domain-configurable cookies and unbounded JSON reads | HTTP-only host cookies, Lax, path /, production Secure. Cookie mutations including both login/logout pairs check exact Origin. Next server actions retain framework origin protection and ADMIN checks. Body readers enforce JSON objects and actual byte counts. Unexpected errors are generic and provider response bodies are not logged. |
| High abuse and enumeration | No shared limiter, predictable timestamp references and client-paid demo orders | PostgreSQL atomic budgets on both logins, leads, contact, creation, tracking and cancellations. 128-bit random new references. Public submissions cannot establish paid status. Demo order support verifies reference and phone for customer orders only. |
| High tenant disclosure | Dashboard recent orders and reservations, stats and latest announcement helper had global reads. Demo OR-null could expose records orphaned by deletion. | Strict demo ID after historic backfills. Quarantine any remaining null rows for review. Scope data changes at write time. Check returned materialized relation owners, suppress mixed-owner results and test a deliberately inconsistent menu category. Partial projections still need explicit scopes. |
| High module bypass | Reservation creation lacked the public reservation flag. Demo table management API lacked its page check. | Gate reservations and online ordering, slug menu/gallery and tenant home previews. Demo QR management requires its flag. Assisted staff retain a limited active-table lookup. Remove indefinite demo profile caching and request-host-derived footer fetches. Paid entitlements remain absent. |
| High concurrent updates | State was read then overwritten without a state predicate. Last administrator checks ran outside a transaction. | Compare prior status for cancellation and demo order updates, compare stock during manual adjustments and serialize platform last-active-admin changes. Concurrent cancellation and withdrawal controls pass. Verify heavy contention and all other transitions separately. |

### Revocation and migration

Review [20261216000000_session_revocation_and_throttling](../prisma/migrations/20261216000000_session_revocation_and_throttling/migration.sql) before rollout. One transaction adds AdminUser.isActive (true), both account versions (zero), two BEFORE UPDATE triggers and an indexed RequestLimit table. No ownership backfill. Only the disposable local cluster has exercised the SQL here.

- Password change or administrative reset, email, role, activation state and staff restaurant reassignment increment the version on change. Reversing a role change or reactivating does not restore old cookies. Deletion fails the next lookup. Last login changes alone preserve sessions. Treat account IDs as immutable and never reuse deleted IDs.
- After exact-origin validation, logout verifies the signed session and conditionally increments the active account's matching version, email and role. Staff must also match restaurant ID and slug on a non-archived restaurant. This signs out **all devices for that account**. The other account type is independent. Already authorized work may finish. Per-device session management remains future work.
- Missing, invalid, expired or obsolete tokens receive an idempotent success and cookie expiration. They cannot increment a newer version. A rejected origin gets 403 without changing cookies. On database failure logout expires the local cookie and returns 503. Copied sessions may remain active. Sign in again and repeat logout after recovery or have an authorized operator revoke the account version.
- New and reset passwords, first-owner provisioning and optional seed credentials require 12 Unicode code points minimum and at most [72 UTF-8 bytes for bcrypt](https://github.com/dcodeIO/bcrypt.js). Reject malformed Unicode and oversize input before hashing. Preserve spaces and never truncate. A blank optional staff reset leaves the hash unchanged. Existing login thresholds and bcrypt comparisons remain intact, including historical bcrypt prefix behavior. Arrange assisted resets for legacy weak or oversized credentials. MFA and secure self-service recovery remain commercial release requirements.
- Both demo support endpoints require JSON POST with `reference` and `phone`. Retain existing references and match the trimmed phone exactly. GET tracking and ID-only cancellation are retired. Unknown, mismatched, unowned, foreign, phone-less and staff-assisted orders produce the same 404 for lookup attempts. Authenticated administrators can manage exceptions after independent customer verification. Knowledge of a phone number does not establish possession. Retain throttling and consider stronger proof for sensitive support.
- Regenerate the Prisma client after schema changes. Schema push alone omits the triggers. Rehearse upgrade, restore, rollback and pool sizing before any live rollout. Avoid reverting to a vulnerable release. Keep additive fields when rolling back application code pending a separate database review.

## Required deployment configuration

Follow the [coordinated rollout](DEPLOYMENT_RUNBOOK.md) before production release. Reconfirm hosting settings for each candidate.

1. Set APP_ORIGIN to the exact externally visible HTTPS origin with no path or trailing slash, consistent with the proxy Host. Preserve Origin and overwrite trusted forwarding headers. Missing/mismatched production origin returns 403 on protected API mutations. Set NEXT_PUBLIC_BASE_URL for public links. COOKIE_DOMAIN is ignored. Expire any previously issued domain cookies at the legacy scope during transition.
2. Generate three independent random values of at least 32 bytes each in a secret manager. Inject ADMIN_JWT_SECRET, RESTAURANT_STAFF_JWT_SECRET and RATE_LIMIT_SECRET consistently across replicas, including local development. Missing, weak or equal JWT keys prevent verification and signing. Rotation invalidates sessions. Never use sample strings or NEXT_PUBLIC variables for secrets.
3. Put the service behind an ingress that removes any incoming X-Client-IP and sets it from the verified network peer as exactly one canonical IP. Set TRUSTED_CLIENT_IP_HEADER=x-client-ip only with that guarantee. Deny direct origin traffic. Do not trust arbitrary forwarding chains. Missing or invalid IP, missing limiter secret or unavailable database returns 503 before a protected public operation. Development without an IP header shares a loopback bucket.
4. Configure DATABASE_URL in the secret store for the shared TLS-verified PostgreSQL database. Check CA trust and connection-string semantics under the pg adapter. Budget five pool connections per instance or use a compatible pooler. Runtime requires normal application privileges plus SELECT, INSERT and UPDATE on RequestLimit. Run hourly cleanup under a maintenance role, for example `DELETE FROM "RequestLimit" WHERE "expiresAt" < NOW() - INTERVAL '1 hour'`. Monitor expired rows, database saturation, lock waits, error rates and unusual 429 or 503 rates.
5. Limits are atomic first-hit 15-minute windows per HMAC-keyed client address. Each login family allows 10 per IP and 10 per normalized account (staff includes slug). Leads and contact each allow 5, orders 30, reservations 15, tracking 60 shared and cancellation 15 shared. Denial returns 429 and a conservative 900-second retry interval. Add edge connection, size and traffic controls before scale. Enforce 32 KiB on limited public JSON, 1 MiB on authenticated JSON and independent upload limits. Shared NATs can hit ceilings and distributed traffic can still pressure the database. Test budgets against expected traffic.
6. Redact cookie, auth, body, phone, QR token and reference query data in application, proxy, tracing and hosting logs. Review broad HTTPS remote image permissions, contact delivery and provider credentials before live use. Never supply production secrets to CI.

## Batch 77 tenant integrity

The [ownership matrix and recovery procedure](TENANT_INTEGRITY_RUNBOOK.md) cover 28 models, 24 owner references and 17 links between owned records. Batch 76 allowed 16 nullable owners and separate foreign keys could reference valid records in different restaurants. Batch 77 requires 23 owners, retains unmatched provider events and rejects restaurant deletion while dependencies remain. Preflight counts are aggregate only. Review and reconcile any unexplained association before enforcement.

| Risk | Change | Remaining gate |
| --- | --- | --- |
| Mixed-tenant reads or writes | Composite references, scoped resource predicates and missing-category denial. Removed the unused unguarded server action. | Check every projection, job and future write against real authorization policy. Direct database access remains privileged. |
| Historical loss | Six selective null actions preserve ownership and snapshots. Restrict deletion of referenced orders, stock and paid invoices. | PostgreSQL 15+ and manual SQL review required. Verify restoration, retention and transaction lock budget. |
| Global collisions | Tenant-scoped SKU and table slug, conflict handling, global QR and public references retained. | Audit existing integrations for global assumptions and approve exact-case SKU semantics. |
| Suspended access | Separate public and staff layouts. PAUSED closes customer paths and permits current owners read-only access. ARCHIVED closes tenant operations. | Approve owner scope, in-flight work and reactivation rules. Review SUPPORT access. Feature flags do not establish entitlement. |
| Unbounded histories | Indexed keyset pages for orders and inventory movements. | Benchmark writes, dashboard, reports, kitchen, reservations, registry, inventory and procurement at realistic scale. |
| Hosting exposure | All Deployments authentication and production-only scopes for formerly shared configuration. | Historic credentials persist on old deployments. Verify bypass grants, rotate under approval, test isolated hosting and prove the IP source before release. |

## Batch 78 commercial controls

The [commercial guide](COMMERCIAL_ACCESS.md) supersedes the earlier feature-only checks. The [matrix](ROUTE_INVENTORY.md) pairs routes with access requirements. This implementation grants no verified paid access.

| Exposure | Implemented control | Residual gate |
| --- | --- | --- |
| Stale or forged business permissions | Bind account, session version, restaurant, method, role and operation. Intersect valid grants with configuration and dependency closure. Recheck transaction writes under locks. | Measure contention, review reactivation and require the same lock protocol for future workers. |
| Privilege escalation through settings | Only live platform ADMIN sessions can issue grants. Separate demo provenance. Validate date coverage, reason and scope. Audit atomically. | Approve per-restaurant mappings and restrict direct database writes. |
| Price substitution or historical mutation | Calculate indicative prices on the server against a locked package revision. SQL triggers protect version and audit history. | Protect DDL, TRUNCATE and backup access. Implement formal acceptance and verified payments separately. |
| Accidental hosting exposure | Separate Git suppression entries for Batches 77 and 78. Independent Preview signing and limiter keys. All Deployments protection remains required. | Isolated hosted data, trusted ingress, credential retirement and a separately approved release remain open. |

## Batch 79 identity and commercial evidence

| Risk | Implemented control | Release gate |
| --- | --- | --- |
| Unverified applicant or leaked reference | Separate commercial identity, recipient-bound digest, short expiry, single-use exchange, server sessions, strict origin and rate budgets. No URL tokens | Secure production delivery, mailbox-change review, MFA and redacted ingress logs |
| Altered, expired or superseded offer | Locked application, immutable revision, database clock, current state and exact recipient checks. Server computes charges. One agreement per revision | Approve business and legal evidence, terms, discount and tax policies |
| Administrator credential handling | Recipient chooses password during atomic redemption. Owner tokens and commercial sessions are separate | Test recovery, revocation, session retention and channel compromise response |
| Duplicate or unauthorized provisioning | Agreement and restaurant uniqueness, atomic paused site preparation, inactive new owner, empty module preferences | Verify checklist, staging recovery and separate service activation authorization |
| Sensitive history exposure | Admin-only history, scoped customer projections, print isolation, no referrer and no-store on private surfaces | Review retention, DDL privileges and operational telemetry |

See the [identity procedure](CUSTOMER_IDENTITY.md) and [onboarding runbook](ONBOARDING_RUNBOOK.md). Only the isolated synthetic adapter is implemented. No live acceptance, payment or provider readiness is inferred.

## Batch 80 changes awaiting independent review

| Concern | Implemented | Open gate |
| --- | --- | --- |
| Broad ADMIN authority | Explicit groups, MFA-bound versioned sessions, account locks, legacy isolation and owner protections | Review first-owner bootstrap, staff MFA rollout and lost-factor handling |
| Delayed or replayed codes | Bound digest, encrypted outbox, leased retries, transactional cancellation and conditional claim | Relay and worker isolation, mailbox proof, scheduler, log and backup retention |
| Stale terms and partial activation | Immutable approved policy references, role checks, serialized tenant setup and grant evidence | Real approvals, trial abuse controls and paid settlement design |
| Lock contention | Shared lead reads, password hashing outside business locks, bounded job claims and cleanup | Staging contention and timing measurement |

See [recovery](INVITATION_RECOVERY.md) and [integrated verification](INTEGRATION_76_80.md). Earlier entries describe their review revisions.

## Batch 81 isolation and evidence

| Risk | Implemented control | Outstanding evidence |
| --- | --- | --- |
| Forged or repeated financial success | Raw signed event intake, account and TEST checks, canonical capture, independent ledger uniqueness, no browser success action | Real sandbox delivery, ingress limits and key restoration |
| Unauthorized access or refund | Scoped billing, five-minute MFA, second-person approval, locked reservations, evidence-bound grants and separate database marker | Review worker privileges, external adjustments, alerting and refund thresholds |
| Staff credential recovery | Independent encrypted factors, scope-bound tickets, single-use recovery hashes, password and factor version revocation | Mandatory cutover approval and verified mail delivery |

See the [financial response procedures](PAYMENT_INTEGRATION_81.md#intake-and-operations). Keep live secrets absent. Treat lost signing or encryption keys, mismatched merchant identity and unverified service as incidents. Stop the affected worker and preserve evidence before recovery.

## Batch 83

| Risk | Local control and evidence | Remaining gate |
| --- | --- | --- |
| Charge during cancellation | Locked commitment, explicit pending states, canonical inspection, retained captures, bounded barrier checks and deterministic worker gates | Independent [processor verification](READINESS_83.md), refund and access disposition |
| Domain confusion | Fresh DNS proof plus approved host/slug, no credential forwarding, scoped writes and no-store. Synthetic host and origin tests | [TLS, ingress and revocation rehearsal](CUSTOM_DOMAINS.md) |
| Content and media | Owner or manager writes, module recheck, scoped keys, bounded decoder, re-encoding, static path restrictions, fixed fonts and validated colors | [Capacity and translation review](BRANDING_LOCALIZATION.md) |
| Worker overreach | [Role scripts and disposable privilege checks](WORKER_PRIVILEGES.md), aggregate owner-only health, isolated archive restore | Hosted least privilege, retention, telemetry and disaster recovery sign-off |

## Batch 84 control changes

- Draft exposure is addressed by authenticated tenant preview, explicit publication, checked profile references, process decode limits and private no-store responses. Review database growth and proxy limits in staging.
- Scoped operators have no implicit grants. Session version changes, actor locks and per-section checks cover the new actions. Ticket proofs additionally require the customer source. Read-only support retains prior scope.
- The migration preserves old prices and adds exact snapshots, unique keys, immutable evidence, tenant foreign keys, one open session per table and booking serialization. Reconcile unknown amounts separately. Audit override reasons and limit free text to operational details.
- Synthetic notices are separate from platform invitations. Live delivery, manual correction authorization, real card processing, large queue testing and hosted privilege verification remain open. See [operational controls](RESTAURANT_OPERATIONS.md).

## Batch 85

Mitigated duplicate order retries in supported clients, unapproved stock intake, mutable drawer corrections and cross-channel digest reuse. Composite tenant keys, lease fencing and scoped permission tests cover the new records. A missing notification verification key is reviewable. Contact links and recorded terminal payments carry no provider verification. Keep production isolated. Outstanding risks include legacy unkeyed requests, historical Float precision, external recipient ownership, provider timeout evidence, operational key rotation and hosted backup restoration. Follow the three operational runbooks before enabling any external service.

## Batch 86

[Workforce](WORKFORCE.md) introduces separate employee and login identities, transaction revalidation, per-tenant serialization, current MFA for pay changes, approval separation, employee-specific reads, immutable evidence and browser-local private exports. A late drawer discrepancy has no settlement effect. The local rehearsal covers independent decisions, incorrect tenant and employee requests, replay, role and entitlement denial, restored payroll and restricted worker access.

Review privileged operator combinations, manual evidence authenticity, closed-period adjustment policy, privileged restore access, printed and downloaded files, telemetry redaction, retention, hosted load and [jurisdiction rules](WORKFORCE_POLICY.md) before launch. No automatic payout or statutory computation exists.

## Batch 87

Added explicit payroll entitlement checks, scope-limited financial permissions and independent decisions. Server-side source reconstruction, composite tenant keys, database balance and snapshot checks, immutable postings, scoped exports, CSV controls and cumulative correction limits are covered by disposable tests. Review [accounting](ACCOUNTING.md) for lock order and treatment of sensitive evidence. Remaining risks include legacy Float evidence, unsupported stock and invoice mappings, imported statement confidentiality, hosted role configuration, ingress, recovery, legal review and sustained load. Keep exports and references out of logs.

## Batch 88 controls and residual evidence

The [assistant boundary](AI_ASSISTANT.md) restricts planning to one typed proposal, repeats tenant authorization, minimizes provider data and reserves usage before transmission. Check IP trust, egress, unknown outcomes, rate controls and audit immutability in staging. The server signs the exact checkout for five minutes and rechecks current state. Verify stale and duplicate requests, grant revocation and independent credit approval. [External evidence](BATCH_89_RELEASE_MATRIX.md) remains open.
