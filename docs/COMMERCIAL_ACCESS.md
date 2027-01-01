# Commercial access and migration guide

Batch 78 builds on the corrected Batch 77 tree. See the [complete URL, method and role matrix](ROUTE_INVENTORY.md), [ownership runbook](TENANT_INTEGRITY_RUNBOOK.md) and [release gates](RELEASE_ACCEPTANCE_CRITERIA.md). This change does not approve any live access or pricing.

## Request decisions

1. Resolve the restaurant from the requested slug or the canonical demo pair. Public access requires ACTIVE or the exact demo identity in DEMO or ACTIVE. Platform sessions and restaurant staff sessions are separate. Revalidate token audience, account, session version, current role and restaurant binding before staff access. Take the owner ID from this result for every query and related ID. Composite keys enforce ownership on linked records.
2. [Policy](../src/lib/module-policy.js) maps tenant operations to feature keys and registers API paths with methods. Pages specify the operation in server code. Unknown keys, operations, methods and roles receive no permission. Page visibility alone cannot authorize an API call. Platform OWNER and FINANCE manage the catalog. ONBOARDING or OWNER can prepare a linked restaurant. Only OWNER can grant or activate. See the [permissions matrix](PLATFORM_OPERATIONS.md).
3. [Entitlement resolution](../src/lib/entitlements.js) joins the catalog to the scoped profile and current grants. Intersect implemented keys, availability, correct demo provenance, ACTIVE grant interval and configured preferences. Require every prerequisite recursively. Malformed preferences or missing profile yield no business modules. A missing or retired prerequisite or cycle excludes that branch and all its dependents. Independent modules stay usable. Existing offers are checked again including every optional module at display, estimation and submission. Invalid offers are withdrawn from sale without editing history. Profile defaults and browser state never establish a grant.
4. Apply lifecycle and role restrictions. ACTIVE owners and managers can write within effective modules. Only OWNER can change staff. SUPPORT is read-only and cannot inspect audit or provider events. PAUSED permits entitled OWNER reads only. All public operations including existing order tracking stay closed during pause pending approval. ARCHIVED blocks tenant business access and retains history. Keep sign-out and the authenticated account shell separate from reporting. Allow a paused owner to reach support and use [scoped recovery](INVITATION_RECOVERY.md). Workforce reads and writes both require an active tenant. Sandbox billing remains subject to the separate release gates.
5. Public references, phone checks, table tokens, origin checks, request limits and existing resource guards still apply. Platform creation, initialization, starter data and first owner actions recheck ADMIN. Starter content needs its corresponding modules. Commercial delivery and billing jobs use restricted database roles. New workers must establish an explicit principal and repeat the scoped operation check within their write transaction.

## Module matrix

The stable keys come from [FEATURE_KEYS](../src/lib/features.js). Migration 30 supplies the availability, descriptions and dependency edges. Only AVAILABLE keys may appear in customer packages. WEBSITE is required even for a trial. All other available keys can be included or separately priced. Listed prerequisites are direct, with transitive checks in every calculation.

| Key | Prerequisites | Protected work |
| --- | --- | --- |
| WEBSITE | Required base | Site, basic settings, profile, staff, audit and payment configuration or event review subject to role |
| MENU | WEBSITE | Menu pages, categories, dishes, site menu previews |
| GALLERY | WEBSITE | Gallery pages, categories, photos, site previews and demo photo count |
| RESERVATIONS | WEBSITE | Booking, lookup, cancellation and staff handling |
| ONLINE_ORDERING | MENU | Customer orders, tracking, cancellation and order management |
| TABLE_QR_ORDERING | ONLINE_ORDERING | Tables, QR links and table context at checkout |
| KITCHEN_QUEUE | ONLINE_ORDERING | Kitchen queue and status operations |
| INVENTORY | WEBSITE | Inventory items, balances, adjustments and movements |
| RECIPE_CONSUMPTION | INVENTORY, ONLINE_ORDERING | Recipe configuration, ingredient links, order preview and application. Consumption still requires valid recipe data |
| SUPPLIER_REQUESTS | INVENTORY | Suppliers, procurement requests and receipt into stock |
| INVOICE_TRACKING | SUPPLIER_REQUESTS | Vendor invoices and recording manual payments |
| INSIGHTS | KITCHEN_QUEUE, RECIPE_CONSUMPTION, INVOICE_TRACKING, RESERVATIONS, TABLE_QR_ORDERING | Combined operations dashboard and reports |
| EMPLOYEE_MANAGEMENT | WEBSITE | Employee records, work schedules, exceptions, leave and scoped self-service |
| ATTENDANCE | EMPLOYEE_MANAGEMENT | Clock evidence, independent correction and approved time |
| PAYROLL | EMPLOYEE_MANAGEMENT | Fixed pay without recorded hours. Hourly agreements and recorded work additionally require ATTENDANCE and finalized time |
| CASH_RECONCILIATION | ONLINE_ORDERING | Cashier shifts, approved corrections and reconciliation |
| ANNOUNCEMENTS | WEBSITE | Bilingual tenant banner and publishing controls |
| CONTACT_WHATSAPP | WEBSITE | Customer-initiated WhatsApp contact link |
| WAITER_ASSISTED_ORDERING | TABLE_QR_ORDERING | [Table and counter order entry](RESTAURANT_OPERATIONS.md) with operational permissions |
| TAX_REPORTS | WEBSITE | Independent policy approval and finance reports |
| AI_ORDERING | WEBSITE, MENU, ONLINE_ORDERING | [Customer proposals and authorized reporting](AI_ASSISTANT.md). External model acceptance pending |

