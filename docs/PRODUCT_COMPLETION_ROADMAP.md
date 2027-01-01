# Product completion roadmap

Batch 97 extends the Batch 96 baseline ca8d9e95. See the [current completion register](COMPLETION.md) for evidence, local measurements, professional gates and the [36-service evaluation plan](BATCH_98_EVALUATION.md). The earlier 76 through 82 integration was dff90e4d. Main is the integration baseline. Production is the separately authorized release branch. See [development and release separation](DEVELOPMENT.md). All releases remain gated. [Routes](ROUTE_INVENTORY.md) lists every entry point. [Release gates](RELEASE_ACCEPTANCE_CRITERIA.md) define what still needs proof.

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
| Branding, settings, hours, public site, gallery and menu | Partially implemented | Slug context, content CRUD, demo announcements and tenant menu read/write tests. Tenant media, DNS proof and domain routing tested locally. External DNS, content translation and accessibility review remain open. |
| Module catalog, provisioning and upgrades | Partially implemented | [Catalog and grant controls](COMMERCIAL_ACCESS.md) enforce scoped manual, trial and demo access with dependencies and audit. Verified paid provisioning and upgrades remain open. |
| Reservations | Locally verified | Local scheduling, capacity, party size, confirmation and cancellation. Verify settings at each tenant. |
| Customer orders | Implemented | Server pricing, tenant ownership, phone/reference lookup and conditional cancellation exercised together. No card capture. |
| QR tables | Locally verified | Scoped links, rotation, occupancy and settlement. Verify real printed scans. |
| Assisted entry | Locally verified | Tenant waiter and counter entries, notes and change requests. No live checkout. |
| Kitchen and status transitions | Locally verified | Versioned queue, prep timestamps and duplicate transition denial. |
| Inventory | Implemented | Item and movement endpoints, low-stock calculations and guard against concurrent withdrawal. Larger stock workflows still require load tests. |
| Recipes and consumption | Locally verified | Snapshot, automatic or manual application, shortages and compensating movements. |
| Suppliers and purchase requests | Runtime verification required | Local tests exercise request creation and concurrent receiving with stock checks. Verify supplier edits, retries and reconciliation in staging. |
| Purchase invoices and manual payments | Locally verified | Split receipt allocation, concurrent payment recording, voids and credits. Verify independent vendor statements. These record vendor obligations only. |
| Reports and audit | Partially implemented | Period summaries and restricted audit/event lists. Coverage gaps, retention, tamper resistance, alerting and exports remain. |
| Provider integration and refunds | Contract-tested | Signed commercial events, capture, approved refunds and reconciliation tested against a local contract. Merchant verification and payouts remain open. |
| SaaS purchase, renewal, proration and cancellation | Partially implemented | Sandbox recurring collection, scheduled revisions, service invoices, cancellation and recovery. Legal policies and merchant acceptance remain open. |
| Customer receivables and planning | Locally verified | [Controlled invoicing, credits, allocations and budget amendments](COMPLETION.md). Independent professional acceptance pending. |
| Digital workforce | Synthetic evaluation | 36 native definitions, eight external reviews and one hybrid comparison. No qualified commercial agents. |
| Privacy administration | Synthetic evaluation | Versioned boundaries, holds, request routing and isolated closed-applicant tests. Production policy and erasure pending. |
| Communications | Partially implemented | Tenant simulation and consent checks. Real operational delivery is disabled. |
| Cash reconciliation | Locally verified | Cash and terminal collections, shift count, independent correction, approval and immutable snapshots. Post-close discrepancies are evidence only. |
| Workforce | Locally verified | [Employee records, schedules, time, leave and payroll](WORKFORCE.md). Local MFA, browser and restore tests. Employment policy and external review outstanding. |
| Tax reporting | Locally verified | Versioned line treatment, credit allocation and exact confirmation. Professional approval pending. |
| AI ordering | Synthetic and contract verification | [Assistant](AI_ASSISTANT.md) and all 21 keys available in source. No external model acceptance. |
| Operational readiness | Partially implemented | CI, isolated regression suite and runbooks exist. Live recovery, scale, observability and incident response drills outstanding. |

## Historical integration and outstanding release gates

1. **Batch 76** requires protected isolated hosted testing, coordinated credential retirement, backup verification and a controlled migration before production promotion.
2. **Batch 77** requires a separate approved real-data audit, evidence-based reconciliation, lock measurements, recovery practice and approval of the PAUSED owner read policy. Follow the [tenant runbook](TENANT_INTEGRITY_RUNBOOK.md).
3. **Batch 78** requires reviewed per-restaurant transition mappings, commercial policy approval and isolated workload testing. Rehearse the [migration and access checks](COMMERCIAL_ACCESS.md). Keep branch deployment disabled.
4. **Batch 79** needs review of commercial identity, delivery, quotation terms, pricing, retention and onboarding. See [invitation security](CUSTOMER_IDENTITY.md).
5. **Batch 80** requires [integrated review](INTEGRATION_76_80.md), delegated access sign-off, a verified mail relay, MFA recovery drill, policy approvals and trial rules.
6. **Batch 81** requires credentialed verification of the [sandbox contract](PAYMENT_INTEGRATION_81.md), independent worker and migration review, owner sign-off and a staff recovery drill.
7. **Batch 82** covers the [subscription lifecycle](PAYMENT_INTEGRATION_81.md#batch-82-contract), renewal consent, period keys, cancellation, adjustment policy and payout comparison.
8. **Batch 83** adds [local acceptance](LOCAL_ACCEPTANCE.md), [tenant publishing and Arabic](BRANDING_LOCALIZATION.md), [custom domains](CUSTOM_DOMAINS.md), [worker grants](WORKER_PRIVILEGES.md) and collection safeguards. Its migration remains pending outside disposable tests.
9. **Batch 84** integrated [restaurant operations](RESTAURANT_OPERATIONS.md), role-specific service, assisted ordering, kitchen and inventory automation. Printed table links, representative load and hosted drills remain open.

## Batch 85

Implemented manual drawer reconciliation, compensating collection approvals, stock controls, replenishment, partial receiving, supplier comparisons, bilingual publishing and a synthetic communications queue. CASH_RECONCILIATION, ANNOUNCEMENTS and CONTACT_WHATSAPP are available through explicit grants. The combined INSIGHTS product retains its dependency graph. Local rehearsals are evidence of implementation only.

Next prioritize independently approved staging, restore and worker drills, provider identity verification and acceptance, and longer-running multi-register and supplier accounting review. Production, real delivery, payment processing and merchant policies remain gated.

## Batch 86 and next work

All three workforce capabilities are available for explicit tenant grants. This is source availability. External launch still requires the [release gates](RELEASE_ACCEPTANCE_CRITERIA.md). Batch 86 identified the need for reconciled accounting journals, closed-period exceptions, authorized aggregate labor costs by department and currency, hosted restoration, tenant isolation and independently verified settlement. No live transactions, messages or salary payments are enabled.

## Batch 87 and next work

[Restaurant books](ACCOUNTING.md), [tax reports](TAX_REPORTING.md), [financial analysis](FINANCIAL_METRICS.md) and post-employment corrections are available for controlled rehearsal. Use synthetic policies only. Batch 88 added split receipt allocations, supplier credits, case references and fiscal independence. Use the [Batch 89 release matrix](BATCH_89_RELEASE_MATRIX.md) for every catalog route and remaining prerequisite. All production release gates remain open.
