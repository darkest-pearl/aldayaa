# Administrator operating manual

These procedures cover the Batch 82 review build. Use synthetic operators and isolated recipients until the [release gates](RELEASE_ACCEPTANCE_CRITERIA.md) are signed off.

## Subscription operations

Finance and owners use Billing. Search by exact subscription or restaurant ID, inspect the paid boundary, next charge, current modules and changes. Compare trials, collections, refund requests, holds, events and settlement rows. Check Customers for onboarding and paid-through status. Reauthenticate with MFA within five minutes before financial actions.

Propose tailored module prices for an available package or custom selection. Select effective terms, tax and interval. Customers see the proposal in their verified portal and must accept the full revision. Inspect the next invoice and grant dates after renewal. Changes never rewrite prior documents. For failed renewals direct the customer to the verified portal and hosted method replacement. Never request payment details or access codes.

Owners may approve conversion of a reviewed altered trial only after checking the original capture, tenant and every affected grant. Approval binds the exact grant snapshot. Manual conflicts require separate remediation. An owner may immediately stop paid modules with a reason. Review outstanding work and any in-flight collection first. Customer cancellation normally ends at the paid boundary and can be reversed before expiry.

Do not pause a restaurant on a collection failure. Honor existing orders and reservations. Use the scoped owner archive to read prior records, contact guests through approved channels and arrange fulfillment or a documented handoff. Stop accepting new work on expired modules. Keep any remaining authorized access intact. Do not use a commercial login for tenant operations. Follow the [financial runbook](PAYMENT_INTEGRATION_81.md#batch-82-contract) for discrepancies.

## Permissions matrix

Each person has one dedicated AdminUser. Assign only the necessary combination. Every nonempty group set requires an active ADMIN, a confirmed authenticator and a session with a successful second factor. Group membership comes from the database on every decision. The API checks again after taking the actor lock for writes.

| Group | Allowed work | Limits |
| --- | --- | --- |
| OWNER | Commercial dashboard, full customer review, quotes, invitations and revocation, setup, registry, catalog, grants, activation, all publications, operator access, job retry, billing and second-person refund approval | Cannot alter own access or remove the last active owner. Demo changes need DEMO |
| SALES | Leads, requirements, customer and quote review, preview and draft | Cannot supersede a reviewed or issued offer, issue, approve, invite, activate or grant |
| ONBOARDING | Customer and quotation review, prepare identity, provision paused restaurant, invite or reinvite first owner | Cannot link an existing restaurant, issue quotes or activate |
| FINANCE | Customer and quotation review, package publication and archival, terms and tax drafts, billing review, retry and refund requests | Cannot approve refunds, publish policies, manage grants or activate |
| SUPPORT | Customers list with business name, stage, setup, status, tasks and delivery progress | No contact, notes, amounts, terms, grants, delivery contents or operational records |
| DEMO | Demo administration using the legacy ADMIN operational scope | No platform rights from DEMO, no legacy account management. Use /admin/dashboard |

The commercial groups have no tenant staff authority. RestaurantUser roles apply only to the restaurant in the separate staff session. The commercial customer cookie never authorizes either administrative surface. See [permission definitions](../src/lib/permissions.js).

## Cutover and operator changes

1. The migration assigns empty groups to every existing administrator. Existing ADMIN, MANAGER and SUPPORT keep their previous demo role only. Legacy account endpoints cannot assign groups or edit grouped or enrolled identities. Existing ungrouped accounts can enroll voluntarily. No production mapping was applied.
2. Before cutover, inventory people by stable ID, verify mailbox custody and employment independently, record owner approval and eliminate shared accounts. Provide a dedicated strong-password ADMIN through the controlled account process. Enroll via /recovery and verify a fresh TOTP sign-in. With a second reviewer, a restricted database operator must check identity, role, enrollment and active state under lock, assign only OWNER to the approved ID and append a CommercialAudit event in the same transaction. Retain the approval ticket. Never bootstrap from the first login, matching domain or seed. Verify old sessions fail. Invite a second trained owner for continuity.
3. From /platform-admin/operations choose Operator access. Invite a new address with the minimum groups. A repeated invitation supersedes the prior ticket. Check pending invitations and cancel stale ones. The recipient chooses **Accept an operator invitation** at /recovery, enters the emailed code, sets up the authenticator, confirms its current code, chooses their own password and stores recovery codes privately. Sign in at /admin/login using a fresh code.
4. To transfer duties, verify the replacement first. Change groups or clear Active and apply. Writes serialize, reject stale account versions and self edits, check for another active enrolled owner, revoke sessions and outstanding sponsored invitations, and record the actor and group change. To re-enable, review the mailbox and authenticator first. Lost factors follow the [recovery procedure](INVITATION_RECOVERY.md).
5. Review audit evidence using restricted read access to CommercialAudit. Correlate the subject ID with an application, account, version or job. Preserve history, including an invitation's sponsor and final redemption event. No operator needs a password, token or authenticator seed from a recipient.

## Policy approval and configuration

- Finance prepares a new Agreement template and Tax treatment for each supported currency under Administration. Supply the actual approved wording, version title, treatment label, integer basis points and effective dates. Dates use UTC with an inclusive start and exclusive end. Zero is an explicit treatment. The synthetic test fixtures are development examples only.
- Owner verifies the legal and tax approvals outside the product, reads the saved revision and approves it. Retain the approval documents and reconcile the immutable audit ID. This implementation permits an owner to author and approve. Require separate human review before production authorization. Retire obsolete versions and publish replacement settings. A retired reference stops new drafting, approval and issue. Prior issued and accepted snapshots remain readable.
- In Platform settings select each permitted version, including both kinds for the default currency. Set brand, business and support email, billing intervals, quotation validity default and trial length. Zero disables trials. Notifications highlight failures in the delivery console. Maintenance pauses new drafting, issue and activation while preserving recovery and access to history. Review the saved revision and publish. Only brand and contact information are intended for public display.
- Leave `COMMERCIAL_ISSUANCE_APPROVED` disabled until the owner has approved the actual agreements, tax rules, authority, rounding and launch controls. This is a separate environment gate. The local fixture enables it only with synthetic policies. There is no environment editor.
- Gateway website accepts plain text, a fixed application CTA destination, FAQs, public email and search metadata. Enter only authorized case studies and check publication consent per item. Review a saved draft in Preview and history, publish, then verify the gateway, mobile layout and application form. Review text manually for pricing claims. Catalog prices remain authoritative. To undo publication restore an earlier retired revision as a new draft, inspect and publish. A changed live revision requires reload.

## Customer operations

Search Customers by business, exact email or quote reference and filter by stage. Support can search only business names. The list summarizes current tasks, identity, latest grants and recent events. Open the application to inspect the full quote history, original request and agreement. Review ledger pages in Packages for all grant history. Use the [activation matrix](ONBOARDING_RUNBOOK.md) only when the selected restaurant and authority have been independently confirmed. Escalate delivery problems using job IDs. Never paste customer messages or credentials into reason fields.

Results use bounded pages of 15 for operations, 20 for quotations and registry, and 25 for packages and grant history. Search is limited to 80 characters. Customer summaries sample recent jobs and events across the page and up to 50 grants per restaurant. Check a specific application or the delivery queue before assuming no activity. Approved policy selectors show up to 100 versions. Retire unused versions before exceeding this limit.

## Sandbox billing

Use [Sandbox Billing](../src/app/platform-admin/components/Billing.jsx) for exact reference search, currency totals, refund requests, event retry and audit. Reauthenticate within five minutes before a write. A different owner approves each refund. Check [states and incident procedures](PAYMENT_INTEGRATION_81.md) before retrying. Acknowledging an exception leaves all payment facts unchanged.

## Restaurant staff MFA rollout

Use `/recovery`, choose restaurant authenticator enrollment and enter the registered email and restaurant slug. Deliver the ticket only to that account. Prove the ticket, current password and a fresh code from the new authenticator. Existing enrollment also requires the old factor or one unused recovery code. Store the eight recovery codes privately on first display. Enrollment, replacement, recovery code use and password reset revoke older sessions. Self-service resets require an existing factor when enrolled. An OWNER-assisted password change preserves the factor and replay counter. Do not remove factors for a lost-device request. Escalate loss of both recovery methods for a separately approved identity process.

Use independent STAFF_MFA_ENCRYPTION_KEY and platform MFA_ENCRYPTION_KEY values, each 32 random bytes represented by 64 lowercase hex digits. Keep the staff key in environment-specific secure storage and prove restore. Leave STAFF_MFA_REQUIRED false during opt-in. Verify mail delivery, recovery, enrolled OWNER and MANAGER coverage, support readiness and break-glass procedures for each tenant. Obtain owner approval before setting it true for those privileged roles. Turning enforcement off again keeps existing factors mandatory.
