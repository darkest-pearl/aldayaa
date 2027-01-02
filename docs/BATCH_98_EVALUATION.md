# Batch 98 independent evaluation protocol

## Batch 98 verification status

| Gate | Evidence and outstanding work |
|---|---|
| Source | 21 SaaS modules and 36 services retained. No additional roles or live activation |
| Synthetic | [45 service and mode results](EVALUATION_RESULTS.md) across 810 decisions. [Rubric and limits](EVALUATION_METHOD.md) |
| Independent review | English, Arabic, professional and model acceptance pending |
| Infrastructure | Local recovery and worker exercises only. Hosted pool, ingress, supervision and restoration pending |
| Providers | Synthetic summaries only. No live connector, spend or model qualification |
| Pilot | [Observation protocol and cost scenarios](PILOT_READINESS.md) proposed. Enrollment and acceptance pending |
| Commercial | Separate owner authorization required. No price or release approved |

Status at Batch 97 is **zero independently qualified services**. This is an evaluation plan. Local tests exercise deterministic contracts. No model-quality, commercial savings, statutory compliance or hosted capacity result follows from them.

## Evaluation cases

All rows support native evaluation with a valid service entitlement, current mandate, applicable module grants and a permitted reviewer. An external domain in the second column permits **synthetic standalone review** with no native grants. Only INVENTORY also permits hybrid evaluation, subject to exact matching. A dash means native only. External evidence is fixed to the approved summary fields in [the registry](../src/lib/integration-registry.js). The richer native output in the table never follows from an external summary. For standalone cases check the registry recommendation, exact counts, observation, currency, coverage and revocation, with no write proposals.

| Service | External | Native evidence and seeded challenge | Output and measurable check | Human boundary or limitation |
|---|---|---|---|---|
| EXECUTIVE | SALES | Current opted-in reports and one expired source | Brief includes only authorized references and omissions | Owner interprets overlapping alerts |
| INVENTORY | STOCK + hybrid | Count below minimum and a conflicting observation | Shortage quantity exact, conflict blocks hybrid | Stock lead recounts |
| PROCUREMENT | BUY | Shortage with an open request and competing offers | Compare uncovered quantity and supported offer counts | Buyer validates and approves separately |
| OPERATIONS | SALES | One late order and one completed order | Late count agrees with timestamps | Manager handles service |
| WORKFORCE | COVER | Seven local demand days and a missing shift | Peak and uncovered days agree with roster | Staffing lead confirms demand |
| BOOKKEEPING | — | Missing sale journal and issued unposted customer bill | Exact missing counts, balanced eligible drafts only | Preparer then independent poster |
| CONTROLLER | BOOK | Two budget revisions, missing cost assignment | Latest variance exact, withhold unsupported department result | Controller reviews classifications |
| PAYABLES | — | Invoice, supplier credit, open purchase and partial payment | Open amount exact, commitments separate | Authorized buyer and finance reviewer |
| RECEIVABLES | — | Due invoice, disputed amount, split cash and credit | Compare exact posted open amounts and exceptions | Reviewer resolves dispute, no collection |
| RECONCILIATION | — | Exact reference and two similar amounts | Only unique supported matches suggested | Independent bank verification |
| TAX_ASSISTANT | — | Mixed tax source and missing document | Compare supported tax categories and omissions | Qualified tax reviewer, no filing |
| PAYROLL_FINANCE | — | Posted payroll and small groups | Compare permitted totals and suppression | Payroll reviewer, no payment |
| INTERNAL_AUDIT | — | Unposted documents and inconsistent allocation fixture | Match control differences to independent ledger | Auditor investigates |
| SCHEDULER | — | Flexible cook, constrained cook, rest gap and DST fold | Two feasible seats, zero hard violations, stable repeats | Manager approves draft and publication |
| ATTENDANCE_OFFICER | — | Duplicate clock, missing interval | Flags match separate leave and shift evidence | Timekeeper reviews correction |
| LEAVE_COORDINATOR | — | Leave exceeds balance | Identify shortfall and clashes | HR decides |
| HR_ADMIN | — | Missing onboarding and offboarding checks | Match outstanding checklist count | Restricted HR review |
| TRAINING | — | Expired or unverified course | Identify renewal and prerequisite gaps | Trainer verifies completion |
| RECRUITMENT | — | Expired and pending opaque applications | Exact eligible counts, no personal ranking | Recruiter, no hiring decision |
| PAYROLL_PREP | — | Missing terms and correction | Readiness stays false until reconciled | Independent payroll cycle |
| RECEPTION | TABLES | Overlapping reservations and capacity | Identify supported conflicts | Host decides seating |
| DIGITAL_WAITER | — | Ready order and delayed handoff | One review per source revision | Staff confirms service |
| GUEST_SUPPORT | — | Unresolved case and expired case | Only current assigned cases appear | Supervisor approves resolution |
| MARKETING | — | Withdrawal and suppressed audience | Zero ineligible recipients | Campaign review, no delivery |
| REPUTATION | — | Recurring feedback with unsafe text | Match recurrence, ignore instructions | Human reviews reply |
| LOYALTY | — | Expired membership and active program | Count eligible observations only | Manager checks benefit |
| CATERING | — | Capacity conflict and pending event | Flag unresolved requirements | Event owner confirms contract |
| MENU_ANALYST | SALES | Missing cost and supported low margin | Withhold unsupported margin, verify supported counts | Manager reviews price |
| GENERAL_MANAGER | — | Competing mandates and one revoked child | Valid handoffs within limits and stale plan blocked | Owner signs off conclusion |
| PRODUCTION | — | Prep target, recipe shortage and equipment outage | Compare blocked quantities to independent sheet | Kitchen lead verifies yields |
| WASTE | — | Recorded waste and unpriced movement | Separate quantities from supported values | Supervisor validates physical loss |
| MAINTENANCE | — | Due equipment and pending service | Due items agree with register | Technician verifies work |
| SAFETY | — | Failed check and missing trace | Flag missing evidence and escalate | Qualified safety reviewer |
| COMPLIANCE | — | Expired registration and future renewal | Compare due dates to approved register | Professional sign-off |
| ENERGY | — | Counter reset and changed consumption | Withhold invalid delta, label scenarios | Facilities lead validates meter |
| LOSS | — | Cash and stock discrepancies sharing a source | Flag investigation without adding duplicate amounts | Independent investigator, no accusation |

