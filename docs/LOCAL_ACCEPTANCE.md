# Owner acceptance on Windows

This rehearsal uses invented accounts and prices. Use a private Windows session with a private TEMP directory and a clean development checkout. Install Node 24.24.0 (24.x), npm and PostgreSQL 15 or newer with its bin directory on PATH. Use one PostgreSQL major version for all four tools. No system cluster, hosting login, external DNS, mail or payment account is needed.

From the repository root in PowerShell, with no dotenv files except .env.example and ports 3320 and 3323 free, run

```powershell
node --version
Get-Command initdb, pg_ctl, pg_dump, pg_restore
npm.cmd ci
npx.cmd playwright install chromium
.\scripts\acceptance.ps1 -Check
.\scripts\acceptance.ps1 -SkipBuild
```

The first command script checks prerequisites, installs locked dependencies into node_modules, generates Prisma, builds with a disconnected URL, and runs an automated rehearsal including sign-in, issuing a sample quote, local delivery and cleanup. Omit -SkipBuild after changing code. The interactive script creates another single-use SCRAM cluster on a random loopback port, applies the ordered migration SQL, installs the role grants and loads tests/demo-data.js. It starts the production build at http://127.0.0.1:3320/ with an allowlisted child environment and a local Stripe API simulator. Never connect this fixture to a shared network. Use Chromium on the literal loopback address so Secure host cookies work.

Open the printed local owner.html path privately. It contains temporary passwords, current authenticator codes and unexpired synthetic deliveries. Never share, sync, commit or photograph it. Reload the file for fresh codes. It updates every three seconds. The interactive `refresh` command also updates it immediately. Each privileged user has a distinct factor enrolled at initialization. Use each code once and wait for the next 30-second window after signing in. Use separate private browser profiles for separate users.

## Walkthrough

1. At http://127.0.0.1:3320/ compare the two synthetic packages and submit a custom application with an @example.invalid address. Review the FAQ and switch language with the floating control. Tab from the address bar to the skip link and language selector. Reload and check direction, currency and no horizontal clipping at 390 and 1280 pixels.
2. At http://127.0.0.1:3320/admin/login sign in as owner@example.invalid. Check http://127.0.0.1:3320/platform-admin for aggregate operations and leads. Open /platform-admin/packages and /platform-admin/operations. In another profile use sales@example.invalid at the same login. Verify /platform-admin/leads works and /platform-admin/billing is restricted. Use finance@example.invalid for separate billing review. For a new MFA enrollment use owner administration to issue an operator invitation, refresh the local inbox, then complete enrollment at http://127.0.0.1:3320/recovery with a disposable authenticator. Keep backup codes private. The local file only generates codes for initial factors.
3. With demo@example.invalid at the same login, use http://127.0.0.1:3320/admin/dashboard and /admin/menu. Check http://127.0.0.1:3320/public and its /menu, /gallery, /reservations and /order subpages. Use synthetic details, avoid outbound social and map links. Demo and platform administration use separate permissions.
4. At http://127.0.0.1:3320/platform-admin/quotations?lead=proposal open the sample draft for Saffron Table. Alternatively review Elm Cafe in /platform-admin/leads, progress through review and requirements confirmation, then create a draft with the synthetic AED policies. Preview totals, save, approve, issue and issue a customer code as owner. Verify /platform-admin/customers and the latest inbox entry.
5. At http://127.0.0.1:3320/customer exchange that single-use code. Check the printed terms, explicitly accept, and verify replay fails in another profile. From the quotation prepare a unique slug, provision the paused restaurant, issue an owner invitation and use the owner setup tab in a signed-out customer window. Choose a disposable password. For a trial use the platform activation controls with the agreed modules and approved test window. Check expiry and access. Use a separate application without a manual activation for payment testing.
6. **Fixture only.** Return to the accepted customer agreement with a fresh code as needed. Start test checkout and type `settle` in PowerShell. This completes all open simulated payment and setup sessions, sends signed synthetic events locally and runs reconciliation. No card, message or Stripe page is involved. Refresh verified status, check receipt, activation and invoice download. Opt in separately to recurring billing, `settle` again, then `renew` for the earliest scheduled boundary or `decline` to simulate failure. Only the worker clock advances. For recovery use the payment method action and `settle`. Review /platform-admin/billing. Cancel at period end and verify no new confirmation at the next boundary. Use fresh data for independent scenarios. A committed charge can require review. Never infer a refund from cancellation.
7. At http://127.0.0.1:3320/r/citrus/admin/login use client@example.invalid. Open http://127.0.0.1:3320/r/citrus/admin/settings. Upload a synthetic PNG, JPEG or WebP logo and cover, preview colors and type, enter Arabic copy and publish. Confirm drafts return 404 publicly, then publish gallery images individually. Check http://127.0.0.1:3320/r/citrus and /r/citrus/menu, /r/citrus/gallery, /r/citrus/order and /r/citrus/reservations. Switch language and verify the translated description. Domain proof uses automated synthetic host tests only.
8. Use the following paths relative to http://127.0.0.1:3320/r/citrus/admin/ in sequence. The fixture grants every currently available client module. Missing entitlements must hide controls and reject direct requests.

