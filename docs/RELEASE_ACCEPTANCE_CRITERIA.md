# Release acceptance criteria

**Commercial release remains blocked.** Passing a batch review permits code review only. Record the tested revision, environment, evidence and accountable reviewer for each open gate.

## Reproduce the Batch 76 checks

Use .nvmrc, an isolated checkout without live environment files, and PostgreSQL client/server tools on PATH. Use only a loopback placeholder for CLI validation, for example the value in the [workflow](../.github/workflows/ci.yml). The integration harness creates its own cluster and applies the ordered SQL files there. It ignores caller database URLs and never runs seed.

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
npm audit
git diff --check
git diff --cached --check
```

| Gate | Evidence required | Local Batch 76 |
| --- | --- | --- |
| Reproducible dependencies | Clean install, schema validation, client generation and full dependency audit | Passed, zero advisory findings. Peer warnings recorded in register. |
| Build and lint | Production build, explicit ESLint command, no errors | Passed with warnings. Track React loader refactors separately. |
| Source invariants | Smoke assertions plus filesystem inventory matching build manifest | 67 groups, 58 pages and 86 API paths. These checks inspect code. |
| Token and input validation | Reject bad signing configuration, malformed and expired claims, wrong scope, oversized or malformed JSON | Three Node unit tests. |
| API and database behavior | Fresh cluster, all migrations, real HTTP, two tenants, role changes, resets, deletion, deactivation, rate and race checks | Six integration cases. Includes corrupt parent association, simultaneous cancellation and stock withdrawal. |
| Browser sessions | Protected navigation, login, database revocation, return to login | Chromium desktop platform account and mobile tenant staff. |
| Remote reproducibility | GitHub Actions green at proposed head | Check PR status. Local runs cannot substitute. |

## Before any deployment

- Review the migration separately, compare the actual schema with migration history, rehearse on a sanitized copy, confirm backup restore and check lock duration and rollback. No live data was consulted for this baseline.
- Confirm old cookies fail, host-only login and logout work, each role retains intended access and the origin and client IP controls work behind the actual edge. Prove the origin cannot be reached directly. Check the [configuration and failure modes](SECURITY_REMEDIATION_REGISTER.md).
- Verify production-like PostgreSQL TLS, pool limits, lock contention, limiter cleanup and availability under parallel workers. Trigger controlled limiter failure in staging and confirm 503 without an application write.
- Verify all original public, platform, demo and tenant journeys including file uploads, mobile navigation, QR, orders, reservation dates, inventory, procurement, reports and supported integrations with test accounts. Capture browser, API and database outcomes for successful and denied paths.

## Before accepting paying tenants

- **Isolation** requires zero unexplained null owners, orphans, mixed-tenant joins or duplicate local keys. The database must reject foreign links and tests must cover every tenant-owned model, nested write, report, cache and read-only role.
- **Commercial lifecycle** requires a qualified prospect to receive and accept a versioned quote. Successful verified payment must provision exactly the accepted modules once. Failed or duplicate requests and events must leave no partial access. Demonstrate renewal, modification, cancellation, grace, refund and reconciliation.
- **Entitlements** require one authoritative policy across pages, APIs, actions and jobs, including downgrade and stale-session tests. Verify demo access is never a substitute for a missing tenant.
- **Reliability** requires agreed capacity and latency targets, bounded queries, representative load and failover tests, and proven restoration against agreed recovery objectives. Document incident ownership and alerts.
- **Operations** require audited privileged actions, account recovery and key rotation drills, secret and PII redaction, retention and deletion policies, monitoring and support escalation. Get product and security sign-off on unresolved risks.
