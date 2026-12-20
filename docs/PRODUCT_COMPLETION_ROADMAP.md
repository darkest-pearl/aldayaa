# Product completion roadmap

Batch 77 builds on reviewed Batch 76 revision b5a5f0b. Both releases remain gated. [Routes](ROUTE_INVENTORY.md) lists every entry point. [Release gates](RELEASE_ACCEPTANCE_CRITERIA.md) define what still needs proof.

## Commercial assessment

A restaurant can submit interest. An operator can qualify that lead and separately create a restaurant, initialize its profile and settings, provision starter content and assign an owner. There is no durable path from a qualified lead to an accepted quotation, payment, module grant and renewal. Selling access now would require manual steps outside the product with no reliable payment-to-access reconciliation.

The [original plan](MULTITENANT_ARCHITECTURE_PLAN.md) describes singleton demo data. The project has since adopted the slug routing option, a Restaurant root, tenant-specific profile/settings, RestaurantUser accounts, separate staff sessions and scoped operational APIs. Batch 77 adds database ownership enforcement, pending reconciliation and release. AdminUser still spans platform control and demo operations. The payment boundary, refund plan and provider checklist describe future contracts.

## Evidence by capability

Implemented means an end-to-end code path with identified behavior, limited to the named capability. Runtime verification required means substantial implementation exists but the critical workflow lacks representative execution here. A source check or working navigation alone earns no completion credit.

| Capability | Assessment | Evidence and limit |
| --- | --- | --- |
| Prospect application | Implemented | GatewayLeadForm sends validated leads, package interest and honeypot to gateway/leads. Concurrent HTTP tests confirm persistence responses and throttling. |
| Platform lead triage | Runtime verification required | GatewayLeadsClient and ADMIN collection/item handlers support filters, notes, follow-up and NEW through ARCHIVED. Exercise operator handoff in staging. |
| Gateway editor, platform packages and platform settings | Placeholder | Three PlatformRoadmapPlaceholder pages. Marketing examples have no price books. |
| Custom quotation, revisions, tax, approval and acceptance | Missing | No versioned offer, acceptance or conversion record. |
| Onboarding and provisioning | Partially implemented | Four guarded client-restaurants actions. Creation, initialization, starter data and owner creation remain separate. No paid entitlement linkage, retry ledger or compensating workflow. |
| Admin and staff sign-in | Implemented | Live DB revalidation and two Chromium flows. No self-service recovery, MFA or per-device session management. |
| Tenant identity and isolation | Partially implemented | Two-tenant tests exercise composite foreign keys, tenant-local SKUs and table slugs, scoped access, selective parent deletion and paused owner history. Live reconciliation and lifecycle approval remain open. |
| Branding, settings, hours, public site, gallery and menu | Partially implemented | Slug context, content CRUD, demo announcements and tenant menu read/write tests. No domain mapping or complete feature policy. Verify images, links, schedules and fallback copy. |
| Module catalog, provisioning and upgrades | Partially implemented | JSON profile flags gate selected public paths and demo modules. Tenant staff management APIs do not establish purchased access. No paid entitlements. |
| Reservations | Partially implemented | HTTP creation and disabled-module denial tested. Tenant reference/phone lookup and cancellation exist. Verify local time, concurrency, capacity and communications. |
| Customer orders | Implemented | Server pricing, tenant ownership, phone/reference lookup and conditional cancellation exercised together. No card capture. |
| QR tables | Runtime verification required | Active table, slug, QR token and module checks in table pages and public order handler. Test printed links and rotations. |
| Assisted entry | Partially implemented | Demo staff order route and client. No equivalent tenant checkout workflow. |
| Kitchen and status transitions | Runtime verification required | Scoped queue, conditional updates and status rules. Test two simultaneous operators through completion. |
| Inventory | Implemented | Item and movement endpoints, low-stock calculations and guard against concurrent withdrawal. Larger stock workflows still require load tests. |
| Recipes and consumption | Partially implemented | Ingredient mapping, preview and manual transactional application with duplicate guard. Automatic depletion absent. |
| Suppliers and purchase requests | Runtime verification required | Local tests exercise request creation and concurrent receiving with stock checks. Verify supplier edits, retries and reconciliation in staging. |
| Purchase invoices and manual payments | Runtime verification required | Local tests cover invoice creation and concurrent payment recording. Verify voids and reconciliation. These record vendor obligations only. |
| Reports and audit | Partially implemented | Period summaries and restricted audit/event lists. Coverage gaps, retention, tamper resistance, alerting and exports remain. |
| Provider integration and refunds | Partially implemented | Planned/disabled settings and provider event uniqueness with read-only review. Signed webhook intake, processing, settlement, refund execution and reconciliation missing. |
| SaaS purchase, renewal, proration and cancellation | Missing | No checkout, subscriptions, invoices for SaaS access, lifecycle scheduler or grace policy. |
| Communications | Partially implemented | Demo contact and ready-message code. Provider delivery unverified. No tenant notification service or retry queue. |
| Staff payroll, attendance, cash reconciliation, tax reporting, AI ordering | Missing | Module keys do not supply workflows. |
| Operational readiness | Partially implemented | CI, isolated regression suite and runbooks exist. Live recovery, scale, observability and incident response drills outstanding. |

## Sequence

1. **Batch 76** requires protected isolated hosted testing, coordinated credential retirement, backup verification and a controlled migration before production promotion.
2. **Batch 77** requires a separate approved real-data audit, evidence-based reconciliation, lock measurements, recovery practice and approval of the PAUSED owner read policy. Follow the [tenant runbook](TENANT_INTEGRITY_RUNBOOK.md).
3. **Batch 78** should centralize role and lifecycle checks across APIs, jobs, pages and server actions. Recheck state in critical transactions, test stale sessions on reactivation and bound remaining reports. Define auditable grants before connecting payments.
4. Build lead conversion and immutable quote revisions, currency and tax snapshots, expiry, approvals and explicit acceptance. Define the exact purchased module set.
5. Add sandbox checkout, verified event processing, reconciliation and retry-safe provisioning with first-owner invitation and recovery.
6. Complete renewals, modifications, suspension, refunds, retention and support workflows. Run the full lifecycle, failure drills and limited pilot before general sale.