| Path | Expected observation |
| --- | --- |
| menu, gallery | Edit the sample dish and inspect published media |
| tables | Open the generated Patio QR URL. Its path is /r/citrus/table/patio and its token is generated per run. Never copy it into reports |
| orders, kitchen | Submit a table order and a pickup order, progress the kitchen queue and compare order history |
| reservations | Make a future booking in the public page. Track it with the synthetic phone and reference, then check staff status |
| inventory, recipes | Create stock, connect the dish to an ingredient and preview consumption before applying once |
| suppliers, purchase-requests | Create a supplier and a request with a stock line. No vendor communication is sent |
| purchase-invoices | Record a synthetic invoice, receive stock once, record a supplier payment and verify currency |
| reports, audit-logs | Check date filters, separate currency totals and matching write history |

See [route inventory](ROUTE_INVENTORY.md) for exact access and paths. These steps exercise local controls. Hosted ingress, real delivery, hosted checkout, actual processor fees, live DNS and backups remain separate acceptance gates.

## Stop and recovery

Type `stop` in the interactive terminal. Close the private file and browser profiles. The harness terminates Next and the simulator, stops its own PostgreSQL process and removes its temporary folder. Confirm the printed path is gone. For an abnormal termination, identify the exact printed aldayaa-test-* directory in your private TEMP and check its data/postmaster.pid and port against the fixture before using `pg_ctl -D "<exact fixture directory>\data" -m fast -w stop`. Verify no application process remains on port 3320. Remove only that confirmed ephemeral folder including owner.html. Never use a wildcard cleanup. Start again for a fresh database and fresh credentials.

## Repeatable service rehearsal

The check command also runs tests/operations.js. To repeat after a local build with Chromium installed, run `node scripts/acceptance.js --check`. Use the interactive session for manual checks. Only the temporary private owner.html contains generated credentials. Use separate browser profiles or sign out between roles at http://127.0.0.1:3320/r/citrus/admin/login. Synthetic tenant addresses have the following prefixes at example.invalid.

| Prefix | Expected access |
| --- | --- |
| client | Tenant OWNER, policy, staff and reports |
| manager | Purchased operations, stock overrides and reporting |
| waiter | Table orders, own change requests, cancellation and closure |
| kitchen | Active ticket preparation, no customer details or totals |
| cashier | Counter orders and manual collections |
| inventory | Stock and movements |
| procurement | Suppliers, requests and receiving |
| reservations | Booking management |