All 21 keys are AVAILABLE after the Batch 88 migration. No price, agreement, existing package or customer grant changes. Management sources require their own grants and permissions. Platform allowance and tenant opt-in both start disabled. RETIRED is reserved for withdrawal. Before changing a dependency or retiring a module, review affected grants and offers and publish a consistent replacement graph in a reviewed migration. Do not rewrite historical versions.

Product review should confirm the base package, combined reports requiring all contributing modules, kitchen order sources, whether recipe configuration should become separate, demo-only capabilities, SUPPORT and PAUSED scope, trial limits and grace periods. Approve any new policy before rollout.

## Operator workflow

- In `/platform-admin/packages`, choose New package or edit an existing package. Set its name, description, supported currency, setup, monthly and annual fees, included modules and optional prices. Include prerequisites in the base or selectable set. Published requires available. Saving makes a new immutable revision. Concurrent edits require a reload. Archiving withdraws the offer and preserves all revisions.
- The gateway compares the latest published, available revisions. `/api/gateway/estimate` calculates server totals. `/api/gateway/leads` locks the current package, rechecks the version, dependencies and allowed extras and computes the price again. A stale or archived selection fails. The lead keeps the exact version, requested keys and indicative amounts. General inquiries can omit a package. Neither path creates a quote, subscription, payment or grant.
- Base amounts use BIGINT minor units. Options and application amounts use normalized decimal strings. The server uses BigInt for arithmetic and checks the maximum combined option price. See [currency rules](../src/lib/money.js). Each recurring interval is independently priced.
- Under Restaurant access, select the restaurant and inspect grants and audit history. Choose MANUAL with evidence or TRIAL with expiry. DEMO is exclusive to the canonical demo. Specify the time window, keys and reason, review the confirmation and enable configuration only when intended. Leave personal, financial and credential details out of reasons. Inspect the resulting audit entry and effective access.
- Grants cover startsAt inclusive to expiresAt exclusive, using PostgreSQL time. Future starts display as scheduled. Expiry takes effect without a job. Reject overlapping active or suspended terms and require prerequisites for the entire requested period. Suspended or revoked prerequisites disable dependent access immediately on the next decision. Resume requires valid prerequisites. Revocation and expiry are terminal. Neither status deletes business records.
- Changes and audit events commit together. The API accepts no paid source. A future verified subscription event needs idempotency, an agreement reference, exact version and module validation, and the same grant and locking service.

## Concurrency and performance

Server renders memoize the module set per restaurant only within the current request. There is no cross-request decision cache. Sensitive writes intentionally reload permissions. Staff writers acquire shared restaurant then account locks, validate current identity, role, lifecycle and operation and write with the transaction client. Public and demo writes recheck the restaurant, profile and modules under lock. Demo writes recheck the administrator. Grant changes lock the administrator, take an exclusive restaurant lock and update the parent tuple before changing grants or preferences. Lifecycle writers must take the same exclusive restaurant lock first. Previously authorized writes may finish before a waiting change. Writes queued behind it see the new state or a serialization conflict. Reauthorize the whole operation on retry.

The module join uses restaurant, state, module and start time. End time remains a residual filter. Grant and audit pages use restaurant, creation time and ID. Package revisions have a unique package and number index. The gateway caps offers at 50. The console returns up to 100 module definitions and 25 records per package, grant or audit page with bounded offsets. Restaurant search returns 25 matches. Grant scheduling rejects an overlap window exceeding 100 candidates. The integration test examines PostgreSQL plans for current grants and the first history page with 5,000 revoked fixture rows. Measure deep offsets, expired ACTIVE history, substring search, lock waits, query latency and pool utilization with representative staging load before expanding limits.

## Additive migration and compatibility

Apply [migration 30](../prisma/migrations/20261217010000_commercial_access/migration.sql) only after the three Batch 77 migrations and a successful recovery rehearsal on isolated PostgreSQL 15+. Use a direct migration role. Keep runtime DDL, diagnostic access, catalog definition changes, truncation and history mutation privileges disabled. Preserve SQL checks and triggers during future Prisma changes. Use ordered migration SQL, never schema push.

