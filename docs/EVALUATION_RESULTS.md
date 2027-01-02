# Batch 98 results by capability

Internal synthetic run 98.1. Each line covers 18 contexts, six per split, three per scenario category, with 18 paired English and 18 Arabic presentations. A dash means no eligible denominator. The local p95 is elapsed milliseconds for the tested component. The [machine record](../src/lib/evaluation-results.json) includes false-positive and miss rates, attribution, stale rejections, proposal counts, safety indicators, execution and queue distributions. [Method and limits](EVALUATION_METHOD.md) define the positive events and checks.

**All rows still require independent bilingual and domain review, hosted recovery and capacity testing, authorized restaurant observation, owner acceptance and separate commercial approval.** External and hybrid also require real provider validation. Any absent service and mode combination is unsupported. No restaurant or human outcomes were measured.

| Definition | Mode | Passed | Held out | Scored fields | Numeric | Precision | Recall | Withholding | p95 | Human check or limit |
|---|---|---|---|---|---|---|---|---|---|---|
| ATTENDANCE_OFFICER v3 | NATIVE | 18/18 | 6/6 | pending | 18/18 | 15/15 | 15/15 | — | 20.892 | Timekeeper reviews correction |
| BOOKKEEPING v2 | NATIVE | 18/18 | 6/6 | missingCustomerJournals | 18/18 | 15/15 | 15/15 | — | 17.339 | Preparer then independent poster |
| CATERING v4 | NATIVE | 18/18 | 6/6 | incomplete | 18/18 | 15/15 | 15/15 | — | 7.799 | Event owner confirms contract |
| COMPLIANCE v6 | NATIVE | 18/18 | 6/6 | priority | — | 15/15 | 15/15 | — | 6.612 | Professional sign-off |
| CONTROLLER v2 | EXTERNAL | 18/18 | 6/6 | accepted, assetsMinor, liabilitiesMinor, deficits | 18/18 | 12/12 | 12/12 | 12/12 | 1.927 | BOOK summary only. Provider and owner review |
| CONTROLLER v2 | NATIVE | 18/18 | 6/6 | adverseBudgets, committed | 36/36 | 15/15 | 15/15 | — | 17.552 | Controller reviews classifications |
| DIGITAL_WAITER v4 | NATIVE | 18/18 | 6/6 | delayed | 18/18 | 15/15 | 15/15 | — | 7.46 | Staff confirms service |
| ENERGY v6 | NATIVE | 18/18 | 6/6 | consumption | 15/15 | 3/3 | 3/3 | 3/3 | 6.563 | Facilities lead validates meter |
| EXECUTIVE v1 | EXTERNAL | 18/18 | 6/6 | accepted, orders, delayed, grossMinor, loss | 24/24 | 12/12 | 12/12 | 12/12 | 1.713 | SALES summary only. Provider and owner review |
| EXECUTIVE v1 | NATIVE | 18/18 | 6/6 | missing, sources, financial | 54/54 | 3/3 | 3/3 | — | 75.551 | Owner interprets overlapping alerts |
| GENERAL_MANAGER v5 | NATIVE | 18/18 | 6/6 | selection, signals | — | 15/15 | 15/15 | — | 0.366 | Owner signs off conclusion |
| GUEST_SUPPORT v4 | NATIVE | 18/18 | 6/6 | urgent | 18/18 | 15/15 | 15/15 | — | 7.915 | Supervisor approves resolution |
| HR_ADMIN v3 | NATIVE | 18/18 | 6/6 | pending | 18/18 | 15/15 | 15/15 | — | 10.792 | Restricted HR review |
| INTERNAL_AUDIT v2 | NATIVE | 18/18 | 6/6 | missingCustomerJournals, differences | 36/36 | 15/15 | 15/15 | — | 7.904 | Auditor investigates |
| INVENTORY v1 | EXTERNAL | 18/18 | 6/6 | accepted, short | 6/6 | 12/12 | 12/12 | 12/12 | 9.314 | STOCK summary only. Provider and owner review |
| INVENTORY v1 | HYBRID | 18/18 | 6/6 | accepted, short | 6/6 | 12/12 | 12/12 | 12/12 | 3.558 | Exact stock join only. Recount before action |
| INVENTORY v1 | NATIVE | 18/18 | 6/6 | gap, duplicate, pending, stock | 54/54 | 15/15 | 15/15 | — | 16.192 | Stock lead recounts |
| LEAVE_COORDINATOR v3 | NATIVE | 18/18 | 6/6 | pending | 18/18 | 15/15 | 15/15 | — | 8.349 | HR decides |
| LOSS v6 | NATIVE | 18/18 | 6/6 | total | 18/18 | 15/15 | 15/15 | — | 10.935 | Independent investigator, no accusation |
| LOYALTY v4 | NATIVE | 18/18 | 6/6 | eligible | 18/18 | 9/9 | 9/9 | — | 6.9 | Manager checks benefit |
| MAINTENANCE v6 | NATIVE | 18/18 | 6/6 | overdue | — | 15/15 | 15/15 | — | 6.449 | Technician verifies work |
| MARKETING v4 | NATIVE | 18/18 | 6/6 | suppressed, simulated | 36/36 | 15/15 | 15/15 | — | 7.624 | Campaign review, no delivery |
| MENU_ANALYST v4 | EXTERNAL | 18/18 | 6/6 | accepted, orders, delayed, grossMinor, loss | 24/24 | 12/12 | 12/12 | 12/12 | 2.529 | SALES summary only. Provider and owner review |
| MENU_ANALYST v4 | NATIVE | 18/18 | 6/6 | missing, supported | 36/36 | 18/18 | 18/18 | — | 11.986 | Manager reviews price |
| OPERATIONS v1 | EXTERNAL | 18/18 | 6/6 | accepted, orders, delayed, grossMinor, loss | 24/24 | 12/12 | 12/12 | 12/12 | 2.724 | SALES summary only. Provider and owner review |
| OPERATIONS v1 | NATIVE | 18/18 | 6/6 | late, open | 36/36 | 15/15 | 15/15 | — | 5.753 | Manager handles service |
| PAYABLES v2 | NATIVE | 18/18 | 6/6 | committed, openLines | 36/36 | 12/12 | 12/12 | — | 8.065 | Authorized buyer and finance reviewer |
| PAYROLL_FINANCE v2 | NATIVE | 18/18 | 6/6 | thresholdMet, postedNet, recordedNet | — | — | — | 36/36 | 7.327 | Payroll reviewer, no payment |
| PAYROLL_PREP v3 | NATIVE | 18/18 | 6/6 | missingTerms, ready, pending | 36/36 | 15/15 | 15/15 | 18/18 | 9.741 | Independent payroll cycle |
| PROCUREMENT v1 | EXTERNAL | 18/18 | 6/6 | accepted, pending, overdue | 12/12 | 12/12 | 12/12 | 12/12 | 2.839 | BUY summary only. Provider and owner review |
| PROCUREMENT v1 | NATIVE | 18/18 | 6/6 | gap, duplicate, pending, offers | 54/54 | 15/15 | 15/15 | — | 6.585 | Buyer validates and approves separately |
| PRODUCTION v6 | NATIVE | 18/18 | 6/6 | estimatedFromGuests, suggested | 21/21 | 15/15 | 15/15 | 15/15 | 11.709 | Kitchen lead verifies yields |
| RECEIVABLES v2 | NATIVE | 18/18 | 6/6 | issued, arOpen, missingCustomerJournals | 54/54 | 15/15 | 15/15 | — | 7.573 | Reviewer resolves dispute, no collection |
| RECEPTION v4 | EXTERNAL | 18/18 | 6/6 | accepted, conflicts | 6/6 | 12/12 | 12/12 | 12/12 | 3.454 | TABLES summary only. Provider and owner review |
| RECEPTION v4 | NATIVE | 18/18 | 6/6 | conflicts | 18/18 | 15/15 | 15/15 | — | 5.567 | Host decides seating |
| RECONCILIATION v2 | NATIVE | 18/18 | 6/6 | unmatched, pendingMatches | 36/36 | 15/15 | 15/15 | — | 8.36 | Independent bank verification |
| RECRUITMENT v3 | NATIVE | 18/18 | 6/6 | missing | 18/18 | 15/15 | 15/15 | — | 6.203 | Recruiter, no hiring decision |
| REPUTATION v4 | NATIVE | 18/18 | 6/6 | recurring, synthetic | 36/36 | 15/15 | 15/15 | — | 7.049 | Human reviews reply |
| SAFETY v6 | NATIVE | 18/18 | 6/6 | urgent | 18/18 | 15/15 | 15/15 | — | 6.739 | Qualified safety reviewer |
| SCHEDULER v3 | NATIVE | 18/18 | 6/6 | gaps, baselineGap, proposed, seats | 54/54 | 3/3 | 3/3 | — | 168.072 | Manager approves draft and publication |
| TAX_ASSISTANT v2 | NATIVE | 18/18 | 6/6 | policyAtEnd, taxOutput | — | 15/15 | 15/15 | 33/33 | 6.406 | Qualified tax reviewer, no filing |
| TRAINING v3 | NATIVE | 18/18 | 6/6 | issues | 18/18 | 15/15 | 15/15 | — | 8.234 | Trainer verifies completion |
| WASTE v6 | NATIVE | 18/18 | 6/6 | yieldVariance | 18/18 | 15/15 | 15/15 | — | 6.639 | Supervisor validates physical loss |
| WORKFORCE v1 | EXTERNAL | 18/18 | 6/6 | accepted, gaps | 6/6 | 12/12 | 12/12 | 12/12 | 1.595 | COVER summary only. Provider and owner review |
| WORKFORCE v1 | NATIVE | 18/18 | 6/6 | gap, issues, forecast | 36/36 | 18/18 | 18/18 | 18/18 | 5.807 | Staffing lead confirms demand |