1. Visit http://127.0.0.1:3320/r/citrus/order and order one Charcoal grill for pickup using synthetic details. Opt in to simulation. Note the reference.
2. In http://127.0.0.1:3320/r/citrus/admin/service use Kitchen to accept and begin preparation. At /r/citrus/admin/inventory rice falls from 5 to 4.875 kg once. Mark Ready and Served. A second stale update must fail.
3. First open a shift in Reconciliation using AED and a float of 10. In Cashier find the reference and record the outstanding amount as cash or external terminal. Confirm zero outstanding. Request a correction and verify the original amount remains. In Reports compare completed gross minor units by currency and the stock movement. Simulate notices twice. The second run should have no work.
4. Open http://127.0.0.1:3320/r/citrus/admin/tables as manager. Follow the current Patio order link privately and submit a QR order. As waiter select Patio, add an item and preparation note, send, request a change and cancel your ticket. Check one occupied session. Settle or cancel the other ticket before closing. Rotate the table link and verify the old one fails.
5. Request 50 grills. Confirm preparation stops for shortage. Use an authorized reason for a bypass or replenish and retry. Cancel a separately prepared order. Stock stays consumed until a manager records a justified return. Mark a dish unavailable and verify stale baskets fail.
6. In Bookings set four seats, 90 minutes and the restaurant time zone. At http://127.0.0.1:3320/r/citrus/reservations submit overlapping future requests for three guests each. Only one should fit. Confirm and cancel at /r/citrus/admin/reservations, then retry. Check mobile Arabic, tablet kitchen and desktop cashier. Follow the cleanup steps above.

## Locate credentials and repeat Batch 85

Use `.\scripts\acceptance.ps1 -Open` from this checkout for the default interactive instance. Use `.\scripts\acceptance.ps1 -Alternate -Open` for the second instance. No secret is printed. Reload owner.html for current codes. The file belongs only to its live disposable cluster. Use separate browser profiles and wait for a fresh code after a successful sign-in. Do not use hosted URLs.

The alternate instance uses http://127.0.0.1:3321/admin/login for owner@example.invalid (platform OWNER), sales@example.invalid (SALES), finance@example.invalid (FINANCE) and demo@example.invalid (DEMO), with generated passwords and current codes. At http://127.0.0.1:3321/r/citrus/admin/login use client@example.invalid (restaurant OWNER), manager@example.invalid (MANAGER) or waiter, cashier, kitchen, inventory, procurement and reservations at example.invalid (scoped OPERATOR). The destination paths are /platform-admin, /admin/dashboard and /r/citrus/admin. Browser cookies are shared across ports. Keep separate profiles for simultaneous rehearsals.

For a managed background run, `.\scripts\acceptance.ps1 -Alternate -Stop` retires only that disposable instance, including its data and credentials. For an interactive run type `stop`. Wait for shutdown. In a clean copy with no active build or rehearsal, run `.\scripts\acceptance.ps1 -Alternate -Verify` to rebuild and generate a fresh database. Append -SkipBuild only if the build matches the source. Keep the terminal open. Use -Open in another terminal. Automated -Check uses independent port 3323. Never replace dependencies or build files used by a running instance.

1. Open a register with a float. Enter a Patio ticket as waiter, prepare in Kitchen and check ingredient deduction. Separately place an opted-in customer pickup. Process Communications while READY and verify SIMULATED once. Staff-created orders do not assert customer consent.
2. Finish the ticket. Collect cash, request a partial reduction against the exact entry and approve as a separate manager. Record the new outstanding amount by terminal. Count physical cash excluding the terminal. Submit and approve as a separate manager. Print the page.
3. Count rice at 0.5 kg with a reason. At the 1 kg threshold check a suggestion of 1.5 kg. Draft, submit and approve at AED 2 per kg as owner. Record Ordered. Receive 0.6 kg and reject 0.1 kg damaged. Receive the remaining 0.9 kg. Stock is now 2 kg. Link a recorded invoice for 1.5 kg at AED 2.20 and verify the AED 0.20 unit variance and AED 3.30 manual balance.
4. Check the Stock control report, Arabic navigation and Publishing. Verify revocation and concurrent cases with `node scripts/acceptance.js --check` on an unused port. Synthetic worker and payment tests never contact providers.

