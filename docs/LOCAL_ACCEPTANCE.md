# Owner acceptance on Windows

This rehearsal uses invented accounts and prices. Use a private Windows session with a private TEMP directory and a clean development checkout. Install Node 24.24.0 (24.x), npm and PostgreSQL 15 or newer with its bin directory on PATH. Use one PostgreSQL major version for all four tools. No system cluster, hosting login, external DNS, mail or payment account is needed.

From the repository root in PowerShell, with no dotenv files except .env.example and port 3320 free, run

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

For a managed background run, `.\scripts\acceptance.ps1 -Alternate -Stop` retires only that disposable instance, including its data and credentials. For an interactive run type `stop`. Wait for shutdown. In a clean copy with no active build or rehearsal, run `.\scripts\acceptance.ps1 -Alternate -Verify` to rebuild and generate a fresh database. Append -SkipBuild only if the build matches the source. Keep the terminal open. Use -Open in another terminal. Automated -Check also needs port 3321. Never replace dependencies or build files used by a running instance.

1. Open a register with a float. Enter a Patio ticket as waiter, prepare in Kitchen and check ingredient deduction. Separately place an opted-in customer pickup. Process Communications while READY and verify SIMULATED once. Staff-created orders do not assert customer consent.
2. Finish the ticket. Collect cash, request a partial reduction against the exact entry and approve as a separate manager. Record the new outstanding amount by terminal. Count physical cash excluding the terminal. Submit and approve as a separate manager. Print the page.
3. Count rice at 0.5 kg with a reason. At the 1 kg threshold check a suggestion of 1.5 kg. Draft, submit and approve at AED 2 per kg as owner. Record Ordered. Receive 0.6 kg and reject 0.1 kg damaged. Receive the remaining 0.9 kg. Stock is now 2 kg. Link a recorded invoice for 1.5 kg at AED 2.20 and verify the AED 0.20 unit variance and AED 3.30 manual balance.
4. Check the Stock control report, Arabic navigation and Publishing. Verify revocation and concurrent cases with `node scripts/acceptance.js --check` on an unused port. Synthetic worker and payment tests never contact providers.
