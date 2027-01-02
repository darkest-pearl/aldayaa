# Agent operations · decision record and operating contract

## Operating model through Batch 96

Keep the SaaS authoritative. A digital employee is a fixed, versioned definition plus a restaurant-scoped service principal. The principal's ID survives pauses. Its policy and license revisions fence work that is already queued. One PostgreSQL deployment hosts the queue and 36 service definitions. No model, network connector, shell, dynamic SQL, general tool registry or staff token participates in worker execution. Optional synthetic interpretation is separated from the worker. A service grant cannot grant a SaaS module. A module cannot activate a service. All existing tenants start with zero assignments.

The two surfaces are /platform-admin/agents and /r/{slug}/admin/agents. Their handlers live under /api/platform/agents and /api/restaurant-admin/agents. The first requires the platform control permission and MFA. It can see access, health, actor IDs and aggregate counts. It cannot read instructions, approve work or operate as a restaurant. The second requires a current active owner and WEBSITE. It can see only the restaurant on the authenticated session. Requests are same-origin on writes, bounded, rate limited, strict and non-cacheable. Use the ordinary source screens for manual work at any time.

## Authority and operating policy

1. A platform owner explicitly assigns an evaluation service, a monthly task quota and level ceiling. All license changes deactivate the instance. No onboarding, payment, renewal or backfill enables agents. The global and per-restaurant pause controls advance revisions, including on resume. Tenant quota changes likewise retire existing work.
2. The restaurant owner sets the level, canonical IANA zone, optional daily time and event switch. Structured controls include service delay minutes, target staff at a local peak and owner-attested supplier terms. Reviewer instructions are inert plain text. Do not put personal information or secrets in them. Old policies are append-only audit snapshots. Restoring a visible snapshot is a new, validated activation at the current revision. Edit and save for older versions outside the recent history window.
3. The effective scope intersects active restaurant, enabled features, current manual or trial grants (demo grants on the fixture demo), available catalog dependencies, an allowlisted version and matching mandate, instance license, switches, configured level and ceilings. Evaluation principals refuse payment-dependent grant sources. Dated sandbox access uses only the verified commercial projection described below. The worker has no entitlement to inspect payment setup. Changing dependency closure requires reviewing the definition. Check the SQL graph and the web module graph together in reviews.
4. Level 1 reports observations and labeled projections. Level 2 adds a recommended next step when there are issues. Level 3 stages internal approval items, capped at five per stock report. Level 4 also posts one portal notice per completed task. No email or external action. Only the [General Manager](MANAGEMENT.md) can use Level 5 for one-hop read-only reviews. A brief reads existing results and cannot start another agent.
5. An owner may reject obsolete work. Positive decisions require an authorized current report under 24 hours old. A modified plan records a note for manual follow-up. Accepting a non-purchasing item opens an internal follow-up which the owner can close. In v1 only procurement converts to a business draft. The owner wins a conditional decision update inside a serializable transaction, reloads the projection and preferred supplier and calls the standard supply service. Any failure rolls everything back. Reapproval, submission, receiving and payment remain separate. No agent may issue commitments or exercise independent financial, tax, payroll, hiring or refund approvals.

## Version 1 evidence and limits

| Department | Required capability sources | Report contract and limits |
| --- | --- | --- |
| Inventory | WEBSITE, MENU, ONLINE_ORDERING, RECIPE_CONSUMPTION, INVENTORY, SUPPLIER_REQUESTS | Rank up to 20 active ingredients. At or below reorder level, suggest twice the level less recorded balance and pending units, floored at zero. Report partial receipts, late requests, waste, count changes and unreconciled inputs. Gross weekly consumption is 28 days of recorded consumption divided by four, with at least seven distinct consumption days and no incomplete quantities. Compare the last week to twice the previous three-week mean. This estimates demand from records only. Verify physically. |
| Procurement | WEBSITE, INVENTORY, SUPPLIER_REQUESTS, INVOICE_TRACKING | Compare live same-unit owner-approved quotes within currency, then price and lead time. Up to ten per policy. Display minimum, estimated line versus approval threshold, open quantities and last three recorded invoice prices. No FX or guaranteed budget. Multiple open requests, stale evidence or a missing preferred supplier block conversion. Where applicable, current terms must cover that supplier, minimum and limit. An unpriced draft can be routed without a quote. The ordinary review still needs actual prices. |
| Operations | WEBSITE, MENU, ONLINE_ORDERING, KITCHEN_QUEUE, RESERVATIONS | Open tickets, in-progress kitchen count, delay from most recent start or acceptance or creation, 24-hour completions and unresolved bookings through the next day. Up to ten delayed and ten booking references. Live pages resolve current status. No customer text. |
| Workforce | WEBSITE, MENU, ONLINE_ORDERING, EMPLOYEE_MANAGEMENT | Next seven local peak snapshots count distinct active published workers. Exclude rest, overrides, approved leave and recorded approved absence. Target zero means missing policy. Weekly order projection needs 20 completed orders across seven distinct days in 28 days. Coverage is preliminary. No candidate ranking, assignment or inference of availability. Review legal limits, breaks and actual availability in scheduling. |
| Executive | WEBSITE plus independently authorized sources | Latest eligible completion per department in 24 hours, task and pending counts and links to current records. Flags same-item shortages with inbound supply and co-occurring delays and future coverage gaps. Correlation is not causation. Never adds projected quantities or money. Missing sources are counted. Access or revision changes withhold affected evidence. |

Reports are snapshots. Recorded activity can be incomplete. A dash indicates unavailable evidence. Currency amounts for entered quotes use integer minor units. Times used for month accounting and history windows are UTC. Owners should review live records before acting.

