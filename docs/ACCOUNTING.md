# Restaurant accounting

Use **Restaurant admin → Finance**. Each calculation uses one restaurant and one currency. Figures are internal, unaudited and incomplete until the cutover, source queues, authorizations and statement coverage have been reviewed. Obtain accountant approval of the chart, opening evidence, recognition, tax, stock, compensation and close policies before activation.

## Architecture

The additive 20261229000000_restaurant_accounts migration creates the following records.

| Records | Purpose |
| --- | --- |
| BookRule, BookAccount, BookPeriod | Versioned policy decisions, chart and calendar |
| BookEvent | Append-only capture in the same database transaction as the eligible operational change |
| BookJournal, BookLine | Source identity, review, frozen calculation inputs, exact minor units and posting lines |
| StockValue | Per-item quantity and valuation chain |
| BankRow, BankMatch | Imported observations and independently approved links |
| TaxDocument | Sequential approved sale and credit documents |
| FinanceAudit, OffSettlement | Actor and decision evidence, manual former-employee settlements |

The Order taxSnapshot column holds the approved policy version and calculation at purchase. The ledger uses posted lines. Operational records remain authoritative for order state, drawer approvals, stock quantities, payroll runs and physical events. The event queue has no accounting effect until reviewed. Setup fees, Stripe, subscriptions, platform refunds and merchant payouts have no source here. No processor, bank, payroll or tax submissions occur.

### Permission matrix

An active restaurant and WEBSITE are required. Owners have all applicable capabilities. Only scoped OPERATOR accounts may receive a subset. MANAGER, SUPPORT and platform roles grant no access here. A cashier can still collect under the service rules. A preparer who also has approval rights cannot approve their own proposals. Use separate authenticated people.

| Capability | Scope |
| --- | --- |
| FINANCE_PREPARE | Setup and tax proposals, chart additions, journal creation and submission, period preparation, statement import and proposed matches |
| FINANCE_APPROVE | Policy and exception review, account archival, journal decision, period return or close, bank verification |
| FINANCE_REPORT | Statements and general ledger for accessible sources, plus advanced analysis with effective INSIGHTS |
| TAX_ADMIN with TAX_REPORTS | Tax reports and approved documents. Combine with preparation or approval for policies, taxed sales, credits and recovery decisions |
| PAY_PREPARE or PAY_APPROVE with PAYROLL | Payroll source access additionally requires these privileges. Pair corresponding permissions for preparing and approving payroll postings |
| Operational modules | ONLINE_ORDERING for sales and collections, CASH_RECONCILIATION for drawer events and corrections, INVENTORY for valuation, RECIPE_CONSUMPTION for recipe postings, SUPPLIER_REQUESTS for receipts and INVOICE_TRACKING for vendor accounting |

Approvals, rejection of financial entries, archival, adjustment calendars, reversal drafts and CSV export require a fresh second factor within ten minutes. Sign in again when expired. All changes require same-origin staff access. Fiscal records and bank statements are sensitive. Limit preparers and reviewers to trusted personnel. Keep employee names, full account numbers, secrets and raw provider payloads out of references and evidence. Supply opaque references to separately secured originals.

### Concurrency and integrity

Workforce mutations take the workforce advisory lock first. Tenant lifecycle, actor and profile checks precede business writes. Operational workflows retain their own order, drawer and inventory locks. Event capture takes a shared tenant accounting advisory lock. Accounting mutations take the exclusive accounting lock after tenant checks and never acquire operational row locks for update. Lock the period before changing journal state. Reporting uses repeatable reads and takes no tenant accounting or workforce advisory lock. Recheck access in the transaction. Retry a conflict from a new snapshot. Approval recomputes source, links, remaining limits and valuation. Reject a stale draft with evidence, then recreate it. Aggregate queries run on demand without a report cache.

Journal source keys use kind plus immutable record ID or the manual evidence reference. Unrejected sources are unique. Tenant keys guard relationships. Journal header currency applies to all lines. PostgreSQL checks positive single-sided lines, active accounts, equality of total debits and credits, snapshot agreement, period state, immutable records and distinct decision makers. A rejected draft is retained. Posted entries are final. A reversal adds a new journal with a link and exchanged sides.

