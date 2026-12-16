# RestaurantOps Gateway Demo

Pre-commercial Next.js (App Router) restaurant automation demo with Tailwind CSS, Prisma + PostgreSQL, a public business gateway, a restaurant demo, and separated admin areas.

The [product roadmap](docs/PRODUCT_COMPLETION_ROADMAP.md), [route inventory](docs/ROUTE_INVENTORY.md), [security register](docs/SECURITY_REMEDIATION_REGISTER.md) and [acceptance gates](docs/RELEASE_ACCEPTANCE_CRITERIA.md) supersede historical batch notes for current release decisions.

**Before merging PR #76**, follow the [coordinated rollout](docs/DEPLOYMENT_RUNBOOK.md). A main merge may release production automatically.

Logout signs out all devices for the current account. New and reset passwords need at least 12 Unicode characters and at most 72 UTF-8 bytes. Existing credentials continue to work. Demo order tracking and cancellation now take JSON POST with `reference` and `phone`. Contact the restaurant for staff-assisted or phone-less orders.

## Getting Started

Use the Node version in .nvmrc. Configure APP_ORIGIN and three independent random keys for ADMIN_JWT_SECRET, RESTAURANT_STAFF_JWT_SECRET and RATE_LIMIT_SECRET. Read the security register before configuring the ingress. Production throttling fails closed without a trusted IP header. Keep COOKIE_DOMAIN unset. Schema push alone omits session revocation triggers.

1. **Install dependencies**
   ```bash
   npm ci
   ```

2. **Environment variables**
   Create `.env` from `.env.example` and fill in deployment-specific values. Secrets must never be committed.

3. **Prisma on a disposable local development database only**
   ```bash
   npx prisma generate
   npx prisma migrate dev
   npx prisma db seed
   ```

4. **Run dev server**
   ```bash
   npm run dev
   ```

5. **Verify locally**
   ```bash
   npm run lint
   npm run smoke:hardening
   npm test
   npm run build
   npm run routes -- --build
   # Requires PostgreSQL initdb and pg_ctl on PATH
   npx playwright install chromium
   npm run test:integration
   npm audit
   ```

## Features

- Business gateway foundation at `/` for the restaurant automation product.
- Public demo restaurant pages for home, menu, reservations, ordering, gallery, about, and contact.
- Menu, orders, reservations, gallery, settings, announcements, and WhatsApp integration.
- Restaurant admin dashboard at `/admin/login` for demo restaurant operational management.
- Role-based admin access with ADMIN, MANAGER, and SUPPORT roles.
- Responsive Tailwind UI with Prisma-backed API routes.
- Non-interactive Next.js linting and a focused production-hardening smoke check.
- Restaurant profile/config foundation for one restaurant profile, with admin API support.

## Business Gateway Foundation

