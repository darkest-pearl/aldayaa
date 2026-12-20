# Restaurant onboarding and recovery

Use the [quotation console](../src/app/platform-admin/(protected)/quotations/Console.jsx) through Platform Admin. This runbook describes the development implementation. Only synthetic contacts and disposable PostgreSQL have been tested. Keep real delivery and activation disabled.

## Before preparing a restaurant

1. Review the application, matching email or phone candidates, existing verified contact and any registry entries. Resolve suspected duplicates manually. An existing tenant or a slug match supplies no authority to attach the applicant. Do not reuse an unknown tenant.
2. Confirm requirements. Choose the published package starting point or custom scope. Review included and optional services, exact charges, discounts, billing period, tax treatment, expiry and supplied terms. Preview totals, save a revision, approve and issue. A new draft immediately supersedes the earlier offer. Do not revise an accepted agreement.
3. Verify the exact accepted revision, accepting contact and timestamp in the console. Confirm the intended restaurant name, slug and brand color with the owner. Record any unresolved questions in internal lead notes. Use only the verified agreement recipient for the new owner invitation.

## Checklist and expected state

| State | Operator action and invariant |
| --- | --- |
| No onboarding | Explicit acceptance creates an Agreement only. No restaurant, owner, payment, subscription or grant is created |
| PENDING | Approve identity. One onboarding row per agreement holds the name, unique slug candidate and primary color. Approval reserves no slug |
| RETRY | The unique slug was already taken. No existing restaurant is changed. Reconfirm a different slug. Repeated approval preserves previous attempt counts |
| PREPARED | Prepare the approved site. In one transaction create a PAUSED client restaurant, profile with empty preferences, settings and the agreement link. Verify the registry and review the outstanding content and branding work |
| INVITED | Issue a short-lived owner invitation to the verified channel. Reissue replaces the old code. Explicit revocation cancels access and returns outstanding owner setup to PREPARED |
| OWNER_READY | One atomic redemption creates an inactive OWNER with a recipient-chosen password. A separate owner decision is required to activate |

## Failure handling

- Reopen the current application after any timeout. The lead lock, unique agreement mapping, expected identity timestamp, unique slug and conditional transitions protect against concurrent conversion. Retrying completed preparation returns the same state. Duplicate redemptions fail.
- A database error during preparation rolls back the entire attempt. Reload the last committed checkpoint before retrying. A committed conflict increments attempts and appends SLUG_CONFLICT. Rolled-back attempts leave no partial data or committed event. Monitor operational failures separately with redacted telemetry. Never delete another tenant to clear a collision.
- If a code is lost, expired, revoked or misdirected, stop onboarding, revoke access, confirm the intended channel and reissue under the [identity procedure](CUSTOMER_IDENTITY.md). Investigate any existing owner or matching account before trying again. Never link existing staff across restaurants automatically.
- The legacy registry can invite a first owner for an initialized, active, non-demo restaurant outside this onboarding flow. It does not collect a password. The active restaurant path creates an active first owner on successful verification. A paused onboarding restaurant cannot use that path.
- Before activation, obtain separate owner approval for service, contact information, hours, branding, financial evidence and access scope. Use the [audited grant service](COMMERCIAL_ACCESS.md) for authorized manual or trial entitlements. No onboarding action activates a subscription.
- Rehearse rollback on an isolated restore. Keep all traffic closed if a previous build lacks these controls. Preserve accepted versions, immutable audit events and ownership links. Prefer a reviewed forward repair over deleting evidence.

## Activation state-transition matrix

| Starting state | Authority and checks | Committed result |
| --- | --- | --- |
| ACCEPTED through INVITED | Onboarding operator or owner follows the checklist | Never confers access |
| OWNER_READY, PAUSED, no activation | Platform OWNER selects Customers, verifies recipient, exact agreement, restaurant, settings and branding, checks authorized modules and records approval reference and reason | MANUAL creates non-expiring grants, or TRIAL calculates expiry from the published days. Both activate the tenant and first owner and configure only the approved dependency-complete set |
| Same completed request | Same actor, source, reason, scope and ordered modules | Return prior activation ID. No new grants, extensions or reactivation |
| Mismatch, unavailable dependency, maintenance, disabled trial, wrong provenance or partial failure | Deny or roll back | No partial access |
| Activated with suspended, expired or revoked grants | Apply [lifecycle rules](COMMERCIAL_ACCESS.md) | Keep activation evidence and historical records. No automatic renewal |

The onboarding checkpoint remains OWNER_READY. Activation is a distinct immutable row tied to that onboarding and restaurant. Inspect it together with live restaurant status and current grants. Check the inactive first owner, matching mailbox, customer verification, primary color, name, slug, currency, settings hours and empty preferences before approving. Lock order is operator, lead, configuration, restaurant and owner. Verify activation and grant audit events after completion. Neither manual nor trial access is payment evidence. There is no browser operation for paid activation.

## Batch 81 payment path

After approved issue, acceptance, paused provisioning and first-owner redemption, verify OWNER_READY. The verified recipient can start or resume checkout at `/customer`. Do not start a competing manual activation while collection is pending. Zero-cost offers and unsupported currencies do not create payment evidence. For trial conversion inspect the matched trial grants and the [conversion rules](PAYMENT_INTEGRATION_81.md#fulfillment-and-concurrency). After capture check PaidActivation, dates, owner login and exact modules. If service is pending, ask finance to inspect the exception and queue verification. Never request another payment for that capture.