## Journal and source posting matrix

The starter codes are a configurable template. Add local accounts under an active parent of the same class. Archive custom accounts after settling their open work. Preserve system codes and historical names. Use decimal input at currency precision and one unique evidence reference per entry. Expand an event to inspect raw units. Save the draft, submit it, then have another authorized actor compare the source and post or reject it.

| Source | Debit | Credit | Rule |
| --- | --- | --- | --- |
| Completed sale | 110 customer | 400 net sales and 220 output tax | Approved completion policy. Placed and preparing tickets earn nothing |
| Collection | 101 drawer, 100 cash safe or 103 terminal | 110 | Post linked sale first. Open-shift reversal exchanges sides |
| Opening float | 101 | 100 | Transfer |
| Cash in or out | 101 or 301 | 301 or 101 | Clear movement suspense with supporting evidence. No inferred expense |
| Approved drawer | 100 | 101 | Transfer counted amount. Offset variance between 101 and 621 |
| Approved late credit | 401 returns and 220 | 203 due to customer | Original collection plus cumulative sale and tax ceilings |
| Evidenced customer return | 203 | 102 bank | Partial or final payment against approved credit |
| Terminal settlement | 102 net, 620 fees, signed 622 difference | 103 gross | Cleared drawer and posted corrections first. Explain any gap |
| Opening stock and receipt | 120 stock | 300 opening or 201 received pending invoice | One initial stock value per item. Exclude this amount from other openings |
| Consumption and wastage | 500 ingredients or 501 waste | 120 | Reuse reverses consumption cost. Count changes and controlled adds adjust 501 |
| Matched invoice | 201 receipt cost, signed 502 variance, 130 reviewed or 131 pending input tax | 200 payable | Post only against remaining eligible receipt quantities. Independent split allocations preserve residual cost. Review price and quantity differences |
| Supplier payment | 200 | 100 cash or 102 bank | Independent posting of recorded payments. Void linked payments before voiding the invoice |
| Final pay | 600 base less offset, 601 allowance, 602 overtime, 603 bonuses and credits | 211 deductions and 210 net payable | Frozen line from a finalized run |
| Off-cycle credit or compensation | 603 | 210 | Approved former employee request. Debit adjustment uses 111 recovery against 603 |
| Pay settlement | 210 | 102 | Recovery receipt debits bank and credits 111 |
| Incurred expense | 610 rent, 611 utilities, 612 maintenance, 613 transport, 614 other or local expense | 202 accrued | Separate payment debits 202 and credits 102 |
| Manual and opening | Approved accounts | Approved accounts | Use local codes or 100, 102, 300, 301 and 614. Reverse unpaid expenses, manual or opening entries only |

### Inventory valuation policy

Approve moving weighted average and HALF_UP or DOWN rounding at setup. Verify the first quantity and supply the independently reconciled opening total if nonzero. Never guess from a current catalog price. Use millionths of the item unit and integer minor units. Add accepted quantity times approved unit cost divided by one million. Issue the prior total cost times quantity divided by prior quantity. Round each movement once. The final issue consumes the remaining cost. Partial reuse restores cumulative original cost less previous returns. Record adjustments in sequence. A changed prior position invalidates drafts. Review zero-value, missing, inconsistent, mixed-currency or unsupported movements as exceptions. Keep a single valuation currency for each item. Repricing a menu grants no exchange rate.

### Statement reconciliation

Paste a UTF-8 CSV header and up to 100 single-line records, 65,536 characters, at most 32 columns. Provide a different one-based position for currency, ISO date, unique reference, signed amount and description. Quote commas and double internal quotes. Use decimal points, positive deposits and negative withdrawals. Formula-like references and descriptions, malformed precision, duplicate keys and invalid mappings fail the batch. Choose the journal after checking the independent statement. Amount-only suggestions within a currency require human review. Each approved match covers one exact net bank line group and one statement row. A separate actor verifies it. Keep unmatched amounts open. Manual terminal evidence provides no provider verification.

