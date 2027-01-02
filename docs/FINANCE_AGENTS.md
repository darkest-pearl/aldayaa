# Digital finance and administration

## Architecture decision

Batch 90 adds eight separately assigned evaluation services to the shared agent queue. No change to the 21-module catalog, packages, renewals, grants or application pricing. No tenant assignment is inserted by migration. A platform control owner with MFA sets independent service licenses, level ceilings and quotas. Only the restaurant owner can activate a scoped mandate. The platform sees configuration revisions and execution statistics but no balances, policy content, payroll groups, bank details or proposals. No model participates. Instructions, references and descriptions have no execution semantics.

The additive migration preserves the five v1 definitions, primary keys, snapshots, pending work and approvals. The discriminator is the registered kind and version together. SQL dispatch and the web license registry must both recognize that pair. A finance scope must match the assigned kind and select an existing local accounting period of at most 366 inclusive days, one supported currency, an approved book, the exact source bundle, a schedule and an allowed level. Select each new period deliberately. A service never silently changes currency or rolls into another period. Changes increment the instance revision. Before adding any further version, install compatible readers and tests first. Fence queued jobs by advancing revision and require an explicit owner mandate before switching an instance. Never mutate a frozen definition or reinterpret an old action.

### Authorization matrix

Every service needs active lifecycle, WEBSITE, an explicit license, enabled source modules, supported effective grants, current controls, positive task capacity at admission and a current revision. No purchase or payment authorization is inferred. All eligible owner access remains subject to those gates. The following source bundles include all their ordinary catalog dependencies.

| Bundle | Coverage |
| --- | --- |
| Sales | Menu, online ordering and cash reconciliation |
| Supply | Inventory, supplier requests and invoice tracking |
| Books | Sales and Supply, recipe consumption and tax reports |
| Pay | Employee management and payroll |

Scoped operators require explicit owner sharing on the service and FINANCE_REPORT. Additional permissions are cumulative. Managers, support, platform users and unrelated staff cannot read restaurant finance evidence. Executive sharing is a separate opt-in per service. It exposes counts, period, currency, source task, age and severity only to the restaurant owner. A disabled or superseded source suppresses its dependent briefing. Never sum findings or estimates across overlapping services.

| Evaluation service | Required sources | Additional operator access | Evidence and interpretation |
| --- | --- | --- | --- |
| Bookkeeping | Books | TAX_ADMIN plus preparation or approval | Eligible events, stale and rejected drafts, held exceptions, valuation backlog, missing opening and historical sales evidence. Balanced suggestions only for supported completed taxed sales, float and recorded cash moves. No inferred accounts or starting stock. |
| Controller | Books and Pay | TAX_ADMIN and payroll authority | Posted revenue, cost, result, margin basis points, expense change against an equal preceding interval, daily result, customer and vendor balances, stock and cash. A versioned expense target is a comparison only. Labor is separately gated. |
| Payables | Supply and tax reports | TAX_ADMIN | Use recorded request and supplier consistency, receipt allocation evidence, split quantities, invoice variance, active posted payments, voids and supplier credits. Due classifications use recorded supplier dates. Verify current outstanding amounts and originals before acting. |
| Receivables | Sales and tax reports | TAX_ADMIN | Recognized sales less collections plus reversals. Separate credit liability and recorded returns. Missing fiscal documents route to review. Also count [approved customer bills, credits, overdue balances and unapplied receipts](COMPLETION.md). All issuance and credit decisions require people. |
| Reconciliation | Books | FINANCE_PREPARE or FINANCE_APPROVE | Compare exact signed account 102 lines to imports. Match currency and amount before reference. Flag multiple amounts, repeated statements, pending verification, drawer issues, terminal clearing and fees. No provider verification. |
| Tax assistant | Sales, Supply and tax reports | TAX_ADMIN | Approved policy dates, sale snapshot invariants, classifications, exemption counts, supplier input evidence, credit adjustments and documents. Deadline is owner-entered only. Professional review required. |
| Payroll finance | Pay | PAY_PREPARE or PAY_APPROVE | Compare finalized captured pay to postings, settlements, approved adjustments, off-cycle and correction evidence. No per-person amounts or names. Monetary payroll groups require three distinct employees. |
| Internal audit | Books | TAX_ADMIN plus preparation or approval | Review posting balance, separation, duplicates, source mismatch, unmatched evidence, suspense movement and repeated same-day adjustments. Three similar adjustments are a review signal. No fraud determination or assurance. |

