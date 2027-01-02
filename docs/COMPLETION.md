# Integrated completion and controls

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

This evidence register covers source capabilities on main. Release is separate. Counts are **21 SaaS modules, 36 agent services, eight synthetic standalone review contracts, one inventory hybrid contract, zero independently qualified agents**. [Batch 98](BATCH_98_EVALUATION.md) lists every service and the independent evaluation plan.

## Completion matrix

| Principal capability | Status | Evidence and remaining boundary |
|---|---|---|
| Catalog, staff, tenant and commercial identity | Implemented and locally verified | [Integration journeys](../tests/integration.test.js), [role checks](../tests/roles.js), [commercial access](COMMERCIAL_ACCESS.md) |
| Provisioning, restaurant profile, tenant menu, ordering, kitchen, reservations and inventory | Implemented and locally verified | [Operations](../tests/operations.js), [acceptance](../scripts/acceptance.js). Physical operations require owner testing |
| Procurement, cash and vendor accounting | Implemented and locally verified | [Finance](../tests/finance.js) and [accounting](ACCOUNTING.md) |
| Customer accounts, invoicing, collections, corrections, aging, export and budget amendments | Implemented and locally verified | [Customer journey](../tests/fiscal.js), [fiscal service](../src/lib/fiscal.js). Department profitability suppressed for incomplete attribution |
| Print pagination, all currencies, mixed policy and capital classification combinations | Implemented but lacking representative runtime verification | [Customer books](../src/components/CustomerBooks.jsx), [tax](../src/lib/order-tax.js). Verify target printers, classifications and policy combinations |
| Workforce, leave, time, payroll preparation, assignment search | Implemented and locally verified | [Workforce](../tests/workforce.js), [optimizer fixtures](../tests/agent-people.js). Publication remains a separate action |
| Finance, HR, guest, operations and specialist review | Implemented and locally verified | [Finance agents](../tests/agent-finance.js), [agent worker](../tests/agents.js), [guest](../tests/agent-guest.js), [specialists](../tests/specialists.js) |
| General Manager and evidence-based delegation | Implemented and locally verified | [Management](../tests/agent-manager.js). Bounded objectives, inherited current authorization |
| Sales, quotes, payment, subscription, package and allowance lifecycle | Synthetic or contract-tested only | [Quotes](../tests/quotations.js), [billing](../tests/billing.js), [market](../tests/market-journey.js). Merchant and payout qualification open |
| Operational communications and fiscal notification simulation | Synthetic or contract-tested only | [Operational notices](../src/lib/operational-notices.js), [customer notices](../src/lib/customer-notice.js), [operations](../tests/operations.js) |
| Synthetic synchronization, standalone and hybrid | Synthetic or contract-tested only | [Integration journey](../tests/integration-journey.js), [registry](../src/lib/integration-registry.js). No network provider |
| Retention governance and limited maintenance | Synthetic or contract-tested only | [Governance journey](../tests/governance.js), [policy service](../src/lib/steward.js). Applicant deletion only under disposable test policy |
| Independent bilingual service and workflow acceptance | Awaiting owner acceptance | [Evaluation protocol](BATCH_98_EVALUATION.md) and [local acceptance](LOCAL_ACCEPTANCE.md) |
| Accounting, taxation, legal and privacy policies, employment, safety, escalation and contract terms | Awaiting independent professional approval | [Release criteria](RELEASE_ACCEPTANCE_CRITERIA.md), [workforce](WORKFORCE.md), [specialists](SPECIALISTS.md) |
| Hosted scale, monitoring, restore, backup erasure, supervised workers, domain routing and staging | Awaiting hosted infrastructure | [Deployment runbook](DEPLOYMENT_RUNBOOK.md), [worker privileges](WORKER_PRIVILEGES.md) |
| Paid model quality, email, payments and provider interoperability | Awaiting live provider qualification | [Model acceptance](MODEL_ACCEPTANCE.md), [integrations](INTEGRATIONS.md) |
| Live connectors, autonomous decisions or disbursement, statutory filing, actual provider delivery of fiscal notices, automatic privacy-request fulfillment | Not implemented | No implementing runtime in the scoped adapters. All remain outside authorization |

## Financial workflow

Use Finance → Customers and budgets. Select transaction currency independently of menu currency. A preparer with tax access gives a unique business reference, supplies the contract and due terms, enters a draft and submits it. A different finance approver with a fresh factor must review the terms, lines and policy and approve or reject. Approval freezes the snapshot and assigns the next tenant F number under the accounting lock. Issuance precedes posting. The preparer creates the journal for the selected open period, submits it in the journal desk and a different authorized reviewer posts. The source key is the type and immutable record ID. No agent or scheduler posts.