## Durability and measurement

Manual keys, local calendar dates and newest observed source identifiers deduplicate per principal. Events sample the newest movement, updated request, order service event, created shift or other completed report at tick time. They coalesce bursts and can include the latest existing record at initial activation. This is polling, with no promise of per-event delivery. A daily run catches up within the same local day. Repeated DST hours share one key. A skipped time fires at the next eligible local tick. No backfill of prior dates.

Admission serializes by tenant. Each distinct admission consumes one monthly slot even if cancelled or failed. Retries consume the original slot. Limits are eight outstanding per principal, one live lease per restaurant and eight live leases globally. Each pass ticks and claims at most 32 by default. One-minute inspection cadence per principal, 30-second leases, three attempts, 15 then 30 seconds of retry delay after caught failures, eight-second completion deadline and 24-hour stale limit. Crashes and statement cancellations leave leases recoverable. Execution, evidence, actions and terminal state commit together. Row locks settle cancellation versus completion. Periodic scheduling is an operator responsibility.

Monthly measurements count admissions, completions, failed tasks, excess attempts, queued/running work, distinct tasks requiring intervention and actions accepted, modified or rejected. Latency measures successful database execution in milliseconds, excluding queue wait. Turnaround averages decided actions in seconds. Additional issue-bearing runs after the first are a recurrence indicator, not proof of an identical root cause. No measured time savings or profitability. No model calls, estimated or reported tokens or spend. If interpretation becomes necessary, reuse the assistant's validated model schemas, privacy filter, provider switch and atomic usage reservations under a separately approved data policy. Never transmit raw outputs or notes directly.

See [the worker runbook](WORKER_PRIVILEGES.md), [acceptance](LOCAL_ACCEPTANCE.md), [commercial rules](COMMERCIAL_ACCESS.md), [roadmap](AGENT_ROADMAP.md) and [independent launch gates](BATCH_89_RELEASE_MATRIX.md).

## Version 2 financial definitions

See [Finance and administration](FINANCE_AGENTS.md) for the eight additional services, their action allowlist and authorization matrix. The five operational services retain v1 semantics. The executive briefing may also include opt-in finance exceptions with source task, reporting period and revision. The finance scheduler coalesces scoped capture sequence, latest posting timestamp and relevant statement import changes. Policy and approval changes may require a manual refresh or scheduled run.

## Version 3 workforce definitions

[Workforce and HR](WORKFORCE_AGENTS.md) specifies the seven mandates, bounded evidence contracts and manual conversions. The owner controls policy. Finance and workforce staff use their existing departmental routes for explicitly shared work. Authorization is rechecked on every access.

| Version | Authorized reviewers | Eligible business changes |
| --- | --- | --- |
| v1 operations | Owner | Procurement draft only |
| v2 finance | Owner or explicitly shared source-authorized finance staff | Eligible journal drafts and reconciliation proposals as specified in FINANCE_AGENTS.md |
| v3 workforce | Owner or explicitly shared service-specific staff | Unpublished shift, correction request, internal assignment or preliminary pay calculation |

Each executive source must still be current and allowed. Executive counts describe distinct decisions. Findings from staffing, payroll and finance can overlap and must stay separate.

## Customer and revenue access

Use the [v4 authorization and conversion matrix](GUEST_AGENTS.md) for all eight services. Platform assignment confers no access to cases or feedback. A tenant mandate and each underlying module are checked again on run, report and review. Staff sharing is optional for reception, waiter, support and reputation. The other four reviews are owner-only. Level 3 decisions produce private work or documented eligibility review only. Keep public ordering and notice permissions separate.

Read the bounded issue count alongside the source period, currency, age, queue latency and processing latency. Cases count closures and time to completion. Marketing measures local suppression, duplicate destinations and approved drafts. Estimates count unpriced or missing requirements. Item evidence coverage counts complete and incomplete lines. These measures do not establish retention, satisfaction, delivery, revenue uplift or model performance.

## Batch 94 service entitlements

See the [commercial contract](SERVICE_MARKET.md). Earlier restrictions on payment-dependent sources still apply to evaluation, manual and trial agent mandates. The only exception is a bound sandbox service with matching verified fulfillment and dated module grants from that period. The service selection and owner policy are separate actions. An evaluation principal has no pass ID. A bound principal must clear the commercial eligibility check as well as all existing agent controls. Restrict the period or pause the mandate before attempting to clear a commercial binding.

A new period or replacement mandate cannot authorize earlier tasks. Quotas stop new admissions. They do not remove already admitted work or consume another unit during lease recovery. Delivery failures, decisions and approval records retain their normal evidence and reviewer requirements.

## Batch 95 integration boundary

The owner Integration Center is available within the existing agent desk on the isolated simulator. An active owner with an external service history can manage connections and review access status without Website. This exception confers no native permissions. An external service with level-one read access requires a live pass and a fresh, explicitly pinned snapshot. Hybrid stock additionally requires the original native modules. See [integration eligibility](INTEGRATIONS.md).

## Batch 96 specialist contract

The seven [native specialist services](SPECIALISTS.md) share existing leases and controls. Register access remains independent from execution. An assignment grants no authority to run an agent. Worker outputs are evidence, never physical clearance. Owner decisions revalidate the exact snapshot and the named reviewer. Retire stale work by rerunning with current inputs. See the [pilot indicators](SPECIALISTS.md#pilot-protocol) for interpretation limits.

## Batch 97

The [36-service inventory](BATCH_98_EVALUATION.md) and [completion register](COMPLETION.md) describe the current contracts. The agent role keeps its three entry points. Privileged synthetic connector work uses a separate identity.
