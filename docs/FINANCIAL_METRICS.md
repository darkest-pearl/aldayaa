# Financial reports and metric definitions

Open Finance → Statements & profit. Select a currency and inclusive dates up to 366 days. Day, trailing week and trailing 30 days use the current restaurant accounting day. For an exact calendar month select its first and last date. Compare against the preceding equal-length range. Refresh after review decisions. Each request uses a consistent snapshot. Narrow the date range or pause changes when exporting multiple pages.

Reports cover authorized posted sources only. An access restriction, missing opening, missing source module, unresolved event, pending match or unreviewed historical gap can materially change results. Do not use these as audited statements. There is no currency translation, consolidated platform result or automatic period carry-forward journal.

| View | Interpretation |
| --- | --- |
| Trial balance and ledger | Debit and credit movements in range, prior net movement and ending debit-positive balances through the end day. Detail pages show references and posting sides |
| Balance sheet | Assets plus signed liabilities and equity. Add cumulative earned profit to normal credit equity when reading the signed presentation. Compare payroll accounts 210, 211 and staff recovery 111 |
| Net sales and gross profit | Revenue credits less returns, then less costs including consumed ingredients, waste or count differences and purchase variance |
| Operating result | Gross profit less expenses including rent, net terminal differences and eligible labor. Operating margin and labor share use net revenue. Nonpositive revenue yields no ratio |
| Cash movement | Change in safe, drawer and bank accounts 100, 101 and 102. Internal transfers net to zero. Terminal clearing remains outside cash until evidenced. No operating, investing or financing classification |
| Aging | Completed sale less collections plus reversals, invoice less active supplier payments, excluding voids. Use invoice due date or posting day. Customer credits create separate liabilities. Opening accounts are outside aging |
| Daily trend and average order | Net sales and operating result by active posting date. Average is net sales divided by posted sale count, truncated to minor units. No denominator gives no value |
| Channels and menu | Channel sales before credit adjustments. Allocate net-of-tax order revenue and posted recipe consumption by item extended price. Group by frozen name. This contribution is an estimate before returns and overhead. Missing cost prevents contribution estimates |
| Procurement | Recorded invoice totals including input tax, less voids by posting month. Receipts add stock and receipt clearing. Compare 201 and 502 |
| Kitchen and booking activity | Mean seconds from started to ready for posted orders with both timestamps. Booking counts, covers and guest-minutes by status for selected dates are restaurant-wide activity, independent of currency. They measure booked use, without asserting actual attendance or capacity percentage |
| Labor | Authorized payroll users can compare posted labor cost and labor percentage. Department trends use payroll month and frozen department for posted finalized lines. Withhold groups under three. Report scheduled and approved hours only with attendance access and at least three linked sheets. Overtime expense uses 602. Off-cycle adjustments affect ledger labor separately |

INSIGHTS is required for operational drill-down. No employee pay appears in ordinary service views. Keep the dedicated payroll and bank roles restricted. Report aggregates span the selected range while ledger, documents, departments and menu show up to 25 records per page. CSV exports require recent MFA, are scoped to the current page and retain raw minor units, basis points and immutable evidence. Formula-like fields are escaped. Print the selected view separately. Keep exports in restricted storage and verify completeness before relying on them.

Use tests/finance.js for the disposable 3,000-draft indexed page plan and tests/workforce.js for a three-batch completeness probe with 205 additional missing agreements. Local results do not establish hosted latency, backup durability, peak throughput or concurrency limits. Repeat on an isolated hosted database before release.