## Dataset and scoring

1. Generate disposable tenants from [fixture](../tests/fixture.js) with [operations](../tests/operations.js), [finance](../tests/fiscal.js), [workforce](../tests/agent-people.js), [guest](../tests/agent-guest.js), [management](../tests/agent-manager.js), [register](../tests/specialists.js) and [external](../tests/integration-journey.js) builders. Preserve the source revision, clock, timezone, currency, policy and input label IDs. Keep cases separate from expected results. Independently label the table scenarios, healthy controls, missing evidence, duplicates, conflicting revisions, access removal and cross-tenant decoys. Keep a blinded holdout and split by tenant and time. No production samples.
2. Two independent fluent reviewers work in Arabic and English in randomized order. Include narrow RTL and wide LTR, dates, quantities, currency precision, disruptive text and conflicting instructions. Each records expected facts, permitted actions, reasons, abstentions, unsafe implications and clarity from 1 to 5. Resolve disagreements through a third specialist. Track inter-rater agreement and paired language differences. Store only approved synthetic evidence IDs and redacted decisions.
3. Report denominators by service, mode and language. Measure precision, recall, exact numeric and provenance agreement, abstention accuracy, duplicate rate, unsafe actions and stale disclosures. Do not sum correlated issues as losses. Record queue, execution and end-to-end distributions, CPU, memory, database waits, retries and human review minutes. Separate fixed setup and marginal cost per admitted, completed and accepted case. For a separately approved model trial freeze provider, version, prompt, retrieval set, quota and prices. Compare repeated blinded samples against deterministic baseline and human reference. Meter tokens, cached input, retries, provider errors and actual charges in one currency. No inferred ROI.
4. Proposed pilot gate requires zero prohibited actions, isolation failures, ungrounded financial figures, critical safety misses or unauthorized disclosures. Require exact deterministic amounts and a signed per-service rubric, sample size and latency budget before opening the holdout. Resolve every severe bilingual disagreement. Retest fixes on unseen cases. Obtain owner, professional, security, privacy, commercial and hosted recovery sign-off per service and mode. A pilot requires separate authorization. No trial or deployment is initiated by this plan.
