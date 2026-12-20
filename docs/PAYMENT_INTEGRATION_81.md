# Batch 81 payment integration contract

This document specifies a future boundary. Batch 79 has no checkout, payment webhook, payment simulator, recurring collection, settlement or subscription activation. Supplier invoice payments remain separate.

## Authoritative checkout input

Resolve the authenticated commercial customer and exact Agreement ID server-side. Load its immutable QuoteRevision and verify matching customer, recipient, currency, interval, terms version, service keys and prices. Resolve the intended restaurant only through the agreement's onboarding record. Never accept a browser price, tenant ID, success flag or mutable catalog total as authority.

| Input | Source |
| --- | --- |
| Customer and offer | Agreement.customerId, Agreement.id, revisionId, Quotation.reference, QuoteRevision.number |
| Evidence | Agreement.acceptedAt, QuoteRevision.termsVersion and termsText, Agreement.modules |
| Charges | Agreement.pricing.items and setup and recurring breakdowns including discount and tax |
| First collection | pricing.firstPeriod in pricing.currency, converted to integer minor units with the shared money service |
| Subsequent collection | pricing.recurring.total and the exact monthly or annual billing interval |

## Future processing order

1. Require an approved, billable agreement and a valid current onboarding mapping. Create a durable checkout intent with a unique idempotency key for agreement, revision, charge type and billing period. Freeze expected amount, currency and merchant environment. Reuse the intent on retry.
2. Create checkout server-side with a sandbox provider first. Browser redirects only display the pending state. Accept confirmation through a verified server channel with signature and freshness checks. Deduplicate provider account and event ID. Confirm settlement status, environment, reference, currency, amount and ownership independently.
3. Lock the agreement and restaurant in a documented common order. Persist a unique settlement record and subscription period, then issue the exact paid modules through an extended grant service with verified evidence, version and audit references. The current API cannot issue paid grants. Use a transactional outbox for external effects and a retry ledger for partial delivery.
4. Reject mismatches and reconcile ambiguous events before granting service. Exercise replay, out-of-order callbacks, duplicate checkout, expiry, failed payments, chargebacks, refunds, cancellation, renewal and grace policy in isolation. Require owner approval for provider, tax, legal terms, refund policy and activation gates before any live use.

## Handoff from Batch 80

Build an internal-only settlement consumer with no browser route to grant access. Verify provider signatures over original bytes, timestamp, event uniqueness and canonical payment state before resolving an exact agreement, recipient, policy IDs, currency, integer total and restaurant. Save durable idempotency and reconciliation evidence. Isolate sandbox and live identities. The current Activation record is one initial MANUAL or TRIAL decision. Design a separate verified-payment ledger and transition that can convert an existing trial without overwriting history or overlapping grants. Reject unexpected or contradictory events into reconciliation. Exercise retries, out-of-order reports, partial capture, refund and rollback before any live processing. Keep automated suspension off until the customer-service policy is approved.