- Business gateway foundation added at `/`.
- `/public` remains the live demo restaurant website.
- Gateway leads can be submitted through a small DB-backed request form.
- No payments, subscriptions, automatic restaurant provisioning, or multi-tenant database model has been added yet.
- Gateway lead admin management added.
- ADMIN users can view, search, filter, and update gateway lead status under `/platform-admin/leads`.
- Gateway lead form UX polish and anti-spam foundation added.
- Honeypot only; no captcha or third-party anti-spam service has been added.
- Gateway lead workflow polish added.
- Private internal notes only.
- Manual follow-up tracking only.
- No reminders/notifications.
- No CRM/email/WhatsApp automation.
- No payments/subscriptions/provisioning.
- No CRM automation yet.
- No email/WhatsApp sending yet.
- No subscription/payment logic yet.
- No automatic restaurant provisioning yet.
- No payments/subscriptions/provisioning yet.
- Platform admin and restaurant admin separation added.
- `/platform-admin` is for gateway/business owner workflows.
- `/admin` is for restaurant/demo operations.
- `/public` remains the restaurant demo.
- No full multi-tenancy yet.
- No payments/subscriptions/provisioning yet.
- Demo restaurant profile reset controls added.
- Platform owner can reset demo profile branding/contact values.
- Restaurant feature flags are preserved.
- No multi-tenancy/provisioning/payments yet.
- Platform dashboard polish added.
- Dashboard summarizes gateway leads and demo profile.
- No billing/provisioning/CRM automation yet.
- Gateway package/pricing presentation polish added.
- Packages are presentation/lead-capture only.
- No payment/subscription/billing logic yet.
- No automatic provisioning yet.
- Production route QA smoke coverage added.
- Source/runtime verification hardening only.
- No new product feature.
- No billing/provisioning/multi-tenancy.
- Platform placeholder pages polished.
- Roadmap placeholders only.
- No DB models/billing/provisioning/multi-tenancy added.
- Multi-tenant architecture planning document added.
- Batch 32 was planning only.
- At that step, no schema/runtime changes were made.
- Multi-tenancy was not implemented in Batch 32.
- Restaurant tenant anchor model added.
- Demo Restaurant seed exists.
- Existing restaurant operations are not tenant-scoped yet.
- No provisioning or multi-tenant routing yet.
- Nullable restaurantId added to content/config tables.
- Existing rows are backfilled to Demo Restaurant.
- Runtime queries are not tenant-scoped yet.
- Operational transaction tables are not scoped yet.
- restaurantId is not required yet.
- Nullable restaurantId added to operational tables.
- Existing operational rows are backfilled to Demo Restaurant.
- Runtime queries are still not tenant-scoped.
- AdminUser and GatewayLead are not scoped yet.
- Operational restaurantId is not required yet.
- Restaurant context helper added.
- Helper resolves Demo Restaurant tenant identity.
- Runtime route behavior is not broadly tenant-scoped yet.
- No client restaurant provisioning yet.
- Public demo reads are tenant-scoped to Demo Restaurant.
- Public demo read scoping keeps current routes unchanged.
- Current routes are unchanged.
- Null restaurantId fallback is transitional.
- Restaurant admin demo operations are tenant-scoped to Demo Restaurant.
- Current URLs are unchanged.
- Transitional null restaurantId fallback remains.
- New restaurant-owned admin records write restaurantId = demo-restaurant.
- AdminUser and GatewayLead remain platform/global for now.
- Public demo writes are tenant-scoped to Demo Restaurant.
- Public orders and reservations now write restaurantId = demo-restaurant.
- Current URLs are unchanged.
- AdminUser and GatewayLead remain global/platform-owned.
- No client restaurant provisioning yet.
- Tenant-style public route alias added.
- `/r/demo-restaurant` works as a tenant-style alias.
- `/public` remains the demo shortcut.
- Only the Demo Restaurant slug is supported for now.
- No provisioning/custom domains yet.
- Platform client restaurant registry added.
- Backed by the Restaurant table.
- Shows the Demo Restaurant tenant anchor.
- Links to the tenant public route.
- No billing/subscriptions/custom domains yet.
- Platform client restaurant tenant creation added.
- Creates only Restaurant tenant anchor records.
- No full provisioning yet.
- No profile/settings/menu/admin user creation yet.
- Non-demo public routes are not active yet.
- No billing/subscriptions/custom domains yet.
- Client restaurant profile/settings initialization blocked by singleton RestaurantProfile schema.
- Next safe step is a schema migration that makes RestaurantProfile and RestaurantSettings tenant-safe.
- RestaurantProfile/RestaurantSettings tenant-safe schema migration added.
- Profile/settings id defaults no longer use singleton constants.
- One profile/settings row per restaurant is now possible.
- Client restaurant profile/settings initialization added.
- Creates only missing RestaurantProfile and RestaurantSettings rows.
- No full provisioning/menu/admin user/order activation yet.
- Initialized tenant public reads activated.
- `/r/[slug]` works after profile/settings initialization.
- Non-demo tenants use their own profile/settings.
- Menu/gallery/order content still require later provisioning.
- `/public` remains the Demo Restaurant shortcut.
- No custom domains/billing/provisioning yet.
- Initialized tenants can now receive starter menu/gallery content.
- Starter content is platform-admin provisioned.
- Tenant public menu/gallery pages read tenant-scoped content.
- Ordering, billing, custom domains, and broader tenant staff management are still future work.
- Restaurant staff auth schema boundary added.
- RestaurantUser is separate from platform AdminUser.
- Tenant first-owner provisioning and restaurant staff login added.
- Platform ADMIN can create the first OWNER RestaurantUser for initialized non-demo tenants.
- Tenant staff login uses `/r/[restaurantSlug]/admin/login` and `/api/restaurant-admin/login`.
- Staff sessions use `aldayaa_restaurant_staff`, not `aldayaa_admin`, and cannot access `/platform-admin`.
- Restaurant staff access includes tenant-scoped menu, gallery, profile, settings, staff management foundation, reservations management, table management foundation, order status management foundation, kitchen queue operations, inventory management foundation, recipe/ingredient linkage foundation, recipe consumption preview, supplier records, manual purchase requests, purchase invoice recording, manual purchase invoice payment records, payment settings foundation, payment provider event tracking foundation, read-only operations reports, tenant audit logs, public tenant order creation when ONLINE_ORDERING is enabled, tenant table QR ordering when TABLE_QR_ORDERING is enabled, tenant public order support actions, and tenant public reservation support actions; assisted ordering, real payment processing, refunds, messaging, advanced guest automation, advanced kitchen automation, automatic inventory consumption, automatic recipe depletion, invoice automation, external logging/SIEM, alerting, compliance exports, production secrets rotation, advanced analytics, forecasting, BI exports, scheduled reports, billing, domains, email, and WhatsApp automation remain future work.
- Tenant menu/gallery admin added.
- Restaurant staff can manage tenant-scoped menu categories, menu items, gallery categories, and photos under `/r/[restaurantSlug]/admin`.
- OWNER and MANAGER can write; SUPPORT is read-only.
- Inventory automation, automatic recipe depletion, broader staff management, billing, domains, email, and WhatsApp automation remain future work.
- Tenant profile/settings admin added.
- Restaurant staff can manage tenant-scoped public profile metadata, contact links, brand colors, display hours, and cancellation settings under `/r/[restaurantSlug]/admin/settings`.
- OWNER and MANAGER can update profile/settings; SUPPORT remains read-only.
- Feature/module activation beyond online/table ordering, assisted ordering, payments, advanced kitchen automation, inventory consumption, automatic recipe depletion, broader staff management, billing, domains, email, and WhatsApp automation remain future work.
- Tenant staff management foundation added.
- OWNER users can create, edit, deactivate, and manually reset passwords for RestaurantUser records under `/r/[restaurantSlug]/admin/staff`.
- Staff management is scoped to the current restaurant; MANAGER and SUPPORT are read-only for staff records.
- No email invites, WhatsApp messages, platform AdminUser changes, billing, domains, or provisioning logic was added.
- Tenant reservations management added.
- Restaurant staff can view tenant-scoped reservations and update reservation status under `/r/[restaurantSlug]/admin/reservations`.
- OWNER and MANAGER can update reservation status; SUPPORT remains read-only.
- Public tenant reservation creation is available at `/r/[restaurantSlug]/reservations` for initialized, non-archived tenants.
- Demo reservation behavior remains available at `/public/reservations` and `/r/demo-restaurant/reservations`.
- No reservation deletion, ordering activation, payment workflow, email sending, or WhatsApp sending was added.
- Tenant table management foundation added.
- Restaurant staff can create, edit, and deactivate tenant-scoped tables under `/r/[restaurantSlug]/admin/tables`.
- OWNER and MANAGER can write table records; SUPPORT remains read-only.
- Tenant table QR ordering activation added.
- Tenant table URLs use `/r/[restaurantSlug]/table/[tableSlug]` and never the demo `/public/table` path.
- Demo table behavior remains available at `/public/table/[slug]` and `/r/demo-restaurant/table/[slug]`.
- No assisted ordering, payment workflow, inventory consumption, recipe consumption, advanced kitchen automation, billing, domain, email, WhatsApp, or provisioning logic was added.
- Tenant order API boundary foundation added.
- Restaurant staff can view tenant-scoped orders and update order status under `/r/[restaurantSlug]/admin/orders`.
- OWNER and MANAGER can update order status; SUPPORT remains read-only.
- Tenant public order creation activation added.
- Initialized, non-archived non-demo tenants can accept public orders at `/r/[restaurantSlug]/order` when ONLINE_ORDERING is enabled.
- Orders and order items are stamped with the tenant restaurantId.
- Tenant table QR ordering activation added.
- Tenant table orders still force unpaid/no-notification flags and do not add payments, messaging, inventory, recipes, billing, domains, or provisioning.
- Tenant public order support actions added.
- Tenant public order tracking and cancellation are scoped by restaurantSlug, reference, and phone.
- Demo order tracking/cancellation remains demo-scoped at `/api/orders/track` and `/api/orders/cancel`.
- Payments, refunds, messaging, inventory consumption, recipe consumption, billing, domains, and CRM remain future work.
- Tenant public reservation support actions added.
- Tenant public reservation lookup and cancellation are scoped by restaurantSlug, reference, and phone.
- Demo reservation cancellation remains demo-scoped at `/api/reservations/cancel`.
- Payments, refunds, messaging, inventory consumption, recipe consumption, billing, domains, CRM, and advanced guest automation remain future work.
- Tenant kitchen queue operations added.
- Restaurant staff can view active tenant orders and update prep status under `/r/[restaurantSlug]/admin/kitchen`.
- Kitchen queue excludes completed and cancelled orders and remains scoped to the staff restaurantId.
- No payment, messaging, inventory consumption, recipe consumption, billing, domain, CRM, payroll, or analytics behavior was added.
- Tenant inventory management foundation added.
- Restaurant staff can manage tenant-scoped inventory items and manual stock movements under `/r/[restaurantSlug]/admin/inventory`.
- OWNER and MANAGER can create, update, deactivate, and adjust inventory; SUPPORT remains read-only.
- Automatic recipe depletion, order inventory consumption, automatic supplier sending, invoice automation, payments, billing, domains, CRM, payroll, analytics, email, and WhatsApp automation remain future work.
- Tenant recipe and ingredient linkage foundation added.
- Restaurant staff can map tenant menu items to tenant inventory ingredients under `/r/[restaurantSlug]/admin/recipes`.
- OWNER and MANAGER can create, update, and remove recipe ingredient links; SUPPORT remains read-only.
- Estimated recipe cost and linked ingredient stock visibility are informational only.
- Automatic recipe depletion, order inventory consumption, inventory movement creation from recipes, automatic supplier sending, invoice automation, payments, billing, domains, CRM, payroll, analytics, email, and WhatsApp automation remain future work.
- Tenant recipe consumption preview added.
- Restaurant staff can open read-only ingredient requirements from the tenant kitchen queue.
- Preview shows required quantities, missing recipe mappings, current stock, and low/out-of-stock flags.
- No inventory stock mutation, inventory movement creation, automatic depletion, automatic supplier sending, invoice automation, payments, billing, domains, CRM, payroll, analytics, email, or WhatsApp automation was added.
- Tenant manual recipe consumption apply added.
- OWNER and MANAGER staff can manually apply recipe consumption from the tenant kitchen preview.
- Manual apply creates scoped stock decrements, inventory movements, and order recipe consumption records.
- Automatic consumption on order creation/status changes, automatic supplier sending, invoice automation, payments, billing, domains, CRM, payroll, analytics, email, and WhatsApp automation remain future work.
- Tenant supplier and purchase request foundation added.
- Restaurant staff can manage tenant-scoped supplier records and manual purchase requests under `/r/[restaurantSlug]/admin/suppliers` and `/r/[restaurantSlug]/admin/purchase-requests`.
- OWNER and MANAGER can create, update, deactivate, and change request status; SUPPORT remains read-only.
- Purchase request lines validate tenant inventory item ownership, and supplier links validate tenant supplier ownership.
- Purchase requests do not mutate inventory stock, create inventory movements, send email/WhatsApp messages, create invoices, process payments, trigger billing/domain/CRM automation, or auto-generate replenishment.
- Tenant purchase receiving stock intake added.
- OWNER and MANAGER can receive a full tenant purchase request, which increases scoped inventory stock and creates scoped stock-in inventory movements.
- SUPPORT remains read-only for purchase receiving.
- Partial receiving remains future work because purchase request lines do not store received quantities yet.
- Receiving purchase requests does not create invoices, process payments, send supplier/email/WhatsApp messages, trigger billing/domain/CRM/payroll/analytics automation, or auto-generate replenishment.
- Tenant purchase invoice recording foundation added.
- Restaurant staff can record tenant-scoped supplier purchase invoices under `/r/[restaurantSlug]/admin/purchase-invoices`.
- OWNER and MANAGER can create, update, and change purchase invoice status; SUPPORT remains read-only.
- Purchase invoice lines validate tenant inventory item ownership when linked, and supplier/request links validate tenant ownership.
- Purchase invoices do not mutate inventory stock, create inventory movements, create payments/refunds, send supplier/email/WhatsApp messages, or trigger billing/domain/CRM/payroll/accounting/tax/analytics automation.
- Tenant purchase invoice payment recording foundation added.
- Restaurant staff can record tenant-scoped manual payment records against purchase invoices under `/r/[restaurantSlug]/admin/purchase-invoices`.
- OWNER and MANAGER can record and void manual payment records for recorded invoices; SUPPORT remains read-only.
- Void payment records are excluded from paid amount and balance calculations.
- Payment recording does not process real payments, create refunds, mutate invoice totals, mutate inventory stock, create inventory movements, send supplier/email/WhatsApp messages, or trigger billing/domain/CRM/payroll/accounting/tax/analytics automation.
- Tenant operations reporting foundation added.
- Restaurant staff can view tenant-scoped read-only operations reports under `/r/[restaurantSlug]/admin/reports`.
- Reports include date-period summaries for orders, reservations, kitchen, inventory, recipes, suppliers, purchase requests, purchase invoices, and manual invoice payments where the current schema safely supports them.
- SUPPORT can view reports; no write access is required.
- Reporting does not mutate tenant orders, booking records, inventory items, purchase requests, invoices, payments, or supplier records.
- Advanced analytics, forecasting, BI exports, scheduled reports, real payment processing, refunds, accounting/tax automation, billing, domains, CRM, payroll, email, WhatsApp, and vendor sending remain future work.
- Tenant audit logging and security hardening foundation added.
- Audit logs are tenant-scoped, read-only for OWNER and MANAGER staff, and sanitize sensitive metadata.
- High-value tenant staff writes record audit entries for staff management, profile/settings, inventory, recipe consumption apply, purchase requests/receiving, purchase invoices/payments, order status, and reservation status.
- External logging/SIEM, alerting, compliance exports, advanced analytics, email/WhatsApp alerts, billing, domains, CRM, payroll, accounting/tax automation, production secrets rotation, and vendor sending remain future work.
- Production readiness and security checklist docs added.
- Core restaurant operations foundation is complete through tenant audit logs.
- Production readiness, secrets rotation, deployment, and security hardening runbooks are available under `docs/`.
- Real payment processing, refunds, billing/subscriptions, custom domains, CRM, email/WhatsApp, payroll, advanced analytics, onboarding polish, external logging/SIEM, alerting, and compliance exports remain future work.
- Payment integration boundary foundation added.
- Provider-neutral payment planning docs are available under `docs/PAYMENT_INTEGRATION_BOUNDARY.md`, `docs/REFUND_WORKFLOW_PLAN.md`, and `docs/PAYMENT_PROVIDER_READINESS_CHECKLIST.md`.
- Manual purchase invoice payment recording remains recordkeeping only and is separate from real payment processing.
- Real payment processing, refunds, provider webhooks, and subscription charging remain future work.
- Tenant payment settings foundation added.
- The tenant payment settings foundation stores disabled/planned-only provider readiness fields in a focused nullable `paymentSettings` field on RestaurantSettings because existing display/settings fields were not safe to overload.
- Payment settings do no real payment processing, make no provider calls, and keep no secrets stored in database records.
- Payment settings do not add refunds, checkout sessions, provider webhooks, subscription charging, provider SDKs, packages, seed data, or production database writes.
- Payment webhook idempotency foundation added.
- The payment webhook idempotency foundation adds provider-neutral `PaymentProviderEvent` records for future webhook idempotency and read-only tenant visibility under `/r/[restaurantSlug]/admin/payment-provider-events`.
- OWNER and MANAGER can view scoped sanitized payment provider events; SUPPORT cannot access this view.
- For Batch 75, no webhook endpoint is active, no real payment processing occurs, no provider calls are made, and no raw card data or secrets stored.
- Demo order behavior remains available at `/public/order` and `/r/demo-restaurant/order`.
- No order deletion, payment workflow, inventory consumption, recipe consumption, email sending, or WhatsApp sending was added.