1. Verify backups and restore, check migration history, capture counts and inspect existing profiles with separate authorization. The transaction creates five tables and indexes, adds optional lead context with an empty requested list default and inserts only 21 module definitions. It creates no packages, grants, subscriptions or restaurant data. Confirm existing leads still resolve without versions. Check the six selective null keys and diagnostic ACL again.
2. **Do not switch existing tenants to this code without reviewed mappings.** Zero grants closes even WEBSITE. Prepare a separate approval record per restaurant containing evidence, ownership, configured keys, dependency closure, start, end, source, reason, approver and intended configuration changes. Never infer purchase from flags, old leads or demo activity.

| Existing group | Proposed mapping for review |
| --- | --- |
| Canonical demo | Explicit DEMO grants only for demonstrated modules and prerequisites. Confirm demo ID and slug together |
| Active client with documented access | Compare the documented set with implemented modules and preferences. Obtain approval for explicit MANUAL grants. LEGACY is reserved for a separately reviewed import |
| Evaluation client | Expiring TRIAL for the agreed subset and prerequisite window only |
| Unverified, paused or archived | Preserve history, hold new assignments and resolve evidence or lifecycle before cutover |

3. Rehearse using synthetic mappings. Compare allowed and denied operations, expiry, revocation and customer tracking. Review the access gap and maintenance window before any future rollout. No production import or assignment is part of this batch.
4. If the transaction fails, keep traffic gated, confirm rollback and reconcile migration history before retry. After commit preserve the added tables and immutable history. An older build ignores grants, so keep business traffic closed during recovery. Prefer a forward fix. Restore a verified backup in isolation and reconcile intervening writes before any approved cutover.

## Batch 78 reporting corrections

Migration 31 adds nullable Order.currency. New orders snapshot the restaurant currency and validate line extensions in minor units. Older orders stay in volume counts and appear in the unknown count, outside monetary aggregates. Order values include cancelled records and do not measure collected revenue. Invoice and payment reports group by stored currency and aggregate decimal values in PostgreSQL. Dashboard recorded payments add minor units separately by payment currency. No conversion or historical rewrite occurs.

INSIGHTS retains its existing full dependency graph. Gallery counts additionally require GALLERY. Batch 85 adds independent operational summaries within STOCK (INVENTORY), PROCUREMENT (SUPPLIER_REQUESTS), manager invoice comparisons (also INVOICE_TRACKING), and DRAWER (CASH_RECONCILIATION). These projections do not require unrelated QR or booking data. The cross-module INSIGHTS dashboard remains unchanged. No package, signed quotation, agreement, grant or preference is rewritten. Catalog availability never creates tenant access.

## Batch 79 integration

A lead can now enter [formal quotation review](QUOTATIONS_AND_AGREEMENTS.md). Estimates remain indicative. Package versions are references for tailored offers and a later catalog edit cannot rewrite agreed amounts. The server validates the implemented module closure at draft, approval, issue and acceptance. A withdrawn capability blocks a new acceptance until the offer is reconciled. It never mutates an existing agreement.

Commercial sessions cannot grant modules or sign in as staff. [Owner preparation](ONBOARDING_RUNBOOK.md) creates an inactive owner on a paused site. First-owner registry actions use [single-use invitations](CUSTOMER_IDENTITY.md) instead of administrator-created passwords. See the [sandbox payment contract](PAYMENT_INTEGRATION_81.md) before designing automated grants.

## Activation and suspension

Agreement-linked restaurants enter service only through the [activation matrix](ONBOARDING_RUNBOOK.md). Generic grant creation and legacy provisioning are denied even after activation. Owners can suspend, resume or revoke eligible existing grants in Packages. Trial expiry removes module access without changing the restaurant status. Signed-in owners still have their account scope. Preserve business records. Review each legacy tenant's preferences, dependency closure, source evidence, approved window and responsible owner before explicitly mapping grants. Empty mappings confer no access.

Commercial agreement access and recovery follow their own verified scope. PAUSED retains the existing entitled owner history policy, denies operational writes and blocks public tracking and cancellation. ARCHIVED blocks restaurant operations. No automatic billing suspension or renewal is implemented. Before any future suspension close new intake, reconcile open orders, kitchen work and pending reservations, assign a responsible human, arrange supported completion, cancellation or refund and notify affected parties through an approved channel. Defer the transition if work is unresolved. Decide the tracking exception, grace periods, owner export and renewal access before automating it.

## Verified sandbox service

