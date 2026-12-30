# Restaurant operations

Open Service in an active restaurant account. The page and GET/POST /api/restaurant-admin/service share the staff session, MFA and module graph. A section is visible only with an effective grant, its dependencies and the corresponding staff permission. The write path locks the active restaurant, account and profile and rechecks the current version and module graph. The service read path repeats that check. Tokens carry no permission list. Changes to role, permissions or active state revoke existing sessions.

## Compatibility and least privilege

| Account or permission | Scope |
| --- | --- |
| OWNER | Purchased operations, operational policy, overrides, protected staff management and owner domains |
| MANAGER | Purchased operations, policy, overrides, branding and reports. Cannot manage accounts or domains |
| SUPPORT | Existing read-only areas with existing audit and provider restrictions. No Service access |
| OPERATOR | Account shell plus only the assigned permissions below and their operational summaries. No staff, settings, invoice, audit, commercial or combined report access |
| WAITER | WAITER_ASSISTED_ORDERING requires TABLE_QR_ORDERING and its ancestors. Enter tickets, read current table tickets, request changes or cancel own NEW or ACCEPTED tickets, close assigned sessions |
| KITCHEN | KITCHEN_QUEUE. Active ticket details, notes, timing and transitions. No contact, price, account, credential or payment fields |
| CASHIER | ONLINE_ORDERING for completed exact tickets, manual collections, correction and void requests. Counter entry also requires WAITER_ASSISTED_ORDERING |
| INVENTORY | INVENTORY for items, movements and low stock. Recipe settings and compensation stay with managers and owners |
| PROCUREMENT | SUPPLIER_REQUESTS for suppliers, purchase requests and receiving. No invoice payment permission |
| RESERVATIONS | RESERVATIONS for booking contact and status management. Policy changes require a manager or owner |

Only an OWNER can assign OPERATOR permissions. The owner guard preserves at least one active owner. A paused tenant has no operational service. The existing demo administrator login and staff cookie remain separate. Assisted entry became AVAILABLE after the disposable scenario passed. The migration issues no customer grant. INSIGHTS retains all its contributing prerequisites. Drawer, Communications, Publishing, Stock control and Purchasing check grants again for each request.

## Order lifecycle

Public pickup, delivery and QR, demo-assisted, waiter and counter submissions call the same transaction. The submission UUID is unique per tenant. Repeated requests serialize and return the same ticket only for the same actor, source, table and validated payload. Clients must reuse the UUID across network retries. Legacy callers omitting it receive a fresh key per submission. Client totals and paid flags have no authority. Discounts and adjustments are unsupported. Customer tracking and cancellation require the customer source, phone and reference. QR identifies the table only.

The service reads current menu rows with share locks. Menu writes save integer priceMinor and currency. Orders and lines save totalMinor and unitMinor as NUMERIC(15,0), calculated with integer arithmetic using the supported zero, two or three currency digits. The maximum is 999999999999999 minor units. Float compatibility fields round-trip before acceptance. Unsupported, mismatched or over-precise prices fail closed. For a nonempty menu change currency in Settings, select Load prices, enter every new amount and save the profile. The server checks menu entitlement, source currency, all item IDs, modification times and target precision under lock. The entire menu and profile change atomically. A stale or incomplete list fails without partial repricing. Existing rows retain their original values. The Service report counts unsnapshotted orders and menu items across history. For reconciliation, compare these tenant-scoped groups to original receipts and approved price lists before any separately reviewed correction.

```sql
SELECT currency,count(*) FROM "Order" WHERE "restaurantId"=$1 AND "totalMinor" IS NULL GROUP BY currency;
SELECT count(*) FROM "OrderItem" WHERE "restaurantId"=$1 AND "unitMinor" IS NULL;
SELECT count(*) FROM "MenuItem" WHERE "restaurantId"=$1 AND "priceMinor" IS NULL;
```

New tickets move NEW to ACCEPTED to IN_PROGRESS to READY to COMPLETED. Staff can cancel any active ticket with the appropriate access. Customer cancellation remains time and policy limited and closes before READY. Each move locks the ticket and compares its version. Older tickets retain the old transition rules and manual stock path. The kitchen refreshes while visible every 20 seconds and on return to the tab. The service shows 80 tickets per query with exact reference lookup. The current board is intended for restaurants with up to 300 dishes and 500 tables. Validate larger catalogs before launch.

Table creation and closure lock the same restaurant table. A partial unique index allows one open session per table. QR can open an unassigned session. The first waiter adds their assignment. Other authorized staff can append tickets without changing it. The assigned waiter or management closes a specific session only after completion and settlement or cancellation of every ticket. Inactivation preserves history. Rotating a link invalidates old tokens at checkout. Reprint using the current absolute tenant table URL in the trusted local QR tool and scan the resulting code before distribution. Never upload tokenized links to public QR services.

## Stock, settlement and reporting