| Source | Debit | Credit | Constraint |
|---|---|---|---|
| AR_BILL | 110 gross | 400 net and 220 tax | Approved policy on invoice date. Quantity × unit less line discount, then approved rounding. Service and product lines can coexist |
| AR_CASH | 100 | 203 | Receipt recorded as unapplied liability, even if cash exceeds open bills |
| AR_APPLY | 203 | 110 | Posted receipt and undisputed bill for the same customer, tenant and currency. Both must have available balances |
| AR_UNAPPLY | 110 | 203 | Full compensating entry tied to one posted allocation. Reapply separately to correct |
| AR_CREDIT | 401 net and 220 tax | 110 gross | Reason required. Cumulative line credits use the original tax snapshot. Reverse excess allocations before crediting |
| AR_REFUND | 203 | 100 | Evidence of a human return from unapplied cash. No money movement |
| ORDER_COPY | None | None | One posted SALE link. Keep order collections, returns and tax in their original workflows |
| ACCOUNT, DISPUTE, RELEASE, BUDGET | None | None | Terms, collection hold or planning evidence only |

Reject unissued errors. After issuance use linked compensating documents. Resolve disputes explicitly. Reconcile posted AR sources in accounts 110 and 203 to invoice and unused receipt positions by effective day. Existing order balances are separately aged. Historical queries reflect accepted entries with that accounting date, including later approved backdated entries. They do not reconstruct what a user saw at a past instant. Unposted documents are exceptions and block close. Never synthesize a missing historical tax basis or exchange rate. Report and export pages carry truncation indicators. Exports are for internal authorized review.

Budget version 1 or the next amendment needs an open ordinary period. Use ALL for restaurant totals or the exact posting department. Posted results use journal lines in the selected period and currency. Revenue variance is actual less target. Positive expense or capital variance indicates overspend. Track capital against a designated asset account. Forecast expense is an estimate. Current outstanding procurement is a separate quantity-times-unit-cost measure, with missing cost counts. Do not add it to posted results or assume historical outstanding orders. Department identification comes from the invoice, related credit or tagged expense/manual entry. Resolve missing allocations before interpreting margins. Finance agents receive authorized aggregates. Briefing and management consume issue counts through existing scoped handoffs. Multiple alerts about the same source count as one matter in human review.

## Schedule search

The [migration](../prisma/migrations/20270108000000_completion/migration.sql) evaluates a deterministic greedy week, then explores complete alternatives by excluding selected availability edges. Every branch checks employment, role, department, optional current verified course, availability, existing shifts, absence, leave, timezone mapping, breaks, rest, daily and weekly limits and locked payroll. A verified course with zero renewal days remains valid while the course is active. For recurring qualifications the renewal date must follow the last day worked. Overnight work follows the existing start-day attribution policy. Reject ambiguous wall times. The lexicographic score minimizes uncovered seats, incremental minutes above the regular threshold, squared recent same-template burden on undesirable shifts, squared weekly workload and preference penalty. A tie retains the first plan. Demand above capacity remains explicit.

Compare up to 18 plans for at most eight slots and 40 relevant staff, four for at most 20 slots and 100 relevant staff, otherwise the safe greedy plan. At most 100 targets and 100 suggestions. Truncation requires additional review. No optimality guarantee. The reviewer rechecks the proposal against current evidence under the workforce lock and creates a draft only. Publish separately. All policy values need local approval.

## Privacy and communications

Platform administrators approve versioned category limits in Agents → Privacy. The owner sets days inside those limits with an effective UTC date. A superseding boundary invalidates prior tenant approvals until reconfirmed. Future revisions conservatively suspend execution. Holds cover an entire category. The owner records an opaque access, export or deletion case for restricted review and refers, preserves or denies. Verify the subject, authority and lawful handling separately. No personal material belongs in request IDs. Never infer authority to erase evidence.

Assessment inspects up to 26 age-eligible rows, reports at most 25 and flags more. Sources are listed in [steward.js](../src/lib/steward.js). Reports include embedded evidence, synchronization includes observations, operational entries hold document references. No external attachment store is inspected. The only executable policy is an explicitly enabled synthetic APPLICANT policy on the isolated contract fixture. Only expired closed applications without hire evidence qualify. Require the same owner, matching current candidate IDs and revisions, active policy, no intervening hold and a dry run less than 15 minutes old. The transaction records the outcome in append-only history. Protected categories remain review-only. Holds and governed categories constrain legacy applicant, guest and notice cleanup too. Never treat expiration or loss of access as permission to purge.

If a deletion is questioned, freeze maintenance, record a hold, retain the policy, decision IDs, counts and digest and escalate to privacy and incident leads. Restore only into quarantine with workers stopped. Reconcile holds, exclusions, deleted rows and revoked sessions before any reactivation. No backup erasure or real-world retention schedule has been approved.