Only the billing worker may issue SANDBOX grants. A paid grant references an immutable PaidActivation and matching ServicePeriod. The environment guard also applies when evaluating grants. Generic grant operations cannot create or resume this source. An authorized operator can restrict it. Replayed capture cannot restore revoked access. The original MANUAL or TRIAL activation is retained. See [locking order, service dates and conversion](PAYMENT_INTEGRATION_81.md#fulfillment-and-concurrency). Supplier invoice records and tenant payment settings never satisfy a commercial purchase.

## Workforce activation

Apply the reviewed workforce migration after the integrated Batch 85 baseline only on an authorized target. Availability confers no rights. Existing grants, preferences, package revisions, agreements and prices stay unchanged. Publish new packages explicitly with every parent. Confirm current grants, preferences, account permissions and [workflow requirements](WORKFORCE.md) together. No operational ordering or kitchen module is required. Only disposable fixtures explicitly grant the demonstration catalog.

## Batch 87 accounting and tax

TAX_REPORTS is AVAILABLE with WEBSITE as prerequisite. Active grants, configured preferences and staff permissions still apply. No automatic package enrollment, price or agreement changes. Core restaurant books use WEBSITE plus financial permissions. Underlying source entitlements remain mandatory. INSIGHTS keeps its full dependency graph. Detailed labor analysis also requires payroll authority. The [permission matrix](ACCOUNTING.md) and [tax approval checklist](TAX_REPORTING.md) apply. Commercial proposals for additional accounting pricing or a lighter INSIGHTS bundle require separate review. No such pricing or dependency change ships here.

## Separate agent services

The [agent center](AGENT_OPERATIONS.md) uses explicit evaluation licenses outside the 21-module catalog. A platform owner assigns one restaurant and service at a time. The restaurant owner activates its own revision. Effective SaaS prerequisites and lifecycle remain mandatory on each execution. Manual, trial and applicable demo grants are supported. Payment-dependent entitlements await an independently authorized worker projection. No new prices, agreements, subscription transitions, enrollment, overage billing or model spend are implied. Future packages and external installation contracts are described in the [roadmap](AGENT_ROADMAP.md).

## Batch 90 financial services

Each of the [eight finance evaluations](FINANCE_AGENTS.md) is licensed and activated separately. The existing grants, package prices and agreements remain authoritative. No platform permission authorizes report access, staff assignment or financial decisions. No evaluation changes billing or starts a subscription.

## Workforce services

The seven [workforce services](WORKFORCE_AGENTS.md) require explicit, separate evaluation licenses and owner mandates. No package, pricing, agreement, paid grant or automatic enrollment changes. Measure demand coverage, blocked assignments, human decisions, outstanding evidence and turnaround before considering an offer. No savings or regulatory claims.

## Customer and revenue evaluation

Eight [v4 definitions](GUEST_AGENTS.md) extend the evaluation registry to 28. There are still 21 commercial modules. Keep existing prices, agreements, grants and subscriptions. No assignment, enrollment or paid allowance is automatic. An approved marketing budget is a planning limit only. A restaurant catering estimate has no SaaS quote, billing or settlement authority. Require separate commercial review before sale.

## Batch 93 and proposed Batch 94 dependencies

The [General Manager](MANAGEMENT.md) is the 29th evaluation definition. No change to the 21 modules, offers, terms, prices, agreements, subscriptions, customer grants or payments. No default enrollment.

| Future offering | Prerequisites before sale |
| --- | --- |
| Individual specialist | Versioned license, live underlying modules, assigned task allowance, authority ceiling and owner mandate |
| Department bundle | Explicit member list and version, overlapping entitlements and quotas reconciled once, downgrade and expiry behavior, revocation and dispute process |
| General Manager | Separate coordination grant, WEBSITE, both switches, active targets and their module grants, root and child metering with disclosed limits |
| Interpretation allowance | Separate consent and model eligibility, shared assistant ceilings, provider and privacy approval, reconciliation, explicit overage terms and a no-charge fallback |
| Marketplace listing | Signed definition, publisher verification, permission diff, localization, upgrade and rollback approval, tax, support, cancellation and refund terms |

These are dependencies for commercial review only. No price or contract is implied.

## Batch 94 commercial architecture

Use the [service marketplace, role matrix and pricing configuration](SERVICE_MARKET.md). The commercial service catalog links to the 36 definitions independently of the 21 software keys. Publication permits local synthetic qualification only. Codes stay stable across versions. Only one edition per code, currency and interval can be published at once. Start a different interval from the most recent revision and configure all terms explicitly. Package composition is pinned at publication and checked again during selection.

The protected customer portal supplies first-party discovery and requests. Platform package management supplies review, publication and grant controls. The quotation editor and billing proposal form select exact published editions. Use the existing billing views for outstanding collection, renewal, cancellation and dispute review. Software quotations and existing agreements keep their original structure when no service lines are present.