## Batch 86 workforce rehearsal

Keep the existing 3320 and -Alternate 3321 sessions running. A separate -Workforce selector targets 3322. Each session needs its own build directory. For an already running 3322 session open the private account file only.

```powershell
.\scripts\acceptance.ps1 -Workforce -Open
```

Use a separate browser profile for each identity and port because cookies ignore port numbers. Open http://127.0.0.1:3322/r/citrus/admin/login and then http://127.0.0.1:3322/r/citrus/admin/workforce. Find the restaurant owner (client), manager, hr, self, trainee, pay_prepare and pay_approve in the private file. Use generated codes where present. Never include their values in reports. The platform owner is a different identity. Refresh the private file before use. A fresh MFA sign-in is needed after ten minutes for sensitive payroll actions. Use new codes.

### Synthetic example only

1. HR creates E02 starting 16 March 2024, monthly, Floor department. The owner verifies and links the unassigned trainee account. Sign in again as trainee. Only E02 should appear. The separate self account is linked to E01.
2. Manager creates an overnight template 22:00 to 06:00 with a 30-minute break. Select March 2024, E01 and 8 March. Assign one week, publish and inspect the calendar. Record manual work from 22:10 to 06:00 with a 30-minute break. In a separate current-month session as self, try clock-in, break, resume and exit.
3. As self request a March correction to 22:00 through 06:00 with the same break. Manager approves. The owner approves a paid annual category effective 1 March with 480 minutes per day and partial leave. HR requests a +240 minute opening balance for E01 effective 1 March. Owner approves. Self requests 240 minutes on 12 March at 09:00. HR approves. Balance should reach zero.
4. Manager finalizes March for E01 with 25200 regular and 1800 overtime seconds. Owner configures policy effective 1 March, calendar proration, half-up rounding, 160 monthly hours, 15000 overtime basis points, retain monthly pay and a synthetic retention review interval. The preparer records E01 hourly AED 10 effective 1 March and E02 monthly AED 3100 effective 16 March, both with zero allowance. Submit an AED 1 bonus for E01 and approve separately as pay_approve.
5. Preparer starts March draft, calculates and submits. Resolve all employee errors before submission. Independent pay_approve approves and finalizes. Expected synthetic net totals are AED 118.50 and AED 1600.00. Self can print only E01. Check Arabic on mobile. Approver can record a synthetic external receipt reference. No money moves.
6. In E01 as preparer copy the prior slip ID. Select April and request an AED 3.25 credit with that ID and reason. Approve separately. March stays unchanged. In Service and Drawer, file a discrepancy against a closed approved collection, review with a different manager and verify unchanged totals.

### Restart only when intended

- In an unused checkout with dependencies and Chromium available, `.\scripts\acceptance.ps1 -Workforce -Verify` builds and launches a fresh 3322 instance when free. Keep the interactive terminal open. `.\scripts\acceptance.ps1 -Check` uses 3323 and disposes of its own test cluster.
- Use `.\scripts\acceptance.ps1 -Workforce -Stop` only to destroy that managed 3322 rehearsal. In foreground use `stop`. Unqualified -Open, -Stop and -Verify still select 3320. The -Alternate switch selects 3321. Never run a stop command against data you want to retain. Avoid building in any directory backing a running fixture.

## Optional Batch 87 finance rehearsal

Preserve any active owner sessions on 3320, 3321 and 3322. Use a separate clean checkout with no dotenv files and the local prerequisites above. Choose one temporary run. From the repository root, `.\scripts\acceptance.ps1 -Check` uses disposable port 3323 and runs the full synthetic workflow including restore. It cleans up on completion.

For optional interactive work use `.\scripts\acceptance.ps1 -Finance -Verify` on free loopback port 3324. Keep the foreground console open. Use `.\scripts\acceptance.ps1 -Finance -Open` to open only its private credentials page. Never share that page, codes, password, token, session or database URL. Use different browser profiles for each environment and account. Cookies are shared across ports on a hostname.