Automation defaults off. The ticket freezes the effective policy and mapped ingredients at submission. Requirements aggregate in millionths per inventory item with matching units only. Unmapped dishes have no inferred availability or consumption. At IN_PROGRESS the service checks current recipe entitlement and locks stock in stable order. A manual application and the automatic path share a ticket lock and the unique APPLIED record. A shortage leaves the ticket accepted with no deduction and records SHORTAGE. Replenish and retry, or supply a manager reason to bypass the entire deduction. A bypass also records APPLIED to prevent later deduction. Cancellation never restores prepared food. For a cancelled, actually consumed ticket a manager can document a single full return of usable stock. Partial returns reduce the available remainder. Record losses separately in Stock control.

Low-stock and recipe warnings are advisory. Management sets sold out, a one-hour pause or an explicit available override with a reason. Public menus avoid ingredient joins. Every submission rechecks availability. A stock warning never silently sells out a dish.

A cashier records cash or an external-terminal observation against a completed exact order. Collections serialize on the ticket and cannot exceed the remaining balance. Correction and void requests leave the original immutable evidence and balance intact pending review. The provider-verified flag remains false. No diner funds flow into subscription billing. The 30-day report groups orders by source, status and currency, shows completed gross ticket value in minor units, preparation seconds, inventory and shortage activity, and booking guests and seat-minutes. Gross ticket value differs from cash received. Legacy sales require separate review.

## Reservations and synthetic notices

The booking transaction locks RestaurantSettings, reloads the daily hours, applies the configured IANA zone, blocked intervals and elapsed lead time, then calculates peak concurrent seats across half-open intervals. Pending and confirmed reservations both count. No overbooking is allowed. Closed reservations cannot be reopened. New bookings must fit one operating day and avoid ambiguous or nonexistent times and clock changes. Defaults preserve Asia/Dubai with a proposed 60-minute duration, 60 seats and zero lead time. Existing references and instants remain unchanged. Review these defaults and historical bookings before rollout.

Only opted-in customer orders and bookings enqueue synthetic events. OperationalNotice links to one tenant resource, records a keyed recipient digest and uses a unique event and version. Simulate notices checks the current module, consent, recipient and cancellation state, selects English or Arabic copy, and processes up to 25 locked records without sending. A leased worker handles dispatch outside the source transaction. Missing keys or templates require review. The process action returns aggregate states. Management history excludes destinations. Commercial invitation workers and delivery credentials are separate. No external channel is enabled.

## Migration and recovery

Apply 20261224000000_operational_automation only to an authorized isolated target after a restorable backup, catalog review, lock budget and rehearsal. Reapply scripts/roles.sql after migrations. The SQL includes composite tenant references, partial indexes and evidence triggers beyond the Prisma model. Inspect generated diffs to preserve them. Avoid schema push. To contain a fault, disable affected grants or stop writes, preserve evidence, reconcile open sessions and stock, and roll forward. An old application cannot safely process new ticket states. Rehearse restoration before any production decision. See [owner acceptance](LOCAL_ACCEPTANCE.md).

## Batch 85 controls

Use [cashier reconciliation](CASHIER_RECONCILIATION.md), [procurement automation](PROCUREMENT_AUTOMATION.md) and [restaurant communications](RESTAURANT_COMMUNICATIONS.md) alongside the service console.

Public and QR orders, demo-assisted orders, waiter and counter orders retain the same UUID in session storage for an uncertain submission with the same payload, route and tab. Only a digest and random UUID persist. Retry in the same tab with unchanged details. On success the key is retired and a new identical order gets a new UUID. Inspect order history before changing the payload or switching tabs. Clients without submission keys have no retry guarantee. Prefer an explicit UUID for every intent. Storage failures stop submission.

Service queries return pages of 40 tickets, dishes or tables, 20 inventory items, 10 purchase requests, 15 shifts or 25 notifications. More indicates additional results. Search by ticket reference, table label, item or dish. Waiter selection filters tickets before pagination. Kitchen lists oldest active tickets first with a stable ID tie breaker. Ticket views poll at 20-second intervals while visible. Waiters also refresh the visible table page, including open sessions and assignments. Use Refresh for catalog changes. Concurrent changes can move records between pages. Refresh page one regularly.

Review 20261225000000_restaurant_automation with the previous migration. Rehearse backup, UTC sessions, role bootstrap and grants. Review the NetCollection view, immutable receipt and shift triggers, partial open-register indexes and definer cleanup routine. Suspend writes and preserve the ledger for recovery. Avoid rolling back to a binary that ignores compensations or accepts unapproved receipts.

## Guests and revenue

Use the [Guest desk](GUEST_AGENTS.md) under Service for internal waitlist, escalation, assignment, feedback and event intake. Monitor escalations directly. No emergency response service is provided. Check capacity afresh when booking. Confirm availability, pricing and staff independently before offering an event. Use Revenue reviews for authorized internal drafts. Manual operations remain available during agent pauses.

## Management and service knowledge

Owners use Digital Workforce → General Manager for [internal plans and guidance](MANAGEMENT.md). Managers with service access can search eligible internal guidance and submit drafts from the service desk. Neither a contribution nor a plan decision performs a departmental action. Open the underlying workflow and verify current source records, consent and independent approvals before proceeding.