## Feature Modules Foundation

- `src/lib/features.js` defines stable module keys, labels, categories, and helper functions for future package logic.
- `RestaurantProfile.enabledFeatures` stores enabled module keys as JSON text for the single restaurant profile.
- This is a foundation for future subscription packages and module gating. It does not add billing, SaaS gateway, inventory, payroll, AI ordering, or tenant logic yet.

## QR/Table Ordering Foundation

- `RestaurantTable` supports QR-ready table labels, slugs, tokens, zones, seats, active status, and notes.
- Admin users can manage tables under `/admin/tables`; SUPPORT users can view links in read-only mode.
- Public QR links use `/public/table/[slug]` and hand off to `/public/order?table=...`.
- Table order context can now be persisted on orders for admin visibility.
- Table-order UX and admin visibility refined for clearer customer checkout and easier order scanning.
- This is a foundation only. It does not add full waiter-assisted ordering, POS behavior, kitchen workflow, payments, inventory, or dine-in order records yet.

## Waiter-Assisted Ordering Foundation

- Waiter-assisted ordering foundation added for ADMIN/MANAGER staff order entry from the admin area.
- Staff-created orders use the same server-side menu pricing snapshots as customer orders and can optionally include table context.
- This is not full POS, kitchen display, payment processing, inventory, payroll, AI ordering, or advanced staff shift logic.

