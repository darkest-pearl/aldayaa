# Restaurant communications

Use the Communications tab under the tenant Service page as OWNER or MANAGER. Only events from enabled source modules appear. The two language columns are fixed, reviewed application copy. Enable or mute events there. Customers choose language and channel in Manage notice preferences, proving their reference and original phone on the restaurant website. Record changes and withdrawals separately for transactional and marketing purposes. There is no marketing delivery producer. Owners may simulate eligibility on local synthetic records only. No channel setting activates a provider. WhatsApp contact in Publishing is an optional customer-initiated link to an international number. Confirm ownership out of band before publishing.

## Dispatch contract

Order receipt, acceptance, ready and cancellation, booking confirmation, changes, cancellation and one-hour reminder enqueue inside source transactions. Customer consent is optional. Only the latest transactional choice for that resource applies. An older job never follows a changed destination. No notice contains an address, customer name, order contents, token or arbitrary HTML. The worker validates the current restaurant, module chain, event policy, resource, status, expiry and recipient binding. Reservation versions suppress obsolete schedules. An order-ready job is useful only in READY. Booking reminders use the stored instant, including the booking timezone conversion. Jobs expire after a day or earlier at the appointment.

Run `npm run notices` on an approved scheduler with a dedicated role connection in NOTICE_DATABASE_URL. Use UTC PostgreSQL sessions. A sweep handles up to 20 tenants and 25 claims per tenant. The in-app Process queue action is a bounded tenant-specific synthetic rehearsal. A claim leases one row for 30 seconds and commits before dispatch. A lease token fences completion. Only a fenced SIMULATED acknowledgement represents local success. An interrupted synthetic send with no acknowledgement can be retried.

Adapters receive the stable job ID as the idempotency key, locale, event and approved short copy. The local adapter never transmits. EMAIL, SMS and WHATSAPP return DISABLED. External operation would additionally require independently verified destination ownership, a protected destination resolver, signed provider status evidence, opt-out enforcement, approved templates and separate authorization. Do not infer actual receipt from provider acceptance. Never promise exactly-once delivery.

A timeout or ambiguous response requires lookup by idempotency key before another send. Only a definitive negative permits retry. Four attempts with exponential backoff lead to review. Unknown outcomes remain blocked. Administrators can requeue definitive failures and missing-key cases while unexpired, up to eight attempts in total. Recheck eligibility on every send. Monitor queue and review counts in the owner dashboard. Never paste provider responses into logs. Stop the worker before incident investigation. Resolve unknown outcomes against provider evidence under separate authorization. The sweep prunes up to 500 terminal rows older than 90 days except unresolved unknowns and up to 500 superseded, unreferenced consent records older than 180 days. Latest preferences stay bound to the resource to prevent reactivation. Obtain retention approval before launch.

## Key rotation

Supply independent high-entropy NOTIFICATION_IDENTITY_KEY material to web and notice worker only, with a unique NOTIFICATION_KEY_VERSION (default v1). Reserve legacy. Stage the former version and key as NOTIFICATION_PREVIOUS_VERSION and NOTIFICATION_PREVIOUS_KEY on both services. During rollout ensure both versions are readable. New choices use the active key. Retain the previous key until all affected resources finish or customers renew consent and queues drain. Check counts grouped by keyVersion in NoticeConsent and OperationalNotice, including future reminders. No bulk rehash is possible from digests. Obtain fresh consent for changes.

Pre-upgrade pending rows keep the legacy version. An authorized operator can provide the historical HMAC material as NOTIFICATION_LEGACY_KEY solely for verification. Do not reuse the current limiter as a default, guess a recipient, or blindly replay a queue. Missing verification material is a visible KEY failure. Keep external delivery off throughout rotation. Never copy production material to a rehearsal. Missing active material rejects new opt-ins.

## Guest desk and retention

Follow [guest procedures](GUEST_AGENTS.md) for linked intake, erasure and local-only simulation. Use reference and original phone on the correct tenant and source. A receipt preference or loyalty enrollment never grants marketing consent. The most recent marketing decision on the source wins. Withdrawal suppresses it immediately. Never interpret a simulation or acceptance as receipt. Future dispatch requires provider approval, the existing guarded queue and fresh source, recipient, purpose, opt-out, frequency, policy and grant checks.

## Batch 97

See the [isolated account and invoice simulation](COMPLETION.md). It uses a separate append-only test history with human approval. No live channel is configured.