## Historical reconciliation runbook

1. Rehearse on an isolated restored copy with approved access. Record the backup identifier, restore test, cutover timestamp, local timezone and original record totals. Pause new activity across the cutover. Complete outstanding tickets, shifts, stock and supplier documents first.
2. Finance → Historical review runs the read-only utility in book-history.js. The GET view HISTORY counts missing exact orders and tax snapshots, completed sales and collections outside capture, missing movement quantities, unvalued stock, vendor and payroll gaps. Counts can overlap. Page through groups of 25 issue and source ID pairs. Follow each ID in its authorized source and retain the reviewer’s disposition outside the read-only report. Repeat for each scoped source. Never interpret a missing module as a zero.
3. Compare originals by reference, date, currency, unit, authorization and evidence of delivery or settlement. Quarantine ambiguous Float conversions, unknown tax and missing currency. Do not infer rates, exchange currencies or modify historical documents. Resolve exceptions in a signed worksheet before opening. Require a separate review of trial balance and subledger totals by currency.
4. Propose the template and completion policy. A second actor must approve on the effective local day. Capture starts at approval. Create the first ordinary period. Submit supported opening entries once per currency. Use separate controlled local opening accounts for independently reconciled legacy balances. Ensure the first item valuation does not duplicate an opening journal. Never bulk replay historical rows.
5. For an eligible exception, link the queue item to the supported posted manual or opening journal in the same currency, record the worksheet reference and obtain independent approval. An exception link does not manufacture missing stock positions, payroll evidence or tax documents. Stop and escalate unsupported chains. Compare source counts and unresolved evidence again after restore. Preserve all records and obtain separate production authorization.

## Period close

1. Use inclusive ISO local dates in the timezone frozen at setup. Accounting capture uses the local transaction date of the qualifying change. Operational dates such as payroll month or invoice due date retain their own meaning. Manual observations use their evidenced accounting date. Avoid overlapping ordinary periods.
2. Suspend affected operations during final review. Verify opening balances and the completeness of independent statements for every currency. Reconcile shifts, late requests, pending adjustments, tax approvals, receipt differences, terminal clearing, suspense, bank matches and source queues. Post in source order and examine held drafts. Review outstanding customer, payroll and vendor obligations separately.
3. The creator requests review. Inspect all counters through the end date and balance per currency. Independent approval repeats the checks. Return to preparation if evidence is incomplete. Keep a signed export of each detail page. Period close does not certify the completeness of externally supplied evidence.
4. For a later discovery, open an explicit adjustment period inside closed dates with evidence and fresh MFA. Use a compensating entry, return or eligible source. Review, close and retain a fresh report. Ordinary posting stays blocked. A subsequent adjustment changes the combined as-of report. Retain each previously signed version.

See [tax checklist](TAX_REPORTING.md), [metrics](FINANCIAL_METRICS.md) and [local rehearsal](LOCAL_ACCEPTANCE.md).

## Batch 88 credits

Use SUPPLIER_CREDIT with the original invoice journal ID, separate reference, gross credit, credited input tax and variance explanation. Debit 200 and reverse the applicable variance and input tax. Verify open periods, recoverability, remaining net and tax, recorded payments, other credits and independent approval. A financial credit keeps stock quantities unchanged. Escalate physical returns separately. Reconcile the operational supply balance and posted aging after approval.

## Assisted preparation

See [financial agent proposals](FINANCE_AGENTS.md) for source scope, reviewer roles, exact amounts and evidence requirements. The agent review queue uses GET finance with view AGENTS and POST finance with action AGENT_REVIEW. A resulting DRAFT or pending bank match needs ordinary independent review. Treat stale dispositions as reasons to refresh authoritative evidence.

## Batch 97

See [customer documents and planning](COMPLETION.md) for the account mapping, approval sequence, reversal and statement rules. Keep current commitments, estimates and posted results distinct.
