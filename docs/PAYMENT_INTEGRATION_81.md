# Platform sandbox payments

Batch 81 collects the setup charge and one monthly or annual period of an accepted quotation. Every path defaults to disabled. Verification uses the official Stripe Node SDK with synthetic signed snapshots and a loopback contract server. No credentialed Stripe sandbox checkout, bank settlement or live operation is certified.

## Architecture and provider review

Stripe lists the [United Arab Emirates](https://stripe.com/global) as supported. An individual merchant still needs approval. The adapter in `src/lib/payment-adapter.js` pins `stripe@23.4.0` and API `2026-12-16.endive`. Pin the snapshot webhook destination to the same [API version](https://docs.stripe.com/api/versioning) and repeat contract and [sandbox tests](https://docs.stripe.com/testing-use-cases) before either upgrade.

* `provider` verifies the [account](https://docs.stripe.com/api/accounts/retrieve). `checkout` creates or retrieves a [hosted Checkout Session](https://docs.stripe.com/api/checkout/sessions/create), checks metadata and returns a normalized observation. `locate` maps a verified event object to a local attempt or request. `refund` issues and independently retrieves an approved refund. `signedEvent` accepts the unmodified bytes. Only this module talks to Stripe. No payment fields, saved instruments or session URLs enter the database.
* The commercial key is PLATFORM / stripe / TEST / merchant. The existing event table backfills historical rows as RESTAURANT / legacy and deduplicates within each domain, provider, mode and account. Diner checkout, QR collections, deposits and restaurant refunds need independent merchant onboarding, settlement and dispute design. Procurement payments remain tenant records. No shared balance, merchant or reporting rollup.
* `CheckoutIntent` binds one initial purchase to Agreement, customer, revision and onboarding restaurant. Recompute the accepted setup, recurring, two fixed discounts and rounded tax from the historical lines in integer units. Match terms, tax, interval, dependencies and exact modules. A changed catalog cannot reprice the agreement. Zero total stays outside the payment ledger. Free access still requires separate approval.
* The adapter permits AED and USD with two decimals and an eight-digit minor-unit cap. The direct-settlement floors are AED 2.00 and USD 0.50. Confirm the actual account settlement currency, conversion and payment method limits against [currency rules](https://docs.stripe.com/currencies) before enabling either. No FX assumptions or automatic fallback currency.
* The verified customer sends only `action=checkout` and `agreementId` to `POST /api/customer`. A short transaction reserves an attempt before any network request. Approved return and cancel origins come from APP_ORIGIN. Only HTTPS checkout.stripe.com URLs pass. Returning to `/customer` reads verified history. A stale session needs fresh verification. The worker alone issues service.

## State transitions

| Evidence | Transition | Recovery or gate |
| --- | --- | --- |
| CheckoutIntent | Created once after OWNER_READY on an inactive prepared site or eligible trial | No repricing or replacement of an initial purchase |
| PaymentAttempt | CREATING to OPEN, PENDING or FAILED. EXPIRED only after canonical unpaid expiry with absent or canceled intent | Reuse the session and `checkout:<attempt>`. Only an expired attempt frees the unique slot. At most ten attempts per purchase |
| PaymentProviderEvent | QUEUED to PROCESSED, RETRY or REVIEW | Signed receipt triggers a canonical read. Delivery order carries no precedence |
| VerifiedPayment | A matched attempt becomes CAPTURED after the completed paid session and successful [PaymentIntent](https://docs.stripe.com/payments/paymentintents/lifecycle) plus its fully captured charge agree | One immutable capture per checkout, intent, charge and attempt. The event link can be absent for polling. Capture says nothing about payouts |
| ServicePeriod and PaidActivation | CAPTURED to FULFILLED in one separate commit with dated grants, profile, owner, restaurant and audit | A rollback leaves CAPTURED. Inspect FULFILLMENT_PENDING and queue verification after repairing prerequisites |
| RefundRequest | REQUESTED to REJECTED or APPROVED by a separate OWNER. Approved work can become PENDING, REVIEW, FAILED or SUCCEEDED | Keep uncertain work reserved. Reuse `refund:<request>`. Never substitute a new key after an ambiguous response |
| RefundRecord | Created once on a canonical [successful refund](https://docs.stripe.com/api/refunds/object) matching amount, currency, request, intent and charge | Sum immutable refunds per payment. Review service separately |
| BillingException | Open, reviewed, reopened on repeat observation | Review records an actor and time. Verification can be queued again. No manual collection or ledger adjustment path |

## Fulfillment and concurrency

Acquire only necessary locks in order. Operator reauthorization precedes lead, shared settings advisory lock, restaurant, owner and verified payment. Tenant lifecycle and grant changes serialize on the restaurant. Capture takes just the attempt lock and commits before fulfillment. Refund reservations and finalization serialize on the verified payment. Never wait for a network response in these transactions.

For initial service require a PAUSED client, one inactive matching owner, correct profile and hours. For trial conversion require the original ACTIVE tenant and owner, intact matching trial grants, actor and expiry. Active overlapping trial grants are revoked with their IDs audited. Expired trials remain history. Leave independent unrelated grants alone. Suspended, revoked, overlapping manual or inconsistent grants require review. The original Activation remains immutable. A checkout reservation blocks a competing initial manual or trial decision.

Proposed sandbox rule starts service at successful activation on the database UTC clock. End is exclusive, one calendar month or year later at the same UTC time, clamped to the target month's last day. January 31 can become February 28 or 29. Immediate conversion forfeits unused trial time. Owners must decide carryover, access during pending fulfillment, time zones, refund effects and grace before release. Sandbox grants require a matching environment and database marker on every effective access check.

## Financial permissions

| Principal | Scope |
| --- | --- |
| Verified commercial customer | Current revision checkout and acknowledgement only |
| FINANCE or OWNER with MFA | `/platform-admin/billing` and `GET /api/platform/billing` for attempts, captured totals and refunds per currency, provider references, events, exceptions and restricted audit |
| FINANCE or OWNER signed in with MFA within five minutes | Request a refund, acknowledge an exception or queue canonical verification through origin-protected POST |
| Different OWNER within five minutes of MFA | Approve or reject a request. No self-approval |
| Worker in approved isolation | Execute approved refunds, reconcile and commit verified capture and service |
| Other groups, demo and staff | No billing access |

Require two people at every nonzero amount in the sandbox. Proposed live review adds a second independent owner above AED 5,000 or USD 1,000, including split requests in aggregate. These thresholds and all refund eligibility rules need owner approval. No live policy is implemented.

## Intake and operations

1. Send [snapshot webhooks](https://docs.stripe.com/webhooks) to `POST /api/commercial/webhook`. Use a dedicated endpoint secret for this direct account. Connect and organization routing are outside scope. Direct events may omit account. Require a matching explicit account when supplied and verify the account via the API before any financial processing. Enforce raw body, 64 KiB, official signature and five-minute skew in both directions. Restrict ingress volume at the trusted edge.
2. Expect 204 after durable deduplication, or for ignored signed types. Return 400 for invalid signatures or envelope, 413 for size and 503 for disabled configuration or unavailable persistence. Alert on repeated errors. Keep credentials, signatures, URLs and raw bodies out of telemetry. Store event ID, type, referenced object ID and job state only.
3. Run `node scripts/billing.js` as a scheduled Node process on a VPS, dedicated host, local machine or a protected external scheduler for Vercel. Use the same isolated configuration and generated Prisma client. A single invocation takes up to 20 due rows per queue, leases each for 90 seconds and stops starting work after 40 seconds. Allow additional time for in-flight calls. Provider calls have a five-second timeout and no implicit SDK retries. Worker pool maximum is two per process, application maximum five per instance. Start with one worker every minute. Budget total connections and monitor queue age, provider throttling, retries and lock waits before scaling.
4. Failed jobs back off from 15 seconds to one hour. Repeated failures enter review after eight tries except captured and fulfilled monitoring. Retry a known session or refund by retrieval. Replaying a create uses the same [idempotency key](https://docs.stripe.com/api/idempotent_requests) within 23 hours. After that window stop automatic creation and have finance identify the original object in the provider sandbox. Never collect again to clear a discrepancy.
5. Check failed and open attempts, delayed event polling, unexpected merchant, object and amount mismatches, missing service, disputed captures and [refund status](https://docs.stripe.com/refunds). Search exact references, 20 results per page. Compare checkout, provider intent and charge, then review original agreement and environment. Resolve the cause, queue verification, run the worker and confirm one capture, period and grant set. Review only acknowledges the incident. Provider-wide discovery of objects with neither a local attempt nor a received event requires a separate merchant export comparison. Reconcile payouts separately.
6. Request the exact refund amount with a fixed reason and unique operation ID. Reserve pending and completed amounts under lock. A separate owner checks the original payment and cumulative exposure, approves or rejects, then the worker verifies. Maximum 100 nonfailed, nonrejected requests per payment. Neither refunds nor disputes automatically suspend existing access. Review incidents with the owner. Keep evidence and deduplication keys through the approved financial retention window. No automatic purge. Do not delete or edit history to fix a mismatch.

## Verification and release gate

Use the pinned Node version, PostgreSQL tools on PATH and Chromium. Run `npm ci`, `npx prisma validate`, `npx prisma generate`, `npm run lint`, `npm test`, `npm run build`, `node scripts/smoke-hardening.js`, `npm run routes -- --build`, `npm run test:integration` and `npm audit`. Use a disconnected build URL as in CI. Integration initializes independent databases for empty migration and Batch 75 upgrade with synthetic records, runs the app and worker, then checks dump and restore. Only the random loopback runner role and isolated IPC fixture can redirect the SDK to a local HTTP port. Tests generate no genuine payment data.

For a separately approved external test use an empty, isolated PostgreSQL database named `aldayaa_sandbox_<suffix>`. Migrations leave PaymentSandbox empty. An owner must provision its single row with the database name, expected Stripe test account and a unique random 32-character lowercase hex identifier. Set PAYMENT_SANDBOX_ID to that identifier, PAYMENT_MODE to TEST, PAYMENT_ENVIRONMENT to ISOLATED, and configure STRIPE_TEST_ACCOUNT, STRIPE_TEST_KEY, STRIPE_TEST_WEBHOOK and a trusted HTTPS APP_ORIGIN in isolated secret storage. Keep all fixture overrides absent. Deny runtime changes to the marker. Never clone sandbox records into a production environment. Keep production variables absent. Authorize and test worker privileges, ingress, mail delivery, backups and incident alerts separately.

Repeat acceptance, owner setup, hosted checkout, delayed confirmation, period and grant verification, duplicate delivery, partial and remaining refund and access review using only approved test facilities. Confirm the actual destination version, enabled methods, settlement minimums and merchant identity. Use no live credentials or real cards. Disable processing by removing sandbox configuration and stopping scheduled jobs. Retain evidence and reconcile in-flight work before re-enabling.

## Batch 82 contract

Model subscriptions as independent agreement-backed schedules. Assign a unique collection key per merchant, mode, agreement revision and service period. Fix the original billing anchor, end-of-month convention, renewal consent, tax and price revision policy before collection. Require independently verified capture for each subsequent period. Define upgrade timing, proration, retries, grace, cancellation, notices, dispute handling, manual adjustments and payout reconciliation with explicit owner approval. Keep production and diner merchants isolated.