## Order Status Workflow

- Order status workflow helpers added.
- Admin order updates now use a small centralized status transition rule set for NEW, IN_PROGRESS, COMPLETED, and CANCELLED.
- This is still not a kitchen display or POS workflow.

## Kitchen Queue Foundation

- Kitchen queue foundation added. ADMIN/MANAGER staff can review active NEW and IN_PROGRESS orders.
- The queue reuses the existing order status workflow and excludes completed/cancelled orders.
- This is not a full kitchen display, POS, printing, or realtime system yet.

## Module Access Polish

- Module disabled-state UX added for admin features.
- Disabled table QR ordering, waiter-assisted ordering, and kitchen queue modules now show clearer admin states instead of relying only on API failures.
- No billing or subscription system has been added.

## Inventory Foundation

- Inventory foundation added.
- This module is disabled by default for operations setup.
- ADMIN/MANAGER users can create stock items and record manual stock movements when the module is enabled; SUPPORT users can view inventory data.
- No automatic stock deduction or automatic supplier request generation has been added yet.
- Inventory low-stock UX and filters added.
- Still no automatic deduction or automatic supplier sending has been added.
- Inventory unit/category polish added.
- No recipe consumption or automatic deduction has been added.

## Recipe Mapping Foundation

- Recipe ingredient mapping foundation added.
- ADMIN/MANAGER users can map menu items to inventory items when the recipe consumption module is enabled; SUPPORT users can view mappings.
- No automatic inventory deduction, no automatic supplier sending, and no costing analytics have been added yet.
- Recipe mapping UX and coverage summary added.
- No automatic deduction, no automatic supplier sending, and no costing analytics have been added yet.
- Recipe consumption dry-run added.
- No automatic stock deduction, no inventory movement creation, and no automatic supplier sending has been added yet.
- Manual recipe consumption application added.
- Deduction is manual/admin-triggered only; there is no automatic deduction on status change and no automatic supplier sending.