- At `/r/citrus/admin/login` use finance_prepare@example.invalid and finance_approve@example.invalid in separate profiles. The first can propose accounting setup under Finance. The second reviews and approves. Use finance_report@example.invalid to check reporting without payroll. Platform finance has a distinct login and no tenant authority.
- Follow [accounting](ACCOUNTING.md) and the [tax checklist](TAX_REPORTING.md). Select synthetic policies, today’s period and AED. Complete an order through kitchen, collect in a cashier shift and obtain separate sign-off. Post source drafts in sequence, supplying reviewed opening stock evidence. Verify tax and bank reconciliation against independent synthetic records.
- Use the automated check for a fully populated scenario. The optional session starts with sample accounts for manual practice. When the owner authorizes disposal of that specific instance, type `stop` in its foreground console or use `.\scripts\acceptance.ps1 -Finance -Stop`. This destroys only the selected managed fixture. For earlier instances the selectors are no switch for 3320, -Alternate for 3321 and -Workforce for 3322. Check the target with -Open first. Never stop a retained fixture or delete its database.

## Optional Batch 88 assistant rehearsal

Reuse the optional finance selector on an unused 3324 for the latest build. Keep 3320, 3321 and 3322 intact. The automatic -Check run uses 3323 and exits. The interactive fixture starts with AI disabled and uses the deterministic contract adapter. Keep accounts in separate profiles and retrieve credentials only with the corresponding private -Open selector.

1. As the synthetic platform owner go to /platform-admin/assistant. Allow Citrus Kitchen with the fixture defaults, keeping spend at zero. As the Citrus owner open /r/citrus/admin/assistant, enable English, Arabic and preparation suggestions, and save.
2. On /r/citrus/order request two grills without salt. Compare prices and quantities, change the notes, cancel the first quote, then confirm. Repeat in Arabic. Use the existing operations and finance walkthrough to complete, collect and post.
3. As manager ask about sales, preparation, inventory and reorder. Check missing forecasts on sparse data. Review a purchase draft and leave supplier submission untouched. Compare posted results with the finance owner. Pause AI and verify that manual ordering still works.
4. Run -Check for automated revocation, budget, receipt, credit and restoration coverage. The [release matrix](BATCH_89_RELEASE_MATRIX.md) distinguishes local proof from hosted and provider acceptance.

## Digital workforce rehearsal

Keep existing owner sessions intact. Run `node scripts/acceptance.js --check` on free loopback 3323 after a disconnected build. This uses disposable PostgreSQL, synthetic accounts, Chromium and restoration. Leave ports 3320 through 3322 alone. For an interactive rehearsal on a free 3324 use `node scripts/acceptance.js --finance` in a private console. Use only the temporary local account sheet.

1. As platform owner open Agent operations, expand Citrus Kitchen and explicitly allow an evaluation service with a positive quota. Set a level ceiling. Check that the owner must still activate it.
2. As Citrus owner open Digital workforce, choose the agent, enter a time zone and save a mandate. Select Run now. Enter `agents` in the rehearsal console and refresh the page. Repeat in Arabic. Inspect evidence, proposals, usage and notices. An inventory count and a preferred supplier may be needed for a purchase draft.
3. Activate the executive briefing after the source reports. Check omitted departments, then pause access while work is queued. Drain and verify expiry and manual service access. Stop with `stop` and verify port cleanup. Never copy local credentials, private links or underlying records into a review.

## Digital finance and administration

On the isolated check environment the same operational acceptance journey in tests/operations.js and tests/finance.js now runs tests/agent-finance.js. It exercises inventory receiving, vendor posting, sales, collections, compensation, fiscal classifications and bank matching. Check the role failures, human conversions and independent approvals, posted report comparison and the final backup restore. The invoice and draft volume samples roll back. No external accounts or provider traffic are used.

