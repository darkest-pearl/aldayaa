# Product completion roadmap

Batch 76 assesses main b1bda89cd732425a55242e0603d2d7810c2fd182 plus the security changes here. [Routes](ROUTE_INVENTORY.md) lists every entry point. [Release gates](RELEASE_ACCEPTANCE_CRITERIA.md) define what still needs proof.

## Commercial assessment

A restaurant can submit interest. An operator can qualify that lead and separately create a restaurant, initialize its profile and settings, provision starter content and assign an owner. There is no durable path from a qualified lead to an accepted quotation, payment, module grant and renewal. Selling access now would require manual steps outside the product with no reliable payment-to-access reconciliation.

The [original plan](MULTITENANT_ARCHITECTURE_PLAN.md) describes singleton demo data. The project has since adopted the slug routing option, a Restaurant root, tenant-specific profile/settings, RestaurantUser accounts, separate staff sessions and scoped operational APIs. Its rule that restaurant-owned data always has a restaurant context remains unfinished at the database level. AdminUser still spans platform control and demo operations. The payment boundary, refund plan and provider checklist describe future contracts.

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
| Tenant identity and isolation | Partially implemented | Two-tenant tests reject foreign writes, slug mismatch and a corrupt relation. Nullable owners and single-key foreign keys remain. |
| Branding, settings, hours, public site, gallery and menu | Partially implemented | Slug context, content CRUD, demo announcements and tenant menu read/write tests. No domain mapping or complete feature policy. Verify images, links, schedules and fallback copy. |
| Module catalog, provisioning and upgrades | Partially implemented | JSON profile flags gate selected public paths and demo modules. Tenant staff management APIs do not establish purchased access. No paid entitlements. |
| Reservations | Partially implemented | HTTP creation and disabled-module denial tested. Tenant reference/phone lookup and cancellation exist. Verify local time, concurrency, capacity and communications. |
| Customer orders | Implemented | Server pricing, tenant ownership, phone/reference lookup and conditional cancellation exercised together. No card capture. |
| QR tables | Runtime verification required | Active table, slug, QR token and module checks in table pages and public order handler. Test printed links and rotations. |
| Assisted entry | Partially implemented | Demo staff order route and client. No equivalent tenant checkout workflow. |
| Kitchen and status transitions | Runtime verification required | Scoped queue, conditional updates and status rules. Test two simultaneous operators through completion. |
| Inventory | Implemented | Item and movement endpoints, low-stock calculations and guard against concurrent withdrawal. Larger stock workflows still require load tests. |
| Recipes and consumption | Partially implemented | Ingredient mapping, preview and manual transactional application with duplicate guard. Automatic depletion absent. |
| Suppliers and purchase requests | Runtime verification required | Scoped supplier/request CRUD, receiving transaction and inventory movements. Verify retries, duplicate receiving and reconciliation. |
| Purchase invoices and manual payments | Runtime verification required | Invoice lines, balance summaries, payment and void handlers. These record vendor obligations only. |
| Reports and audit | Partially implemented | Period summaries and restricted audit/event lists. Coverage gaps, retention, tamper resistance, alerting and exports remain. |
| Provider integration and refunds | Partially implemented | Planned/disabled settings and provider event uniqueness with read-only review. Signed webhook intake, processing, settlement, refund execution and reconciliation missing. |
| SaaS purchase, renewal, proration and cancellation | Missing | No checkout, subscriptions, invoices for SaaS access, lifecycle scheduler or grace policy. |
| Communications | Partially implemented | Demo contact and ready-message code. Provider delivery unverified. No tenant notification service or retry queue. |
| Staff payroll, attendance, cash reconciliation, tax reporting, AI ordering | Missing | Module keys do not supply workflows. |
| Operational readiness | Partially implemented | CI, isolated regression suite and runbooks exist. Live recovery, scale, observability and incident response drills outstanding. |

## Sequence

1. **Batch 77** should inventory real ownership exceptions under separate approval, reconcile them, add composite ownership constraints and test direct API and relational boundaries. See the [register](SECURITY_REMEDIATION_REGISTER.md).
2. Establish one server-side module policy for pages, actions, APIs, dashboards and background work. Define PAUSED and ARCHIVED behavior. Introduce auditable manual grants before attaching purchase events.
3. Build lead conversion and immutable quote revisions, currency and tax snapshots, expiry, approvals and explicit acceptance. Define the exact purchased module set.
4. Add sandbox checkout, verified event processing, reconciliation and retry-safe provisioning with first-owner invitation and recovery.
5. Complete renewals, modifications, suspension, refunds, retention and support workflows. Run the full lifecycle, failure drills and limited pilot before general sale.
