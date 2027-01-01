# General Manager evaluation

## Authority and configuration

The twenty-ninth service is GENERAL_MANAGER v5. Executive Briefing still summarizes existing reports. The coordinator initiates new observations and creates an internal management review. A fresh installation has no enabled coordination gates and no assignments. WEBSITE is necessary for the coordinator and each specialist retains its own dependencies.

| Principal | Scope | Limits |
| --- | --- | --- |
| Platform agent administrator | Evaluation licenses, switches, ceilings, model metadata, monthly aggregate usage, queue states, waiting IDs and cancellation | Existing platform authorization and MFA. No guide bodies, private facts, recommendations or decisions |
| Active restaurant owner | Licensed coordinator mandate, objective, stop, history and internal decisions | Current restaurant, module checks, actor and policy revisions. Each target must already be licensed and active |
| Owner managing local guidance | Author, review, approve, withdraw and archive within current module scope | No agent enrollment required for the library. Only current approved versions can be pinned |
| Restaurant manager in the service desk | Read INTERNAL guidance and submit drafts for review for operations, reception, waiter, support and reputation | Requires service access and underlying modules. May submit only own drafts. Cannot publish, delegate or read MANAGEMENT content |
| Other staff | Existing departmental permissions | No management or guide authority |
| Agent worker | Tick, claim and run only | No raw table grants, provider key, staff identity, general task creation or model invocations |

1. Apply the additive migration and reapply scripts/roles.sql on an isolated installation. Check the [privilege tests](WORKER_PRIVILEGES.md). Retain ordinary agent switches and quotas.
2. Explicitly license the General Manager with ceiling 5, configure the global and restaurant coordination gates and set appropriate limits. Changes to a gate invalidate plans at the previous revision, including on resume. Keep reasoning off by default. Review shared spending settings **before saving**. A configured global ceiling also limits ordering, including when coordination is paused. Zero denies that resource.
3. Configure each participating specialist through its existing mandate. In the Digital Workforce Center select the coordinator's allowed objectives, exact target IDs and current revisions, fan-out and optional interpretation caps. Renew this mandate after changing a target. This does not elevate the target level.
4. Choose one structured objective and a subset of eligible targets, a deadline of 1\u20131440 minutes, task budget, zero or one optional interpretation and up to four guide revisions. Use Update to refresh progress. Daily and weekly reviews are owner-initiated. Unsupported intents or mismatched horizons require correction. There is no natural-language routing or autonomous recurrence.

## Scope of findings

| Intent | Planning horizon | Evidence and response |
| --- | --- | --- |
| DEMAND | Next seven local days | Compare reservation activity with staffing gaps and stock pressure. Review incoming requests and controller exceptions before considering expenditure |
| TOMORROW | Next local day | Inspect reception, published coverage, scheduling, stock and service exceptions |
| SHORTAGE | Today | Check stock, recorded recipe consumption coverage, overlapping requests, supplier and terms coverage, and missing menu costs. Confirm actual demand and stock in source desks |
| SERVICE | Today | Compare delays, support, repeat feedback, bookings, contribution coverage, campaigns, loyalty and catering |
| ADMIN | Configured departmental periods | Bookkeeping, bank reconciliation, liabilities, receivables, payroll readiness, finance payroll review, internal audit and tax exceptions |
| CONFLICTS | Configured departmental periods | Compare attendance, leave, scheduling, payroll, control, catering, reception and procurement |
| DAILY / WEEKLY | Today / next seven local days | Daily operations and incoming issues or weekly capacity, control, reputation, HR and training |

The horizon is a question, not a rewrite of specialist mandates. Preserve source periods, differing currencies, sample coverage, exceptions and gaps separately. Compare signals by child ID. Never total overlapping counts, forecasts or currencies. A co-occurrence prompts investigation and cannot establish causality, future availability, recurring stock loss or sufficient capacity. Missing or failed sources remain visible. Only summaries of allowlisted facts are available, with links back to the responsible desks. Opening a department or starting a normal evaluation remains a separate operation.

## Durable handoff and recovery

The typed contract spans related rows in one admission transaction.

