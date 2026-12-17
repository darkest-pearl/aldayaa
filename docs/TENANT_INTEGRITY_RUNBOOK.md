# Batch 77 tenant integrity and migration runbook

This branch starts at Batch 76 revision `b5a5f0b41019d126ed08ada2cd95c081c6374a5f`. Release Batch 76 separately from its exact reviewed tree with 26 migrations. Batch 77 adds migrations 27 through 29. No live row counts, commercial access decisions or production authorization are implied by the local tests.

## Ownership audit

Of 28 models, four are platform records or roots and 24 reference Restaurant. Eight owner fields were required. Of 16 nullable fields, 15 become required after reconciliation. PaymentProviderEvent retains optional attribution. All 24 owner references restrict deletion of a referenced restaurant. Archive instead of deleting. An empty root has no dependent-row restriction.

Each row below lists its outgoing links in addition to the owner. All 17 non-root foreign keys include restaurantId on both sides and restrict changes to referenced keys. A required link restricts deletion unless a cascade is explicitly listed. An optional link clears only its named foreign ID on parent deletion. Incoming collections are the inverse of these links.

| Model | Owner before and after | Link, key or preservation rule |
| --- | --- | --- |
| Restaurant | Platform root | Global slug routes tenants. Only the reserved demo ID and slug may identify DEMO. |
| AdminUser | Platform | Global email and administrator session version. |
| GatewayLead | Platform | Prospect before provisioning. No inferred restaurant. |
| RequestLimit | Platform | Shared hashed rate counters, no business owner. |
| RestaurantUser | Required | Email unique within owner. Role, status and session version are live checks. |
| RestaurantAuditLog | Required | Actor ID, email, role and target metadata are historical evidence. Staff deletion must preserve history. |
| RestaurantProfile | Nullable to required | At most one per restaurant. Missing profiles remain a provisioning issue. |
| RestaurantSettings | Nullable to required | At most one per restaurant. No implicit copy from demo. |
| Announcement | Nullable to required | Owned content. Active state is independent of lifecycle. |
| MenuCategory | Nullable to required | Items restrict deletion. |
| MenuItem | Nullable to required | Required categoryId to MenuCategory. Keep order history when removing a dish. |
| GalleryCategory | Nullable to required | Photos restrict deletion. |
| Photo | Nullable to required | Required categoryId to GalleryCategory. |
| Reservation | Nullable to required | Global customer reference. Preserve historical reservation data. |
| RestaurantTable | Nullable to required | Local slug, globally unique QR token. |
| Order | Nullable to required | Global reference. Optional tableId to RestaurantTable. Retain table label, slug, prices and creator details. |
| OrderItem | Nullable to required | Required orderId to Order. Optional menuItemId to MenuItem. Preserve item name, quantity, price and legacy itemId. |
| OrderRecipeConsumption | Nullable to required | Required orderId to Order. Unique order and status guard repeat application. Preserve actor and consumption history. |
| InventoryItem | Nullable to required | Local optional SKU. Multiple missing SKUs allowed. |
| InventoryMovement | Nullable to required | Required itemId to InventoryItem. Retain movement and creator evidence. |
| MenuItemIngredient | Nullable to required | Required menuItemId to MenuItem cascades for current recipe configuration. Required inventoryItemId to InventoryItem restricts. Unique pair of globally identified parents. |
| Supplier | Required | Optional references from purchasing may detach. Preserve documents. |
| PurchaseRequest | Required | Local reference. Optional supplierId to Supplier. |
| PurchaseRequestLine | Required | Required purchaseRequestId to PurchaseRequest cascades with document. Required inventoryItemId to InventoryItem restricts. |
| PurchaseInvoice | Required | Local invoiceNumber. Optional supplierId to Supplier and purchaseRequestId to PurchaseRequest. Retain document data and balances. |
| PurchaseInvoiceLine | Required | Required purchaseInvoiceId to PurchaseInvoice cascades with document. Optional inventoryItemId to InventoryItem. Keep line description, unit, quantity and cost. |
| PurchaseInvoicePayment | Required | Required purchaseInvoiceId to PurchaseInvoice restricts. Preserve payment and void history. |
| PaymentProviderEvent | Intentionally nullable | Global provider, mode and event ID prevent replay. Unmatched events stay outside tenant views. Mapped events prevent restaurant deletion. |

IDs remain global primary keys. Historical actor strings and legacy itemId are snapshots, never authority for an ownership change. Any recipe fallback from itemId must resolve within the authenticated restaurant. Explicit application deletion of an order and its lines is a separate operation from table or dish removal. Review retention rules before granting destructive access. Restrict direct database writes, including updates that could transfer a standalone record between valid owners. Composite keys enforce consistency of links, not actor permissions.

## Read-only preflight

