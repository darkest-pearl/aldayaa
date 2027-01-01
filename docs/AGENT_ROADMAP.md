# Digital workforce roadmap

Twenty-nine services are implemented for evaluation across [five operations](AGENT_OPERATIONS.md), [eight finance](FINANCE_AGENTS.md), [seven workforce and HR](WORKFORCE_AGENTS.md), [eight customer and revenue](GUEST_AGENTS.md) definitions and [one General Manager](MANAGEMENT.md). Each additional role requires a versioned definition, least-privilege projection, evidence schema, action-specific approval policy, adversarial and bilingual tests, commercial review and separate release qualification.

## Service families and remaining opportunities

| Service family | Responsibility and evidence | Boundary for first evaluation |
| --- | --- | --- |
| General manager and business intelligence | Resolve conflicts across signed department summaries and explain trends against reconciled periods | Preserve source IDs, currency and time windows. Never add overlapping estimates |
| Accounting, bookkeeping and financial control | Classify source events and flag missing balanced entries or closed periods | Independent reviewer posts or reverses entries |
| Payables and receivables | Match purchase orders, receipts, invoices and ageing records | No beneficiary changes, settlement or external collection |
| Tax and payroll assistance | Check policy effective dates, timesheet evidence, exceptions and filing checklists | Jurisdiction review and independent authorization before any filing or payroll |
| Reconciliation and audit | Suggest statement matches and evidence gaps with immutable audit references | No automatic clearing or historic corrections |
| Scheduling and attendance | Forecast by daypart and propose coverage with availability, leave, rest and local limits | Explicit scheduler publishes and timekeeper approves changes |
| HR administration and training | Track requested documents, training renewals and onboarding steps | Restricted personnel scope. No automated employee decisions |
| Stock, procurement and suppliers | Reconcile counts, suggest order timing, ingest approved quotes and track reliability | Quarantine documents as untrusted data. Retain separate commitment approval |
| Kitchen and waste | Prepare recipe-based prep sheets and flag abnormal loss | Validate yields and physical observations, require safety review |
| Menu profitability | Compare contribution by recipe, verified costs, waste and taxes | Show missing cost basis and currency, require human repricing |
| Service, ordering and reservations | Triage exceptions, accessibility requests and waitlists | Identity, availability, consent and confirmation before customer-facing actions |
| Marketing, reputation and loyalty | Draft responses and opt-in campaign segments | Consent, suppression, frequency, privacy and human publication checks |
| Catering and events | Propose capacity, equipment and production plans against confirmed bookings | No automatic contracts, deposits or availability commitments |
| Compliance, maintenance, energy and loss prevention | Highlight expiring inspections, service intervals, consumption variance and unresolved exceptions | Validate sensor provenance. Human investigation before adverse decisions |

## Coordination contract

The General Manager submits a typed handoff containing restaurant, requesting principal and version, target capability, evidence references, purpose, parent task, deadline, idempotency key and remaining budget. Authorization is the intersection of both mandates and the initiating scope, recomputed at every hop. Never forward bearer credentials. Use bounded depth, cycle detection, atomic shared reservations, cancellation propagation, independent approvals and an immutable event trail. Evidence deduplicates by original system, document, line and revision. A revoked parent invalidates descendants. Until independently verified, unknown handoffs are rejected.

## Product and integration gates

- Offer individual services first, then department bundles and enterprise connectors with explicit included tasks, concurrency, quotas and overage consent. Version all terms and preserve existing agreements. A marketplace listing requires reviewed signed definitions, permission manifests, localization, tenant opt-in, upgrade diffs, rollback and revocation. Forbid arbitrary executable marketplace content.
- Extend the existing assistant adapter for approved language tasks only. Bound schema, model, context, token caps, tenant spend and provider retention. Test refusal, injection, malformed results, timeouts and usage settlement before connecting any provider. Approved procedures can be retrieved locally only from tenant-scoped, attributed and expiring versions. Suggestions become preferences only through an owner revision. No shared training corpus.
- Start third-party POS, reservation, workforce and inventory adapters read-only. Require per-tenant installation, narrowly scoped credentials held outside the worker, explicit endpoint allowlists, encrypted transport and deletion contracts. Normalize external IDs, units, currency precision, time zone, revision, observed time, completeness and source of truth. Authenticate events, deduplicate, reconcile cursors and reject stale/conflicting updates. A future outbound command needs separate approval, version preconditions, an idempotency key, signed acknowledgments, uncertain-result reconciliation and an emergency stop. No connector is provisioned here.
- Evaluate against independently labeled outcomes, overrides, latency, exception recurrence, privacy incidents and cost. Publish confidence and sample limits. Expansion requires measured safety and owner sign-off. Hosted controls remain in the [release matrix](BATCH_89_RELEASE_MATRIX.md).

## Finance department progress

[Batch 90](FINANCE_AGENTS.md) implements scoped monitoring, proposal preparation and bounded human conversion for the finance families above. The remaining roadmap includes independent bank integrations, generic credit terms and invoicing, department budget approval, programmable cutover policies and specialist-reviewed jurisdiction packs. Broader delegated execution remains disabled.

## Workforce scope

Batch 91 implements scheduling, timekeeping, leave review, HR checklists, internal training, recruitment coordination and payroll preparation. Global optimization, external recruiting, certification, statutory engines, HR system synchronization and delegated employment decisions remain outside the implementation.

## Batch 94 commercial scope

Review the [commercial dependencies](COMMERCIAL_ACCESS.md) for individual licenses, packages, coordination and metered interpretation. Keep the existing catalog, marketplace and subscription contracts unchanged pending review. Beyond the current bounded coordination, require independent [bilingual model acceptance](MODEL_ACCEPTANCE.md), signed integration manifests and source-level deduplication before expanding retrieval or execution.

Preserve separate future specialists for kitchen production planning, waste reduction and preparation optimization, maintenance coordination, food safety administration, compliance administration, energy and utility analysis and loss prevention. Each requires approved sources, bounded authority, qualified human review and independent release evidence.

## Batch 95 preparation

[Batch 94](SERVICE_MARKET.md) adds configurable first-party synthetic offers. Next, design standalone services with explicit external provider contracts for each replaced SaaS dependency. Keep internal grants authoritative until separate installation, customer consent, credential isolation, scope mapping, evidence freshness, schema compatibility, revocation, reconciliation and deletion are verified. Start with read-only adapters. External publishers, code installation, settlements and revenue sharing need independent qualification.

Retain kitchen production planning, preparation and waste optimization, maintenance, food safety, compliance, energy and utility analysis and loss prevention as specialist opportunities. Preserve generic customer invoicing, additional finance workflows, global scheduling optimization, automated retention, independently qualified model execution and external communications as separate work.

## Batch 95 integration boundary

[Scoped synthetic integration](INTEGRATIONS.md) now supports eight external review capabilities and one hybrid inventory comparison. Future work includes independently qualified named connectors, secure provider onboarding, signed schema upgrades, isolated background retrieval, partial-period reconciliation, source corrections and erasure. Preserve the remaining specialist, finance, scheduling, retention, model and communications work above.