### Action approval matrix

| Action | Human route | Effect |
| --- | --- | --- |
| JOURNAL | FINANCE_PREPARE under the above read scope or owner | Recheck the current event, source, tax snapshot, chart, policy and open ordinary period. Invoke accounting DRAFT, compare every generated line and record agent provenance. A distinct human with FINANCE_APPROVE and applicable source permissions must independently post or reject after submission. |
| MATCH | FINANCE_PREPARE under the above scope or owner | Only an exact unique reference plus exact currency and signed amount can create a pending MATCH through accounting. A different finance approver verifies or rejects. Ambiguous and amount-only results are review notes. |
| BOOK_CHECK, VARIANCE, PAYABLE, RECEIVABLE, DOCUMENT, RECON_CHECK, TAX_CHECK, PAY_CHECK, AUDIT_CHECK | Owner or shared FINANCE_PREPARE or FINANCE_APPROVE within scope | Internal follow-up only. Check authoritative records in Finance, procurement and payroll. No supplier contact, customer reminder, money movement, account change, fiscal document issuance or submission. |
| Modified, rejected or obsolete | Same decision scope | Record disposition and reviewer. Modification requires a note and manual execution of any subsequent plan. No conversion. |
| Close follow-up | Current service and decision scope | Close an accepted or modified follow-up once. Retain the close actor and timestamp. A pending draft or bank match remains pending. |

Levels 1–4 retain the [shared contract](AGENT_OPERATIONS.md). Only proposals at level 3 or 4 can be converted. The sole level 4 side effect is a private portal notice with no financial payload. Level 5 and arbitrary delegation remain unavailable. A worker has neither business table rights nor a human account. Actor identity on a converted record is the actual preparer. The action and append-only audit link task, principal revision, preparer and resulting record. The ordinary accounting and bank services retain approval, MFA and separation checks.

### Evidence and recovery

The report stores typed facts, issue counts, source IDs, policy, accounting period, currency, bounded detail and task timestamps. Amounts are exact minor-unit strings. Posted movements use the selected dates. Outstanding balances and clearing generally use cumulative evidence through the period end. Supplier status, due warnings, draft age and manual verification state reflect review time. Missing or restricted inputs limit conclusions. Prior comparison uses the adjacent equal-length range. No exchange rate, available cash, independent bank balance, industry benchmark or legally certified report is implied.

Reports retain up to twenty evidence rows per run, with at most ten proposed actions. Repeated current proposals within 24 hours are suppressed. A stale positive decision rolls back and requires regeneration. Revalidate after any upstream correction. Check the unabridged source desk before close. A missing event, manual history gap, partial receipt or unresolved import remains a human exception. Use the [historical reconciliation procedure](ACCOUNTING.md) before drawing conclusions. Review the [tax checklist](TAX_REPORTING.md) and [metrics](FINANCIAL_METRICS.md).

Task and action history use the existing recovery controls. Preserve restricted audit records, never place reports in chat or provider requests, and define jurisdiction-specific retention, legal holds, backup access, deletion and evidence export before activation. No automatic purge is enabled. During restore pause work, fence revisions, isolate credentials, compare all restored source, task, action and audit records, then reconcile converted drafts and pending bank matches before considering reissue. No blind replay. Roll back by disabling assignments and stopping the worker while preserving additive data.

Use [local acceptance](LOCAL_ACCEPTANCE.md) and [worker checks](WORKER_PRIVILEGES.md). [Release qualification](BATCH_89_RELEASE_MATRIX.md) remains independent.

## Batch 97

Controller results include approved plan variance counts and posted customer sources. Payables include current procurement commitments, bookkeeping includes missing customer journals, and audit compares AR balances to posted controls. No new execution authority.