## Production Notes

- Review `docs/PRODUCTION_READINESS_CHECKLIST.md`, `docs/SECRETS_ROTATION_RUNBOOK.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/SECURITY_HARDENING_CHECKLIST.md` before production rollout.
- Rotate leaked credentials immediately if this repo history contained secrets.
- Use a strong `ADMIN_JWT_SECRET` with at least 32 random characters.
- Use a separate strong `RESTAURANT_STAFF_JWT_SECRET` for restaurant staff sessions.
- Use a PostgreSQL `DATABASE_URL`.
- Run `npx prisma generate` and either `npx prisma db push` or your migration workflow before deployment.
- Configure WhatsApp only through environment variables.
- Do not commit real secrets, API keys, database URLs, or production passwords.

## Admin System

- Admin area lives under `src/app/admin` with route groups for authentication and protected pages. Shared UI lives in `src/app/admin/components`.
- Role-based access:
  - **ADMIN**: full control including managing other admin users.
  - **MANAGER**: manage menu, gallery, orders, and reservations, without admin user creation.
  - **SUPPORT**: read-only access to data.
- All admin API routes return a consistent `{ success, data, error }` shape. Validation uses Zod and RBAC checks via `requireAdmin`.
- CRUD coverage includes menu categories/items, gallery categories/photos, orders, reservations, settings, and admin users.
