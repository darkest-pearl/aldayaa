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
| OWNER_READY | One atomic redemption creates an inactive OWNER with a recipient-chosen password. Staff activation, publishing, grants and billing remain separate decisions |

## Failure handling

- Reopen the current application after any timeout. The lead lock, unique agreement mapping, expected identity timestamp, unique slug and conditional transitions protect against concurrent conversion. Retrying completed preparation returns the same state. Duplicate redemptions fail.
- A database error during preparation rolls back the entire attempt. Reload the last committed checkpoint before retrying. A committed conflict increments attempts and appends SLUG_CONFLICT. Rolled-back attempts leave no partial data or committed event. Monitor operational failures separately with redacted telemetry. Never delete another tenant to clear a collision.
- If a code is lost, expired, revoked or misdirected, stop onboarding, revoke access, confirm the intended channel and reissue under the [identity procedure](CUSTOMER_IDENTITY.md). Investigate any existing owner or matching account before trying again. Never link existing staff across restaurants automatically.
- The legacy registry can invite a first owner for an initialized, active, non-demo restaurant outside this onboarding flow. It does not collect a password. The active restaurant path creates an active first owner on successful verification. A paused onboarding restaurant cannot use that path.
- Before future activation, obtain separate owner approval for service, contact information, hours, branding, financial evidence and access scope. Use the [audited grant service](COMMERCIAL_ACCESS.md) for authorized manual or trial entitlements. No onboarding action activates a subscription.
- Rehearse rollback on an isolated restore. Keep all traffic closed if a previous build lacks these controls. Preserve accepted versions, immutable audit events and ownership links. Prefer a reviewed forward repair over deleting evidence.
