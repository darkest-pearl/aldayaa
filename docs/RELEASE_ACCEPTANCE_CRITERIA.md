# Release acceptance criteria

## Batch 98 verification status

| Gate | Evidence and outstanding work |
|---|---|
| Source | 21 SaaS modules and 36 services retained. No additional roles or live activation |
| Synthetic | [45 service and mode results](EVALUATION_RESULTS.md) across 810 decisions. [Rubric and limits](EVALUATION_METHOD.md) |
| Independent review | English, Arabic, professional and model acceptance pending |
| Infrastructure | Local recovery and worker exercises only. Hosted pool, ingress, supervision and restoration pending |
| Providers | Synthetic summaries only. No live connector, spend or model qualification |
| Pilot | [Observation protocol and cost scenarios](PILOT_READINESS.md) proposed. Enrollment and acceptance pending |
| Commercial | Separate owner authorization required. No price or release approved |

**Commercial release remains blocked.** Source integration remains separate from release authorization. Record the tested revision, environment, evidence and accountable reviewer for each open gate.

## Batch 83 verification

Use the [readiness checklist](READINESS_83.md) and [owner walkthrough](LOCAL_ACCEPTANCE.md). Require the three controlled collection races, bounded customer history, role denials, queue cleanup, segregated backup restore, tenant image authorization, synthetic DNS and host rejection, keyboard focus and persistent RTL at desktop and mobile sizes. Compare the generated route inventory to the production build. Independently verify hosted backups, provider settlement, client IP forwarding, TLS, MFA recovery and editorial approval before launch.

## Batch 82 verification