For interactive evaluation use a fresh private 3324 rehearsal. Establish the accounting book and ordinary period with two different authorized staff. As platform owner assign only the selected synthetic evaluation services. As restaurant owner open Digital workforce, choose the finance service, inspect source requirements, select period and currency and explicitly authorize the sources. Opt into staff review or the executive briefing separately. Choose level 3, activate and queue a review. Run the agents console command. Inspect Finance department in both languages. In Finance, a qualified preparer may create a journal draft or a pending exact bank match. Recheck the source in the ordinary desk, submit a draft and ask a different authorized test identity to review. Verify denial on self-approval and stale evidence. Pause, refresh and verify source access disappears while manual Finance remains available. Stop the disposable session normally.

## Batch 91

Run node scripts/acceptance.js --check after the disconnected build with disposable PostgreSQL, Chromium and port 3323 available. Keep existing owner sessions on 3320–3322 untouched. tests/agent-people.js exercises workforce mandates, shortfalls, approvals, revoked visibility, learner scope, hiring, role boundaries, a synthetic 300-person week and English and Arabic pages. Review draft actions in the owner center or under Shared reviews. Check that manual administration remains usable while paused. Restore verifies both new tables. Never use real personnel or applicant records.

## Batch 92

Run `node scripts/acceptance.js --check` on free loopback 3323 after the disconnected production build. Leave 3320 through 3322 untouched. The synthetic run exercises the eight new definitions, reference and phone checks, local membership replays, template intake, restricted and stale decisions, capacity conflicts, dietary referral, consent withdrawal, destination changes, cooldown, cancellation, expiry and executive revocation. The case and sale volume fixtures roll back. Confirm restored records and grants, English and Arabic reviews and manual operations.

For interactive rehearsal on free 3324, use the finance selector above. Assign only synthetic evaluation principals and explicitly authorize their sources in Digital Workforce. Open Service, then Guests & revenue. Enter an internal wait or event, check the slot, run the matching principal and review the proposal. Check the urgent queue as manager. Compare access as reservations staff. Approve a plan and draft separately as owner. Verify that simulation sends nothing. Purge expired records and end the disposable session.

## Batch 93 coordination rehearsal

Run the established isolated acceptance check after the production build. tests/agent-manager.js follows the guest scenarios and starts a fresh synthetic request window on the disposable database. Use 3323 and leave 3320–3322 untouched. No external provider or real identities. The second restaurant uses synthetic database enrollment. The first exercises owner and platform APIs. Restoration compares gate, guide, plan, step and ledger data.

One local run with two workers and two restaurants completed five objectives and 26 observations. Demand used six contributors, shortage three, service eight, administration eight and the other tenant one. The longest objective took 696 ms from admission to finalization. Maximum child processing was 35 ms and queue wait 653 ms. The worker sweep took 722 ms. Two simultaneous admissions returned one root in 42 ms. A deliberately held claim lock yielded zero claims in a 61 ms worker pass. Cancellation took 13 ms and fenced the old ticket. A count and current-mandate check with 3,000 additional historical tasks took 4 ms.

Verify expired lease recovery with a replacement ticket, bounded exhaustion producing partial evidence, overdue roots, grant revocation, knowledge replacement, concurrent assistant and manager reservations at concurrency one, a one-token denial with deterministic fallback, and emergency pause. Check English desktop and Arabic mobile launch, cancellation, guide search, direction and layout. These measurements include local scheduling and database overhead and are unsuitable for hosted capacity promises. Repeat at deployment scale with actual pool limits, long transactions, tenant skew, clock boundaries, sustained backlogs and operational alerts.

## Batch 94 commercial rehearsal

Keep the database, merchant fixture, sessions and accounts ephemeral. Build against the disconnected URL before either browser suite. Do not rebuild while the fixtures serve the production build. Use the dynamic integration port and 3323 for the operations rehearsal. Verify both fresh and upgraded schema paths, reapply role grants and compare restored offers, passes, subscription revisions, period evidence, tasks and shared usage.

