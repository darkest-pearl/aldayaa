# Product completion roadmap

Batches 76 through 81 integrated at 840582c7. Batch 82 adds sandbox subscription management. See [development and release separation](DEVELOPMENT.md). All releases remain gated. [Routes](ROUTE_INVENTORY.md) lists every entry point. [Release gates](RELEASE_ACCEPTANCE_CRITERIA.md) define what still needs proof.

## Commercial assessment

The gateway accepts customized applications. Operators can review scope and issue immutable offers. A verified recipient can accept or decline and follow onboarding. The encrypted outbox and coordinated trial or manual activation are exercised locally. Live delivery, approved legal policy, merchant testing, external payout reconciliation and production renewal remain open.

The [original plan](MULTITENANT_ARCHITECTURE_PLAN.md) describes singleton demo data. The project has since adopted the slug routing option, a Restaurant root, tenant-specific profile/settings, RestaurantUser accounts, separate staff sessions and scoped operational APIs. Batch 77 adds database ownership enforcement, pending reconciliation and release. AdminUser now separates demo and platform permissions. The payment boundary, refund plan and provider checklist describe future contracts.

## Evidence by capability

Implemented means an end-to-end code path with identified behavior, limited to the named capability. Runtime verification required means substantial implementation exists but the critical workflow lacks representative execution here. A source check or working navigation alone earns no completion credit.

| Capability | Assessment | Evidence and limit |
| --- | --- | --- |
| Prospect application | Implemented | Gateway compares published revisions, prices options server-side and snapshots the selected version and requested keys. Chromium checks price tampering. |
| Platform lead triage | Runtime verification required | GatewayLeadsClient and sales-authorized collection/item handlers support filters, notes, follow-up and NEW through ARCHIVED. Exercise operator handoff in staging. |
| Platform packages | Implemented | OWNER or FINANCE creates, revises, publishes and archives immutable offers with exact setup, monthly and annual prices. |
| Gateway editor and platform settings | Implemented | Versioned settings, public content, draft preview and restore. See [operations](PLATFORM_OPERATIONS.md). |
| Custom quotation and acceptance | Implemented with synthetic delivery | [State matrix and pricing](QUOTATIONS_AND_AGREEMENTS.md). Requires reviewed legal text, discount and tax policies. |
| Onboarding and provisioning | Partially implemented | [Paused preparation and first-owner invitation](ONBOARDING_RUNBOOK.md). Owner-authorized manual and trial activation. Verified sandbox payments can activate initial service. Live delivery remains gated. |
| Admin and staff sign-in | Implemented | Live DB revalidation and two Chromium flows. Platform MFA and scoped recovery. Tenant MFA is opt-in. Mandatory cutover and per-device sessions are pending. |
| Tenant identity and isolation | Partially implemented | Two-tenant tests exercise composite foreign keys, tenant-local SKUs and table slugs, scoped access, selective parent deletion and paused owner history. Live reconciliation and lifecycle approval remain open. |
| Branding, settings, hours, public site, gallery and menu | Partially implemented | Slug context, content CRUD, demo announcements and tenant menu read/write tests. No domain mapping. Verify images, links, schedules and fallback copy. |
| Module catalog, provisioning and upgrades | Partially implemented | [Catalog and grant controls](COMMERCIAL_ACCESS.md) enforce scoped manual, trial and demo access with dependencies and audit. Verified paid provisioning and upgrades remain open. |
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
| Provider integration and refunds | Partially implemented | Signed commercial events, capture, approved refunds and reconciliation tested against a local contract. Merchant verification and payouts remain open. |
| SaaS purchase, renewal, proration and cancellation | Partially implemented | Sandbox recurring collection, scheduled revisions, service invoices, cancellation and recovery. Legal policies and merchant acceptance remain open. |
| Communications | Partially implemented | Demo contact and ready-message code. Provider delivery unverified. No tenant notification service or retry queue. |
| Staff payroll, attendance, cash reconciliation, tax reporting, AI ordering | Missing | Module keys do not supply workflows. |
| Operational readiness | Partially implemented | CI, isolated regression suite and runbooks exist. Live recovery, scale, observability and incident response drills outstanding. |

## Sequence

1. **Batch 76** requires protected isolated hosted testing, coordinated credential retirement, backup verification and a controlled migration before production promotion.
2. **Batch 77** requires a separate approved real-data audit, evidence-based reconciliation, lock measurements, recovery practice and approval of the PAUSED owner read policy. Follow the [tenant runbook](TENANT_INTEGRITY_RUNBOOK.md).
3. **Batch 78** requires reviewed per-restaurant transition mappings, commercial policy approval and isolated workload testing. Rehearse the [migration and access checks](COMMERCIAL_ACCESS.md). Keep branch deployment disabled.
4. **Batch 79** needs review of commercial identity, delivery, quotation terms, pricing, retention and onboarding. See [invitation security](CUSTOMER_IDENTITY.md).
5. **Batch 80** requires [integrated review](INTEGRATION_76_80.md), delegated access sign-off, a verified mail relay, MFA recovery drill, policy approvals and trial rules.
6. **Batch 81** requires credentialed verification of the [sandbox contract](PAYMENT_INTEGRATION_81.md), independent worker and migration review, owner sign-off and a staff recovery drill.
7. **Batch 82** covers the [subscription lifecycle](PAYMENT_INTEGRATION_81.md#batch-82-contract), renewal consent, period keys, cancellation, adjustment policy and payout comparison.
8. **Batch 83** should rehearse protected staging, isolated merchant verification, delivery and worker privileges, settlement comparison, refund disposition, retention and support workflows. Run the full lifecycle, failure drills and limited pilot before general sale.
