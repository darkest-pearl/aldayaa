# Owner acceptance on Windows

This rehearsal uses invented accounts and prices. Use a private Windows session with a private TEMP directory and a clean development checkout. Install Node 24.24.0 (24.x), npm and PostgreSQL 15 or newer with its bin directory on PATH. Use one PostgreSQL major version for all four tools. No system cluster, hosting login, external DNS, mail or payment account is needed.

From the repository root in PowerShell, with no dotenv files except .env.example and port 3320 free, run

```powershell
node --version
Get-Command initdb, pg_ctl, pg_dump, pg_restore
.\scripts\acceptance.ps1 -Check
.\scripts\acceptance.ps1 -SkipBuild
```

The first command script checks prerequisites, installs locked dependencies into node_modules, generates Prisma, builds with a disconnected URL, and runs an automated rehearsal including sign-in, issuing a sample quote, local delivery and cleanup. Omit -SkipBuild after changing code. The interactive script creates another single-use SCRAM cluster on a random loopback port, applies the ordered migration SQL, installs the role grants and loads tests/demo-data.js. It starts the production build at http://127.0.0.1:3320/ with an allowlisted child environment and a local Stripe API simulator. Never connect this fixture to a shared network. Use Chromium on the literal loopback address so Secure host cookies work.

Open the printed local owner.html path privately. It contains temporary passwords, current authenticator codes and unexpired synthetic deliveries. Never share, sync, commit or photograph it. Type `refresh` in PowerShell and reload that file for fresh codes. Each privileged user has a distinct factor enrolled at initialization. Use each code once and wait for the next 30-second window after signing in. Use separate private browser profiles for separate users.

## Walkthrough

1. At http://127.0.0.1:3320/ compare the two synthetic packages and submit a custom application with an @example.invalid address. Review the FAQ and switch language with the floating control. Tab from the address bar to the skip link and language selector. Reload and check direction, currency and no horizontal clipping at 390 and 1280 pixels.
2. At http://127.0.0.1:3320/admin/login sign in as owner@example.invalid. Check http://127.0.0.1:3320/platform-admin for aggregate operations and leads. Open /platform-admin/packages and /platform-admin/operations. In another profile use sales@example.invalid at the same login. Verify /platform-admin/leads works and /platform-admin/billing is restricted. Use finance@example.invalid for separate billing review. For a new MFA enrollment use owner administration to issue an operator invitation, refresh the local inbox, then complete enrollment at http://127.0.0.1:3320/recovery with a disposable authenticator. Keep backup codes private. The local file only generates codes for initial factors.
3. With demo@example.invalid at the same login, use http://127.0.0.1:3320/admin/dashboard and /admin/menu. Check http://127.0.0.1:3320/public and its /menu, /gallery, /reservations and /order subpages. Use synthetic details, avoid outbound social and map links. Demo and platform administration use separate permissions.
4. At http://127.0.0.1:3320/platform-admin/quotations?lead=proposal open the sample draft for Saffron Table. Alternatively review Elm Cafe in /platform-admin/leads, progress through review and requirements confirmation, then create a draft with the synthetic AED policies. Preview totals, save, approve, issue and issue a customer code as owner. Verify /platform-admin/customers and the latest inbox entry.
5. At http://127.0.0.1:3320/customer exchange that single-use code. Check the printed terms, explicitly accept, and verify replay fails in another profile. From the quotation prepare a unique slug, provision the paused restaurant, issue an owner invitation and use the owner setup tab in a signed-out customer window. Choose a disposable password. For a trial use the platform activation controls with the agreed modules and approved test window. Check expiry and access. Use a separate application without a manual activation for payment testing.
6. **Fixture only.** Return to the accepted customer agreement with a fresh code as needed. Start test checkout and type `settle` in PowerShell. This completes all open simulated payment and setup sessions, sends signed synthetic events locally and runs reconciliation. No card, message or Stripe page is involved. Refresh verified status, check receipt, activation and invoice download. Opt in separately to recurring billing, `settle` again, then `renew` for the earliest scheduled boundary or `decline` to simulate failure. Only the worker clock advances. For recovery use the payment method action and `settle`. Review /platform-admin/billing. Cancel at period end and verify no new confirmation at the next boundary. Use fresh data for independent scenarios. A committed charge can require review. Never infer a refund from cancellation.
7. At http://127.0.0.1:3320/r/citrus/admin/login use client@example.invalid. Open http://127.0.0.1:3320/r/citrus/admin/settings. Upload a synthetic PNG, JPEG or WebP logo and cover, preview colors and type, enter Arabic copy and publish. Gallery uploads publish immediately. Check http://127.0.0.1:3320/r/citrus and /r/citrus/menu, /r/citrus/gallery, /r/citrus/order and /r/citrus/reservations. Switch language and verify the translated description. Domain proof uses automated synthetic host tests only.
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
