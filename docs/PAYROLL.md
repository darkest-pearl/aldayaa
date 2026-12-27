# Payroll calculation and approval

Use synthetic examples until the [policy checklist](WORKFORCE_POLICY.md) is signed. No statutory assumptions, transfers or bank integrations are supplied.

## Preparation

The owner approves an effective first-of-month policy with rounding, join and exit treatment, monthly hour divisor, explicit overtime multiplier in basis points, unpaid leave rule and retention review interval. Zero overtime multiplier disallows overtime. Record a reviewed agreement effective on the employment start or a subsequent first of month. New agreements and policies are immutable and apply prospectively to matching open periods. Use supported currencies and enter decimal strings at the currency precision. Rates and fixed monthly allowances use integer minor units in storage. Authorize bonuses and deductions separately. Correct published amounts through a credit or debit request in a later eligible period referencing the earlier slip in the same currency. A separate reviewer must authorize each item. Off-cycle settlements after employment and statutory deductions require separate review.

## Formula version 1

Use inclusive local employment dates clipped to the calendar month. Let D be calendar days and N covered days. FULL_ONLY rejects a partial month. CALENDAR uses N / D. Each component rounds once using integer quotient DOWN or nearest HALF_UP. Inputs and totals must remain within 15 minor-unit digits.

- Monthly basic equals rate × N / D. Fixed monthly allowance for either basis equals allowance × N / D.
- Hourly basic equals rate × (approved regular seconds + paid leave seconds) / 3600. Unpaid leave adds no hourly compensation.
- The divisor S equals 3600 for hourly staff or configured monthly hours × 3600 for monthly staff. Extra pay equals rate × approved overtime seconds × configured basis points / (S × 10000).
- Paid monthly leave is included. Monthly unpaid leave either retains salary or offsets rate × approved unpaid seconds / S, as explicitly selected. No late or absence penalty is inferred.
- Gross equals basic + allowance + overtime + approved bonuses + credits. Net equals gross less approved deductions, debits and the configured unpaid offset. Negative results, mixed currencies, missing or stale evidence and incomplete employees block approval. Department and restaurant totals keep currencies separate.

## Review and evidence

Enroll MFA and sign in again within ten minutes of sensitive actions. Create a draft for one tenant and month. After month end calculate all employees covered by their dates. Correct individual errors. A fixed salary without recorded time can run independently of ATTENDANCE. Recorded time, hourly work or any time-based supplement requires active ATTENDANCE and a current finalized timesheet. Submit for review. A different approver, independent of agreement entry and without their own line, checks evidence and approves. That reviewer finalizes. Recalculating clears approval. Versions and unique employee-period keys guard retries. An error rolls back the transaction. Changes to the calculated inputs require a new calculation. No single-person exemption exists.

The finalized line freezes restaurant, employee, period, agreement, policy, timesheet version and approved amounts, item references, formula inputs, rounded output and revision. Replay using calculate in src/lib/pay-engine.js with that snapshot. The linked employee can print or export their own finalized slip. The server rechecks grants and employee scope on each export. A recent second factor is required for exports other than a linked employee’s own slip. Financial operators may export the finalized run as quoted, formula-protected CSV in minor units. Record a manual disbursement only with independent external evidence and a unique reference. The flag records evidence only. No transfer is initiated.

## Late drawer discrepancy

In Service → Drawer choose an approved shift collection, disputed amount, evidence reference and reason. A separate manager or owner may acknowledge or decline the discrepancy. The immutable ServiceEvent records are exception evidence only. Compare their references and resolve duplicates before accounting work. NetCollection includes original collections and approved open-shift REVERSAL entries only. Closed snapshots, balances, table sessions and original entries stay unchanged. No refund, customer repayment, cash movement or ledger posting occurs. Use the separate accounting workflow for subsequent decisions.

## Post-employment corrections

Require PAYROLL even for owner policy changes. Keep fixed salary independent of ATTENDANCE when no time evidence is required. Workforce page totals cover the current page. Payroll snapshots traverse eligible staff in batches of 100 and fail review on any unresolved employee.

An authorized preparer selects a former employee, supplies the original finalized line ID, date after employment, currency, positive amount, reason and OFF_CREDIT, OFF_DEBIT or OFF_COMPENSATION. In the adjustment month a separate pay approver reviews the request and records a unique settlement reference only after verifying manual evidence. Keep the account ended or archived. No statutory benefit is computed. No transfer is triggered. Journal and settlement follow [restaurant accounting](ACCOUNTING.md).