Use an isolated PostgreSQL 15+ database at the 26-migration baseline or later. Run `npm run tenant:audit` with a read-only test role and a process-scoped `TENANT_AUDIT_DATABASE_URL` supplied through a local secret store. The CLI ignores DATABASE_URL. It accepts only the postgresql scheme, explicit username, 127.0.0.1, explicit port and a lower-case database name ending in _test. The harness also accepts its random runner account on postgres. No query options, tunnels, forwarding or remote connections. Confirm the server is disposable before use. Invalid configuration or an unavailable query exits 1. Blocking findings exit 2. Clean or only unmatched provider events exits 0.

The CLI executes the same aggregate SELECT as [migration 27](../prisma/migrations/20261216010000_tenant_integrity_report/migration.sql) in a read-only repeatable-read transaction with a 60 second statement limit. It reports check names and counts only. Counts overlap. Duplicate checks count groups. The full scan can be expensive. Use a maintenance window for any separately authorized equivalent check on real data.

- Check all owner fields, dangling restaurant IDs, invalid lifecycle and demo associations, orphaned related IDs, mixed owners and duplicate local keys. Unattributed events are informational. A non-null missing event owner blocks enforcement.
- A historical owner cleared by an old SET NULL action looks like an unassigned row. Use earlier backups, audit trails and provisioning records to distinguish deletion. A missing owner, matching label, lone remaining tenant or lack of alternatives supplies no proof.
- Two agreeing, independently verified parents can establish a candidate for OrderItem (order and menu item) or MenuItemIngredient (menu and inventory item). Both candidate counts still block. Check ownership at the time of the event, including later transfers or imports. A snapshot alone cannot establish a live relationship.

## Reconcile and enforce

1. Obtain separate authorization for any live inspection, repair and release. Check version, schema, migration checksums, backups and a timed restore. Freeze imports, background writes and traffic before repair. Deny access to ambiguous records. If visibility cannot be excluded on older code, hold the affected service offline. Never route null owners to demo.
2. Run the preflight on an isolated sanitized copy. Review per-model counts. Migration 27 only creates the aggregate view. If it needs its own rollout, use a reviewed migration artifact ending at 27. The full branch's `prisma migrate deploy` applies all pending files and will immediately attempt enforcement.
3. Keep an access-controlled reconciliation ledger separate from diagnostic output. For each approved change record the exact row, original owner, version or before-image, intended owner, independent evidence and reviewer. Lock the child and cited parents in one transaction, recheck their owners, IDs and expected state, and update only the approved field on the exact matching row. Require exactly one affected row or roll back and investigate. Recheck the group before commit. On restart verify completed entries against the ledger. Require separate decisions on conflicting parents, duplicate business keys and lost parents. Preserve unresolved rows unchanged and stop. Neither migration backfills, moves or deletes business data.
4. Recheck counts, totals, snapshot fields and access with both tenants. After zero blockers and a fresh restore point, drain writers and schedule [migration 28](../prisma/migrations/20261216020000_enforce_tenant_integrity/migration.sql) using a dedicated migration role. It locks the root and owned tables against concurrent writes, repeats the preflight and enforces the new keys in one transaction. The five-second lock timeout limits waiting for each lock. Scans, nonconcurrent index creation, validation and stronger DDL locks can still block reads or run much longer. Measure on representative data before approval.
5. Verify the view again, all 17 validated two-column foreign keys, 23 required owners, the six selective null actions and local unique indexes. Compare row counts, balances and history. Regenerate Prisma Client, test two tenants and run the regression suite before resuming traffic. Keep the previous application away from new writes because it expects global SKU and table slug uniqueness.

PostgreSQL 15+ supports clearing only a named column in a composite foreign key. Prisma expresses SetNull on the relation and warns about the shared required column on six links. The reviewed SQL is authoritative. Never use db push, automatic schema synchronization or an unreviewed generated replacement. Inspect future diffs for loss of selective SET NULL. Exercise all optional parent deletions when upgrading PostgreSQL or Prisma.

### Recovery

A failed guard, lock or constraint rolls back the enforcement transaction. Preserve the report view. Confirm actual catalog state, migration history and data counts before retry. On a recorded failed migration, use `prisma migrate resolve --rolled-back 20261216020000_enforce_tenant_integrity` only after confirming full rollback with the release owner. Never edit completed migrations or mark failed constraints applied. Correct the cause and repeat rehearsal. After commit prefer a reviewed forward repair. Reinstating global unique keys can fail after two tenants reuse an identifier. If restoration is necessary, keep traffic held, restore the matching application and backup into an isolated target, reconcile intervening writes and verify before switching. Never deduplicate by deleting history.

## Authorization and lifecycle