The integration harness uses the existing local signed checkout and recurring contract. tests/market-journey.js covers offer and package validation, synthetic customer acceptance, grant conversion, explicit activation, the restricted worker, replay, concurrent final admissions, revocation, next-period changes and cancellation. It exercises English desktop and Arabic mobile discovery and the platform editor. Earlier suites retain independent payment, recovery, approval and coordination cases. The clock-injected renewal issues a future-dated grant. It does not change the database clock or authorize early use.

A local synthetic run took 901 ms for the billing-worker pass after signed event delivery and 48 ms for two HTTP admissions racing for one remaining package task. One admission succeeded. These are single observations including process startup, unrelated reconciliation and request overhead. Use repeat workloads with realistic tenant skew, continued scheduling, full-period usage and restored databases for any capacity decision. No monetary or production performance inference is justified.

## Batch 95 standalone and hybrid simulation

Use the existing disconnected production build, then npm run test:integration on its own fresh local fixture. The operational rehearsal uses node scripts/acceptance.js --check on 3323. Leave owner environments on 3320–3322 untouched. Never rebuild while either fixture serves the application.

The [integration contract](INTEGRATIONS.md) describes the permitted capabilities and recovery steps. tests/connector-unit.js checks the schema matrix, signature and context checks, replay, input limits and canonical conversions. tests/integration-journey.js uses the signed payment fixture and two new commercial relationships. Verify zero native grants for the standalone customer, independent mandates, scoped evidence and absence of native proposals. Compare 64 matching SKUs once and reject a changed balance. Inspect the shortage and inbound procurement conflict, then revoke the feed and verify that review is fenced. Restore and compare gates, feeds, jobs and audit history. Restoration in a differently named database is for evidence inspection only.

Exercise pagination by committing a page, discarding the handler state, loading the saved cursor and resuming from a new request. A competing request with the same cursor must lose. Test transient recovery, terminal backoff, partial and malformed rejection, cancellation, allowance exhaustion and emergency pause. This rehearsal covers request restart at a transaction boundary. No long-lived network daemon is installed.

One isolated Windows run processed 256 stock records in 16 pages in 340 ms and 64 incremental changes in four pages in 109 ms. Twenty sequential indexed service and evidence authorization queries took 22 ms. Comparing 64 native items with 64 external records and activating the matching mandate took 17 ms. These are single local observations. The sync timings include local HTTP, queueing and database overhead. They do not measure hosted throughput or real provider latency.

## Batch 96

Run the disconnected build, route check, unit, hardening, integration and non-interactive acceptance commands above. The existing local check on 3323 runs tests/specialists.js after the coordination suite. It exercises native daypart demand, shortages and equipment gating, reported waste and posted value, independent service and corrective reviews, persistent holds, expired and renewed documentation, corrected meter rollover, individual loss investigations, two concurrent objectives and the bilingual register and printable sheet. Restore compares the new records. Integration covers synthetic commercial admission, exhaustion and revocation. Use disposable data only.

In one local run, six restaurants each had all seven specialist families due at once. An additional manual job lost its lease, and a competing tick reservation held the first scheduled principal during pass one. The restricted worker completed 32 jobs in 842 ms and 11 in 273 ms. Median and maximum task queue waits were 461 and 602 ms, and maximum processing was 94 ms. Every restaurant received seven scheduled completions and every family six. The interrupted job recovered once. Queue wait starts at admission, so also track total burst drain time (1,115 ms here). This finite workload does not establish sustained capacity or a hosted latency guarantee.

## Batch 97

The isolated check includes customer invoices and statements in English and Arabic, a scheduling counterexample, 1,000 additional equipment rows and retention under a reversible legal hold. The [completion register](COMPLETION.md) distinguishes fixture evidence from independent acceptance. Keep existing owner environments untouched.
