# Quotations, acceptance and agreements

Batch 79 starts from ec9aea0. [Migration 32](../prisma/migrations/20261217030000_commercial_quotations/migration.sql) is additive. Rehearse all 32 ordered migrations with an isolated PostgreSQL 15+ migration role. Verify existing lead statuses and null order currencies, the six selective-null relationships, diagnostic ACL, immutable triggers and restore procedure. No user or customer backfill, seed or provider integration is needed.

## Data boundaries

- GatewayLead keeps its legacy NEW, CONTACTED, QUALIFIED and ARCHIVED sales status, notes and follow-up timestamp. A separate commercialStage defaults to NEW, even for historical applications. Confirm the scope manually. An archived lead cannot advance to a new offer. Do not automatically merge duplicate candidates.
- Quotation has one unique reference and one current revision number per application. QuoteRevision is append-only, with a unique quotation and number, preceding revision, immutable applicant and service terms snapshots, itemized charges, optional exact package version, lifetime and author. The current issue time is on Quotation. The immutable ISSUED audit event retains the time per revision after replacement.
- CommercialCustomer is a verified email identity independent of AdminUser, RestaurantUser and public diners. CommercialInvite and CommercialSession store only credential digests. Composite keys bind recipient and revision, customer and recipient, and the owner invitation to the onboarding restaurant. A standalone registry invitation has a restaurant without a revision.
- Agreement is unique per revision and immutable. It pins the verified customer, instant of acceptance, terms version, exact modules and pricing. The immutable revision supplies the exact terms text. Onboarding is unique per agreement, revision and provisioned restaurant. CommercialAudit entries carry actor, action, application ID, revision or invitation ID and necessary state changes. Never place codes, passwords, customer messages or contact details in audit fields.
- Platform lists return 20 applications, history entries or revisions per page. Lead triage returns 25 and candidate matching returns up to 10. The quote editor offers the current public catalog of up to 50 packages. Review deep offsets and case-insensitive matching on staging. Indexes cover stage, contact, quote number, audit subject, token digest, customer and scoped references. Limit high-volume retention of expired credentials under an approved retention policy.

## Commercial state transitions

| Operation | Permitted input | Result and evidence |
| --- | --- | --- |
| Apply | Valid public application | NEW with an application event. Honeypot and shared budgets remain in force |
| Review | Open application without live draft, issue or acceptance | UNDER_REVIEW, REQUIREMENTS_CONFIRMED or CLOSED with internal requirements. CLOSED is terminal |
| Preview | Confirmed requirements or current QUOTED | Validate draft and return computed prices. No mutation |
| Draft or revise | Confirmed or QUOTED, supported currency and valid modules | New DRAFT and previous revision marked SUPERSEDED in history. Revoke earlier access. The replacement requires fresh review |
| Approve | Current unexpired DRAFT | REVIEWED by platform OWNER |
| Issue | Current unexpired REVIEWED | ISSUED and application QUOTED. Record issuance time. Delivery is a separate action |
| Expire | Draft, reviewed or issued at or past expiry | Access decisions enforce expiry immediately. Administrator can record EXPIRED and return to confirmed requirements |
| Withdraw | Current DRAFT, REVIEWED or ISSUED | WITHDRAWN. Revoke access and return to confirmed requirements |
| Accept | Verified recipient, exact current ISSUED revision, affirmative confirmation and unexpired database time | ACCEPTED. Create exactly one Agreement. Repeating the same decision has no side effects |
| Decline | Same identity and revision checks | DECLINED. No agreement. Reopen requirements explicitly for another offer |
| Convert | ACCEPTED only | Approve identity and create PENDING onboarding. Service remains inactive |

All sensitive mutations first lock and revalidate the administrator when relevant and lock the application before reading current terms. Customer requests derive the application from the credential and repeat validation after the lock. The root update compares expected revision and state. An acceptance that wins the lock prevents revision or withdrawal. A supersession that wins invalidates the previous session. A transaction failure rolls back the business mutation and event together.

## Pricing and legal boundaries

Choose an available package revision as a starting point or specify custom prices. Included package charges initially appear on WEBSITE. An administrator can remove or add implemented modules and change line amounts. The server validates the package, currency, dependencies, bounds and every amount again. The browser supplies no authoritative totals.

Each service has setup and recurring charges. For each of the two periods separately, sum in integer minor units, subtract a nonnegative fixed discount up to the subtotal and compute tax on the remainder. Multiply by approved policy integer basis points and divide by 10,000 with half-up rounding once per period. Store normalized decimal strings. The first period combines setup and one monthly or annual charge. Reject unsupported precision, overflow and invalid module combinations. No foreign exchange. New revisions require two approved policy IDs. The server copies the text and financial snapshot. Pre-migration references remain nullable for historical reads.

These rules are implementation choices pending owner review. Follow the [policy approval procedure](PLATFORM_OPERATIONS.md). Sales cannot replace reviewed or issued offers. The owner must separately approve real issuance. The software has no approved legal text, automated tax determination, dual approval requirement or proof of corporate signing authority. Approve these before any real issuance. See [customer identity](CUSTOMER_IDENTITY.md), [onboarding](ONBOARDING_RUNBOOK.md) and the [future payment boundary](PAYMENT_INTEGRATION_81.md).

## Concurrency review

Decisions, withdrawals, revisions, archival, access revocation and onboarding serialize on the lead. Reads take a shared lock and re-read the current revision, recipient, session and database time. A revocation that wins first prevents acceptance. A committed agreement survives later access revocation. An issued or accepted application cannot be archived. Operator invitation enables recovery on that quotation, revocation disables it and a new draft resets it. Password hashing for owner redemption runs after preliminary lookup, before the write transaction. The transaction rechecks current scope and consumes only an unexpired unused and unrevoked invite after locking. Policy approval, retirement and publication serialize against draft and issue checks.

## Additive service lines

[Batch 94](SERVICE_MARKET.md) accepts only offer IDs beside the separately priced software rows. Reconstruct the offer, package membership, dependencies, permissions, bilingual terms, exact amounts and allowances on the server. Reject repeated services, interval or currency mismatch and unsupported software coverage. Review the preview before saving. Superseded listings require new draft selection before issue or acceptance.

The optional market snapshot in pricing is part of the immutable revision and agreement. The module set comes only from software rows. Preserve accepted versions for checkout and consented renewals, including withdrawn editions. A new price never applies retrospectively. Use suspension for a safety stop. Every change proposal is a complete replacement at the next period boundary. Unselected services are absent from the new agreement. No automatic repricing, credits or purchases are enabled.

## Batch 95 integration boundary

A standalone synthetic quote may omit software only for an all-external selection verified against exact published service revisions. Ordinary and hybrid quotes retain Website and every service prerequisite. The isolated checkout binds the zero-module revision to the accepted customer agreement. No software is granted implicitly. See [operating modes](INTEGRATIONS.md).