Require the [integration workflow](DEVELOPMENT.md) and [sandbox procedures](PAYMENT_INTEGRATION_81.md#batch-82-contract). Reproduce migration on empty and upgraded databases, preserve paid identities, compare restored rows, and exercise the customer and finance portals. Prove the initial payment cannot authorize renewal. Require a separate capture for each period through month-end, leap-year, concurrency, interruption, failed retry, withdrawal, replacement card, change, cancellation, dispute and trial review. Verify nonproduction grants disappear without the marker. Exercise delayed signed events, account and currency mismatches, stale sessions and MFA. Compare settlement observations to a merchant export and independent bank evidence before release.

Contract tests alone leave merchant, legal, tax, policy, hosted role, delivery and operational acceptance open. Do not promote main.

## Reproduce the branch checks

Use .nvmrc, an isolated checkout without live environment files, and PostgreSQL 15+ client/server tools on PATH. Use only a loopback placeholder for CLI validation, for example the value in the [workflow](../.github/workflows/ci.yml). The integration harness creates its own cluster and applies the ordered SQL files there. It ignores caller database URLs and never runs seed.

```sh
npm ci
npx prisma validate
npx prisma generate
npm run lint
npm test
npm run build
node scripts/smoke-hardening.js
npm run routes -- --build
git diff --exit-code -- docs/ROUTE_INVENTORY.md
npx playwright install chromium
npm run test:integration
node scripts/acceptance.js --check
npm audit
git diff --check
git diff --cached --check
```

| Gate | Evidence required | Local Batch 76 |
| --- | --- | --- |
| Reproducible dependencies | Clean install, schema validation, client generation and full dependency audit | Passed, zero advisory findings. Peer warnings recorded in register. |
| Build and lint | Production build, explicit ESLint command, no errors | Passed with warnings. Track React loader refactors separately. |
| Source invariants | Smoke assertions plus filesystem inventory matching build manifest | 67 groups, 58 pages and 86 API paths. These checks inspect code. |
| Token and input validation | Reject bad signing configuration, malformed and expired claims, wrong scope, oversized or malformed JSON | Four Node unit tests including UTF-8 password limits. |
| API and database behavior | Fresh cluster, all migrations, real HTTP, two tenants, role changes, resets, deletion, deactivation, rate and race checks | Twelve API/database cases including logout replay and outages, credential compatibility, demo order verification, corrupt parent association, concurrent cancellation and stock withdrawal. |
| Browser sessions | Protected navigation, login, database revocation, return to login | Three Chromium journeys covering desktop and mobile logout, deactivation and public demo cancellation and tracking. |
| Remote reproducibility | GitHub Actions green at proposed head | Check PR status. Local runs cannot substitute. |

## Batch 77 evidence and gates

The table above records the Batch 76 baseline. Batch 77 adds three migrations and keeps these regression paths. The expanded run covered seven unit tests, 21 integration cases including three Chromium journeys (22 passes counting the parent test), 67 smoke groups, 58 pages, 86 API paths and 141 HTTP handlers. The disposable cluster exercises a blocked migration, explicit fixture reconciliation and retry, the audit CLI, all six selective null actions, duplicate and foreign keys, paused owner pagination, archived denial, receiving, payments and recipe contention. Lint warnings, six Prisma SetNull warnings and a pg concurrent query deprecation remain tracked. Review the actual migration SQL on upgrades.

- Require the [ownership and recovery gates](TENANT_INTEGRITY_RUNBOOK.md) including zero blocking findings, reviewed attribution, tested PostgreSQL version, measured lock duration and restore verification. Local fixtures provide no evidence of actual legacy row counts.
- Obtain approval of the PAUSED policy, test in-flight work and measure remaining unbounded reads. Confirm support visibility and role transitions.
- Batches 76 through 82 are merged. Continue verifying deployment suppression at project and repository level.

## Batch 78 evidence and gates

The isolated production build exercises 31 migrations, 8 unit tests, 27 integration cases including five Chromium journeys (28 passes counting the parent), 67 smoke groups and the [route matrix](ROUTE_INVENTORY.md) against the build manifest. The matrix lists 58 pages, 88 API paths and 144 handlers. Tests cover role and tenant denial, trial expiry, queued writes during suspension, revocation, immutable prices, browser price tampering, invalid dependencies, unavailable modules, archival and index plans with revoked history. The test fixtures simulate different module sets without creating purchases.

- Verify a ready PR against the current main and checks on its exact candidate.
- Rehearse [migration 30 and the existing tenant transition](COMMERCIAL_ACCESS.md) with explicit grants, a zero-grant account and no production credentials. Verify permissions, price preservation, expiry and recovery under hosted concurrency.
- Obtain approval for the dependency graph, grant policy, existing access mappings, role boundaries and pause behavior. Keep commerce disabled until quotation, verified payment and reconciliation are separately implemented and accepted.

## Before production release

- Follow the [release procedure](DEPLOYMENT_RUNBOOK.md). Verify staging isolation and control automatic promotion before updating production.

- Review the migration separately, compare the actual schema with migration history, rehearse on a sanitized copy, confirm backup restore and check lock duration and rollback. No live data was consulted for this baseline.
- Confirm old cookies fail, host-only login and logout work, each role retains intended access and the origin and client IP controls work behind the actual edge. Prove the origin cannot be reached directly. Check the [configuration and failure modes](SECURITY_REMEDIATION_REGISTER.md).
- Verify production-like PostgreSQL TLS, pool limits, lock contention, limiter cleanup and availability under parallel workers. Trigger controlled limiter failure in staging and confirm 503 without an application write.
- Verify all original public, platform, demo and tenant journeys including file uploads, mobile navigation, QR, orders, reservation dates, inventory, procurement, reports and supported integrations with test accounts. Capture browser, API and database outcomes for successful and denied paths.

## Before accepting paying tenants

- **Isolation** requires zero unexplained null owners, orphans, mixed-tenant joins or duplicate local keys. The database must reject foreign links and tests must cover every tenant-owned model, nested write, report, cache and read-only role.
- **Commercial lifecycle** requires a qualified prospect to receive and accept a versioned quote. Successful verified payment must provision exactly the accepted modules once. Failed or duplicate requests and events must leave no partial access. Demonstrate renewal, modification, cancellation, grace, refund and reconciliation.
- **Entitlements** require one authoritative policy across pages, APIs, actions and jobs, including downgrade and stale-session tests. Verify demo access is never a substitute for a missing tenant.
- **Reliability** requires agreed capacity and latency targets, bounded queries, representative load and failover tests, and proven restoration against agreed recovery objectives. Document incident ownership and alerts.
- **Account security** requires MFA and secure self-service account recovery, including verified ownership, expiring single-use recovery and session revocation.
- **Operations** require audited privileged actions, account recovery and key rotation drills, secret and PII redaction, retention and deletion policies, monitoring and support escalation. Get product and security sign-off on unresolved risks.

## Batch 79 evidence and gates

Run the above workflow against the exact head with 32 migrations, the generated [route matrix](ROUTE_INVENTORY.md), 8 unit tests, 67 hardening groups and 30 integration cases plus the parent suite. The production build contains 60 pages and 90 API paths with 148 HTTP handlers. Six Chromium journeys include a desktop draft, print media isolation, mobile access and decline. API checks cover invitation and offer expiry, replay, concurrent acceptance, supersession, tenant collision, retry and duplicate owner redemption. Synthetic invitations use only test-runner IPC.

- Preserve the ordered 76 through 79 review stack and branch deployment suppression. Retain the production release hold.
- Review [quote states](QUOTATIONS_AND_AGREEMENTS.md), operator roles, contact verification, identity recovery, delivery security, pricing, tax and terms before external use. Approve the accountable signer and accepted evidence.
- Rehearse [recovery](ONBOARDING_RUNBOOK.md), owner activation and cancellation with independent synthetic accounts. Verify no paid grant or activation follows acceptance. Prove isolation, lock budgets, throttling and log redaction on the selected hosting stack.

## Batch 80 review gates

- Reproduce [the consolidated rehearsal](INTEGRATION_76_80.md) with pg_dump and pg_restore on PATH. Verify legacy records, immutable agreements, MFA replay and recovery, denied escalation, worker retries, activation rollback, tenant isolation and expiry behavior.
- Require owner sign-off on operator assignments, terms, currency, discounts, tax, manual and trial authorization, contact verification, consent, retention and suspension. Complete staff MFA or explicitly resolve its launch risk.
- Demonstrate independent hosted staging, secure ingress, runtime and worker database privileges, MFA vault restoration, relay redaction and deduplication, failure alerts, backup recovery and incident procedures before release. No paid activation approval is implied.

## Batch 81 financial gate

Require the [contract rehearsal](PAYMENT_INTEGRATION_81.md#verification-and-release-gate) on empty and upgraded databases. Confirm replay denial, independent domain uniqueness, missing-event polling, captured payment recovery without recollection, correct trial conversion, preserved revocations and separate refund approval. Verify the backup preserves immutable evidence. Repeat with an approved test merchant, real hosted sandbox URLs, signed sandbox delivery, delayed outcomes and provider-side reconciliation before release. Exercise a failed worker, monitor backlog and measure load. Obtain decisions on billing anchors, trial credit, invoicing, consent, tax, refunds, disputes, retention and staff MFA enforcement. Live collection remains disabled.

## Restaurant operations gate

Run [local acceptance](LOCAL_ACCEPTANCE.md) against the ordered SQL and production build. Require independent permission and grant denial, revoked sessions, tenant-safe draft images, exact snapshots and historical review, retry-safe placement, one session per table, serialized kitchen and stock updates, no stock restoration on cancel, capacity races and separate currency totals. Confirm no real delivery or diner processor access. Compare queued consent and cancellation results. Review [policy defaults](RESTAURANT_OPERATIONS.md) with the operator, test physical QR print and rotation, large menus, staffing, data retention, time zones, low stock, correction approvals and backup restoration before rollout. All prior hosted acceptance gates remain open.

## Batch 85

Require the disposable [owner walkthrough](LOCAL_ACCEPTANCE.md), browser access to all three administrator areas, concurrent cash approvals and closing, partial receipt and return bounds, consent withdrawal and worker failure recovery. Compare generated inventory with the build. Reapply roles and verify denied access in a restored isolated target. Confirm no new deployment and unchanged production ref. Obtain separate approval for hosted PostgreSQL with trusted ingress, TLS and pooling, external backup restore, Stripe sandbox, communications provider and destination proof, retention, merchant and business terms. Local results do not waive these gates.

## Batch 86 workforce and outstanding gates

Require the [owner rehearsal](LOCAL_ACCEPTANCE.md) and the full integration workflow on a clean checkout. Record the candidate SHA. Confirm fresh and Batch 85 upgrade paths, restored evidence, non-owner worker denial, scope revocation, independent time and leave decisions, current MFA, duplicate finalization denial, private exports and mobile RTL. Check closed-shift discrepancies against unchanged NetCollection and snapshots. No posting is authorized.

Distinguish local application verification, synthetic Stripe contracts and real provider proof. Keep hosted staging, trusted ingress, independent recovery, sandbox merchant and settlement, destination verification, external delivery, accounting controls, load testing, owner pilot, accessibility and [employment policy approval](WORKFORCE_POLICY.md) open. Commercial launch and production migration require separate approval. Prior batch evidence below its original headings remains historical.

## Batch 87 finance

Require clean install and upgrade fixtures through Batch 75 and integrated Batch 86, restoration with immutable journals, workforce revocation and off-cycle tests, CPU and query plan rehearsal, cross-tenant denial, independent approvals, English and Arabic browser checks and balanced statements after credits and settlement. Review [accounting](ACCOUNTING.md), [metrics](FINANCIAL_METRICS.md) and [tax approval](TAX_REPORTING.md). Local evidence cannot close hosted, merchant, real provider sandbox, delivery, accountant, employment, production reconciliation, recovery or load gates. Authorize production separately.

## Batch 88 handoff

Apply the [Batch 89 matrix](BATCH_89_RELEASE_MATRIX.md) to the actual candidate. Keep external AI disabled until the [model, privacy and billing procedures](AI_ASSISTANT.md) are signed. Verify reporting grant loss preserves fiscal calculations. Reconcile mixed-rate credits, receipt allocations, approved supplier credits, historical references and opening balances. Obtain separate authorization for any production step.