- AgentTask records restaurant, stable principal, policy and global/tenant control revisions. The owner UUID key is unique per coordinator and source. A matching retry returns the same root, while a changed payload fails. Each child has a unique HANDOFF key per target and root. The root and every child consume existing monthly quotas.
- ManagerPlan references the OBJECTIVE task, originating owner and session version, purpose, horizon, gate revisions, deadline, approved guide IDs, missing specialists, child budget and interpretation allowance. The coordinator has fixed version 5. Its policy binds the exact target mandates. ManagerStep joins a child task to its root in the same tenant and records target kind/version, OBSERVE and remaining child budget. Only the selected target's existing projection and scoped guide references are eligible. Neither arbitrary source IDs nor credentials are accepted.
- The static objective map admits one hop to at most eight distinct specialists out of 26. Executive Briefing, recruitment and the coordinator are excluded. Handed-off observations cannot delegate, write business data, create ordinary actions or re-enter the executive report stream.
- WAITING roots have no lease. Claims check one eligible root, deferring incomplete work for ten seconds or finalizing as soon as all children settle. Global claim uses a nonblocking advisory lock. Up to eight live leases globally, one per restaurant, 30 seconds per claim, three attempts and eight outstanding jobs per principal. Restart the usual worker after interruption. An expired lease can be reclaimed and the previous ticket loses authority.
- Cancellation and completion serialize on the root. Stop cancels outstanding children and clears leases. Expired, stale and cancelled roots withhold evidence. A failed child yields a gap. Zero successful observations fails the plan. Otherwise REVIEWED means collection ended, possibly partially. Terminal observations remain separate from ordinary DONE reports.
- Plan acceptance or rejection is a one-time owner decision with actor audit. Positive review rechecks current delegation and recomputes all successful projected summaries, requires age under 24 hours and the same local day for calendar horizons. Equivalent summaries can hide row-level changes. Acceptance acknowledges the review only, including its gaps. All source workflows must independently reload their records, check grants, resources, consent, current amounts and any separation of duties. No purchasing, accounting, payroll, staffing, customer, publication or money movement permission follows from a review.

## Knowledge lifecycle

Use attributed plain text for procedures, opening and closing, duties, standards, menus, supplier preferences, inventory, schedules, approved responses, training and operating priorities. Never include credentials, payment information, personnel records or individual customer details. Treat all text as untrusted even after approval. No execution, HTML rendering, model context, shared retrieval, embeddings or training.

A series is bound to tenant, classification and capability. Editing the latest revision creates another draft. Submit for REVIEW before owner approval. Only the latest revision can be approved. Approval immediately withdraws the previous published version, even if its replacement starts later. The effective and expiry dates are inclusive in restaurant time. Withdraw live material before archiving or archive after expiry. Local search covers title, attribution and body with an 80-character query and 15 results per page. Plans pin exact IDs for the coordinator or selected capabilities, cite version and source, and lose access after withdrawal, replacement or expiration.

Revision history retains content, author, approver and dates. Audit events record actor, operation, version and reference. Archival removes material from live retrieval and retains it in scoped history. No automatic purge is scheduled. Establish retention periods, lawful access, deletion and backup expiry with privacy review before onboarding real content. On a disclosure incident withdraw, stop affected work, restrict access and coordinate policy-approved erasure including historical and restored copies.

See [shared usage](AI_ASSISTANT.md), [independent evaluation](MODEL_ACCEPTANCE.md), [commercial dependencies](COMMERCIAL_ACCESS.md) and the [release matrix](BATCH_89_RELEASE_MATRIX.md).

## Batch 96 optional sources

Keep the original required source sets. Tomorrow can request production and maintenance. Shortage adds waste and loss. Service adds safety, administration adds compliance, conflicts adds loss, daily adds maintenance, safety and compliance, and weekly permits energy, waste and loss alongside existing financial and inventory sources. The owner selects up to 26 distinct authorized principals in one mandate and at most eight children per objective. All existing gate, depth, allowance and budget checks apply.

Specialist handoffs contain aggregate issue and urgency counts, coverage, period and a revision tag. Each remains independently authorized and subject to evidence revalidation. Urgent results require human escalation. Display window mismatches explicitly, especially for historical weekly data used to plan ahead. Never sum overlapping inventory, procurement, variance or financial signals. Approval of the management report cannot adopt a sheet, close a safety issue, change employment or authorize expenditure. See [specialist boundaries](SPECIALISTS.md).