| State | Public tenant pages and transactions | Staff access | Retention |
| --- | --- | --- | --- |
| ACTIVE | Allowed subject to feature, input, origin and rate checks | Active OWNER and MANAGER may write subject to narrower endpoint rules. SUPPORT reads only. Owner operations stay restricted. | Normal operational retention |
| PAUSED | Blocked, including tracking and cancellation | Active OWNER may authenticate and read existing owner views. Business writes and other roles denied. Authentication bookkeeping and logout remain available. | Keep all history |
| ARCHIVED or unknown | Blocked | Tenant sessions cannot access business data | Keep records for authorized platform review |
| Canonical DEMO | Dedicated demo experience | Separate admin boundary | Never absorbs unknown ownership |

The proposed PAUSED policy retains normal owner read visibility, including configuration and staff information. Obtain owner approval for this scope, the treatment of in-flight customer orders, retention, support access, archive recovery and whether suspension should permanently revoke pre-pause sessions. Status is checked at access time. A still-valid session may work again on reactivation. A request already authorized can finish during a transition. Drain writes for administrative transitions until authorization and state changes share a transaction boundary.

The [route inventory](ROUTE_INVENTORY.md) covers public, demo, platform and tenant entry points. Public slug routes resolve the restaurant on the server. Customer references still require the existing verification checks. Staff pages and handlers bind the signed identity to the current account, version, email, role, restaurant and slug. Reads use the server-selected owner. Writes require lifecycle and role checks, scope target and related IDs and rely on the database for final link consistency. Disabled controls help users understand read-only access. The server enforces it. Demo administration uses its separate admin check. Platform creation and provisioning use ADMIN checks, and initialization of existing restaurants requires ACTIVE. The unused unguarded data action was removed. Feature flags cannot grant paid access.

## Concurrency, performance and Batch 78

- Nine composite parent indexes support the new references. Existing child ID indexes can narrow lookups by globally unique parent ID. Added category and order-line indexes cover joins. Removed redundant prefixes. Compare query plans, lock waits, index size and write latency on representative data.
- Orders and inventory movements use 50-row pages with descending creation time and ID, a single lookahead row and tenant-first indexes. The cursor is a sort boundary. Order status and context are server-side. Search, date and summary controls operate on loaded orders. Stock history supports itemId at the API. Kitchen, reservations, inventory catalog, procurement, registry and reports still need bounded server queries and load tests.
- Keep conditional stock updates, receiving, payment recording and recipe application in their existing transactions. Payment recording updates the tenant-scoped invoice timestamp inside the serializable transaction before summing payments. Overlapping attempts contend on that row and validation failures roll back the timestamp. Verify one successful application under concurrent calls and compare resulting stock and balances. Regression tests cover selected races and foreign links. They do not establish capacity or exhaustive coverage.
- Batch 78 adds explicit grants and transaction checks. Follow the [lock protocol](COMMERCIAL_ACCESS.md#concurrency-and-performance) for status, grant and operational changes. Continue to prohibit Git preview builds with shared live credentials.

## Final correction gates

Migration 29 revokes diagnostic view grants from PUBLIC and all non-owner grantees. Use distinct migration and runtime roles. Verify the runtime cannot inherit the migration role. CI checks the ACL and PostgreSQL 15+ selective-null catalog fields after every pending migration, alongside the six deletion cases. Keep the audit utility on disposable databases.

Critical staff transactions acquire shared restaurant then account locks and recheck lifecycle, role, activation and session version before writing. Status changes must lock the restaurant first. PAUSED owners retain business reads. Reserve a separate billing recovery path for them. Customer tracking during pause remains denied pending approval.

New supplier invoice and payment inputs must use supported currencies and whole minor units. See src/lib/money.js for the currency list, 15-digit minor-unit cap and exact line extension rule. Currency is fixed after invoice creation. Historical Float columns are unchanged. Reconcile incompatible legacy balances separately. Invalid units fail before payment insertion.

## Batch 78 ownership additions

Migration 30 extends the 28-model baseline to 33. See [commercial compatibility and recovery](COMMERCIAL_ACCESS.md#additive-migration-and-compatibility). Keep the Batch 77 preflight and catalog checks. Verify the following additional boundaries after migration.

| Model | Scope and references |
| --- | --- |
| CommercialModule | Global stable key. Configuration preferences alone confer no rights |
| CommercialPackage | Global current revision and archive state |
| PackageVersion | Global package FK with RESTRICT, unique package and revision. Immutable rows |
| ModuleGrant | Mandatory restaurant and module, optional package version. All three FKs restrict deletion. Historical actor ID is evidence only |
| CommercialAudit | Restaurant FK with RESTRICT for tenant grants. Global package actions use null. Actor and subject are historical identifiers. Immutable rows |
| GatewayLead (existing) | Optional version FK with RESTRICT. Application selections and indicative price retain the submitted context. No inferred owner |

The grant service locks the restaurant exclusively and writes its parent tuple. Business writers share-lock and recheck current authority before mutations. Restrict direct data changes that could bypass this protocol. There is no data migration from enabledFeatures.
