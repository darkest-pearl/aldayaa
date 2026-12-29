# Workforce management and employee privacy

## Operating boundary

Use /r/[restaurantSlug]/admin/workforce with a restaurant account. The page renders the permitted controls. GET and POST /api/restaurant-admin/workforce?restaurantSlug=… use current restaurant sessions, active accounts, permissions, active tenant and effective modules. Mutations require the configured origin. GET uses DIRECTORY (15 per page), REPORT, PROFILE with employeeId or PAYROLL. Select a restaurant-local YYYY-MM month. Success responses are private and no-store. Files are generated in the authenticated browser. Close tabs and secure printouts and downloads on shared devices.

Employee numbers are unique per tenant. Employee is separate from RestaurantUser. HR can register workers without account access. Use business contacts only. Never enter identity papers, medical findings, bank details, passwords or customer information in names, notes or evidence. For account linkage the owner independently verifies the person and account, selects the same-tenant SELF operator and explicitly confirms the account email. The server checks both identifiers, activity, tenant and capability. Both directions are unique. Session version changes force a new login. No email matching job runs. Never recycle a linked login.

| Restaurant authority | Scope |
| --- | --- |
| OWNER | Team, HR, scheduling, time, policy, linking, explicit withdrawal and both payroll functions. Separation still applies. |
| MANAGER | Team directory, scheduling and attendance review. No compensation or payroll rights. |
| HR | Personnel, lifecycle, balances and leave decisions. No compensation. |
| SCHEDULING | Templates, assignments, changes, absence and scheduling report. |
| TIMEKEEPING | Clock history, manual intervals, corrections, approval and time reports with ATTENDANCE. |
| PAY_PREPARE | Agreements, pay items, calculations and review submission with PAYROLL. |
| PAY_APPROVE | Financial review, approval, finalization and recording manual evidence with PAYROLL. |
| SELF | Linked employee only. Published shifts and requests, own time with ATTENDANCE, own finalized slips with PAYROLL. |
| SUPPORT, platform staff and unrelated operators | No workforce rights. |

Only owners edit staff grants. OPERATOR permissions compose. Adding a team capability extends access beyond SELF. Restrict these combinations, separate preparers from approvers and review linked credentials at every transfer. Team roles see basic directory fields. Only HR, owner and the linked employee see profile contact details. Ordinary operations reports contain no pay. Payroll amounts, agreements and adjustments stay in finance views except for the employee's finalized slip.

## Records and recovery

The additive 20261228000000_workforce_payroll migration extends the permission check, adds tenant-qualified references, uniqueness, state guards and append-only evidence, and changes three catalog entries. Employee, ShiftTemplate, WorkShift and WorkInterval retain employment, schedule and effective time. AttendanceEvent preserves original clock and correction evidence. LeavePolicy and WorkforceRequest hold decisions, cancellations, schedules and financial proposals. Compensation, PayrollPolicy, Timesheet, PayrollRun, PayLine and Disbursement retain calculation and evidence. WorkforceEvent records the actor and affected subject without duplicating salary amounts. Clocks, schedules, approvals and payroll share a transaction advisory lock per tenant before current authorization. Reapply scripts/roles.sql on a disposable upgrade. Never replace reviewed SQL with schema push.

Finish open intervals, cancel future assignments and resolve future leave before ending employment. Record the inclusive end date with a reason, then archive. To disable access use Withdraw login access separately. This revokes sessions, retains history and cannot disable an owner. Review high privilege staff separately under Staff. Use suspension or leave only by explicit decision. Leave approval never terminates employment. Review archival and recovery with the owner before making irreversible changes.

Set the policy retention review interval explicitly. Record local retention, legal hold, export custody, restoration access and purge decisions separately. Nothing automatically deletes employee or payroll evidence. Restore a protected snapshot in isolation, compare table contents and tenant references, reapply least privilege and verify immutable rows and account revocation before opening access. Never restore credentials to a shared rehearsal. Large batches should undergo load tests for the 20-second transaction timeout and tenant serialization.

See [scheduling and attendance](WORKFORCE_OPERATIONS.md), [payroll](PAYROLL.md), [policy checklist](WORKFORCE_POLICY.md) and [owner rehearsal](LOCAL_ACCEPTANCE.md).

## Optional workforce department

Use People & training for versioned records, learning and internal recruitment. Shared reviews shows current authorized proposals. See [Workforce agents](WORKFORCE_AGENTS.md) for scope, retention, limits and human responsibilities. These panels reuse the workforce API. The ordinary manual workflows remain available independently.