Fiscal notices simulate account and invoice templates only. A finance approver explicitly attests fixture identity and transaction purpose. No real address is captured. A preparer drafts, a separate approver queues and an authorized operator simulates. Recheck revision, consent, source and expiry. Consent has its own revision independent of statement and invoice state. Withdrawal blocks dispatch. Reverification cannot revive a queued item that used a prior consent revision. Cancel before dispatch. Three failed attempts end retries. Uncertain outcomes need review. Simulated acknowledgment provides no evidence of provider acceptance or delivery. Operational and commercial outboxes remain separate.

## Integrated checks and repeatable measurements

Local reference run on Windows x64, eight logical CPUs, 15.7 GiB memory, Node 24.24.0, PostgreSQL 18.0, Next 16.5.2 production build. Two isolated loopback clusters ran in parallel. The [fixture](../tests/fixture.js) uses generated identities, fresh and upgraded schemas, role probes, a separate restore database and an isolated signed payment contract. Run unit, hardening, lint, Prisma validation and generation, dependency audit, build and routes before `npm run test:integration` and `node scripts/acceptance.js --check`. The latter uses the disposable browser port 3323. Never reuse or stop owner environments on 3320–3322.

The complete journeys exercise all 36 service types in phases. Additional fixtures test six simultaneous tenant queues, mixed manual and scheduled admission, native and standalone requests admitted together, management across two restaurants and two callers competing for three simulated notifications. These measurements cover bounded scenarios. They do not simulate 36 simultaneous services at every tenant.

| Sample | Local observation |
|---|---|
| [Specialists](../tests/specialists.js), 42 scheduled plus one manual, two passes | Queue p50/p95/max 421/502/735 ms. Execution p50/p95/max 6/62/88 ms. All six tenants completed seven scheduled tasks each. 32 then 11 completed in 1,308 ms total. One forced lease retry in 43 and zero failed |
| Same fixture, activity sampled around every 25 ms | Six peak observed client connections including sampler. No sampled lock waits. Maximum sampled outstanding age 796 ms. Deliberately held tick skipped on pass one and recovered on pass two. Short waits can escape sampling |
| Additional 1,000 equipment records in rollback transaction | Maintenance report 53 ms |
| [Schedules](../tests/agent-people.js) | Same two-slot case, greedy missed one in 29 ms, bounded search missed zero in 50 ms. With 300 relevant employees the fallback assigned 84 distinct employees in 4,439 ms |
| [Finance](../tests/fiscal.js) | Eight authenticated reads in 34, 35, 40, 42, 43, 45, 46 and 75 ms. 3,000 extra draft journal page plan 0.122 ms |
| [Connectors](../tests/integration-journey.js) | 32 rows recovered in 27 ms after forced lease expiry, excluding lease duration. Full 256 rows in 485 ms, about 528 rows/s. Incremental 64 changes in 156 ms, about 410 changes/s. Native and standalone completed. Quota exhaustion and revoked evidence denied |
| [Coordination](../tests/agent-manager.js) and [guest work](../tests/agent-guest.js) | Longest management objective 1,506 ms. 35 unique guest reviews in four passes, fifth empty. 3,000-case queue bounded to 30 in 99 ms |
| [Governance](../tests/governance.js) | Hold, reassessment, deletion, replay denial and case review sequence 330 ms |

No hosted throughput, savings, reliability guarantee or independent acceptance is inferred. Retest long-running contention, failover and actual device printing separately.

## Integrated control review

- [Tenant and identity lifecycle](../tests/integration.test.js), [operations](../tests/operations.js) and [commercial tests](../tests/market-journey.js) exercise staff and customer separation, session revocation, MFA, entitlement and allowance races. The new surfaces use the existing scoped routes. Platform policy control receives no customer or applicant body.
- [Finance tests](../tests/fiscal.js) cover independent decisions, competing approvals, excess and duplicate source protections, posted controls, immutable documents, credit allocation and withdrawal. [Workforce tests](../tests/agent-people.js) exercise collisions, permissions and deterministic fallback. Historical recruitment aggregates require a current projection. Existing guest, specialist, commercial and manager checks remain active.
- [Privilege checks](../tests/roles.js) separate agent, connector, web, finance data, notice and billing access. [Connector tests](../tests/integration-journey.js) cover forged or malformed pages, interruption, suspension, cancellation, edition changes and competing cursors. A stale lease cannot replace a snapshot. See [recovery](INTEGRATIONS.md). [Privacy tests](../tests/governance.js) cover actor and tenant boundaries, held legacy deletion, stale assessments and immutable evidence preservation.
- Reviewed 23 React effect warnings. Twenty-two initial loads now coalesce cleanup before initiating I/O. Orders additionally clear scope-specific pagination on filter changes. The homepage derives a safe index for the current group count. No rules disabled or dependencies changed. The PostgreSQL client still reports concurrent calls on a busy connection inside the Prisma adapter. A traced run reaches the query interpreter without a unique application call site. Preserve the warning and repeat under a separately verified adapter upgrade before pg 9. Prisma validation also reports pre-existing composite SetNull relation warnings. Address these with a separately rehearsed ownership migration.
