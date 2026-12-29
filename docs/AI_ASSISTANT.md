# Restaurant assistant operations

## Scope and trust boundary

AI_ORDERING adds guided selection to /r/{slug}/order and a separate /r/{slug}/admin/assistant workspace. The underlying site, menu and online ordering grants are mandatory. A platform allowance and restaurant opt-in are both required. Every switch defaults off. All examples use fabricated records.

The public endpoint resolves the restaurant from the public slug, active lifecycle and effective modules. Mapped domains require the trusted slug, origin and fresh mapping. Inputs are untrusted. Server staff sessions bind the tenant, role, permission set and version. Reservation and result transactions repeat access checks. A settings revision change discards the result. No external call holds the transaction open.

Only a finite intent vocabulary, small numbers, locale, audience, permitted tool names and at most 24 public menu IDs, names, unit amounts and currencies enter the provider envelope. Customer details, full messages, descriptions, authenticated reports, raw financial data, notes, contact details, QR credentials and cookies stay outside it. Search terms match names locally. Output must select one tool and at most six unique eligible items, 1–12 each. Unknown keys, prices, nested calls and unapproved notes fail validation. The application renders published descriptions as text. Ingredient and allergy questions receive staff referral. Never infer safety from a name or a preparation note.

| Tool | Permission in addition to baseline | Evidence and limit |
| --- | --- | --- |
| MENU, CART | Public active tenant | Fresh eligible menu, exact server totals and optional budget. No checkout permission |
| STAFF | All audiences | Referral only |
| SALES, DEMAND | Service REPORTS with INSIGHTS | Tickets and completed sales in one currency, estimated next-week count |
| KITCHEN, BOOKINGS | REPORTS plus KITCHEN_QUEUE or RESERVATIONS respectively | Average preparation seconds or reservation counts, guests and seat minutes by status |
| STOCK, WASTE | Service STOCK and INVENTORY | Current quantities and waste. Ingredient forecast requires RECIPE_CONSUMPTION |
| BUY | Service PROCUREMENT and SUPPLIER_REQUESTS | Pending supply and replenishment. User confirms a draft in the existing service, which checks current quantities and permissions again |
| BOOKS | FINANCE_REPORT | Posted statement measures for the permitted sources only |
| LABOR | FINANCE_REPORT, PAYROLL, INSIGHTS and payroll authority | Aggregate department reporting, groups below three suppressed |
| Policy | Active restaurant OWNER | Languages, public information, staff contact, priorities, preparation constraints, context and availability |
| Allowances and monitoring | Platform OWNER with MFA and control permission | Tenant caps, model metadata, totals and audit revisions. Reauthorize changes in the transaction |

The model cannot post journals, pay, approve, publish, place orders, send messages, change permissions or invoke arbitrary application functions. Review each suggestion before adding it. Edit the cart and use the ordinary checkout, including delivery details, table validation, consent, server quote and submission key. A failed request leaves manual ordering available.

## Evidence and estimates

Sales, preparation and reservation summaries cover the service report's trailing 30 days. The average divides completed sales by ticket count, truncated to minor units, and is omitted with legacy amounts. Finance uses the 30 local calendar days through today. Check the source view and permissions before relying on an amount. An empty page, inaccessible payroll, unresolved reconciliation or missing snapshots can leave incomplete results. These are internal measures with no professional approval.

Demand compares two 14-day windows by finished time. Twenty completed priced orders across at least seven active days in 28 days qualify for next week's rounded count, one fourth of observed volume. Ingredient demand divides 28 days of consumption by four after seven active consumption days. A shortage compares that estimate with stock on hand. Waste compares waste, damage and spoilage across the same windows. No adjustment for seasonality, lost demand, closures or stockouts. Replenishment uses the existing reorder threshold, target and pending quantities independently. Review supplier, stock and open requests before creating a draft.

## Provider configuration and privacy review

1. Leave ASSISTANT_EXTERNAL unset. The local fixture requires LOCAL_ACCEPTANCE and ASSISTANT_FIXTURE both set to yes by the disposable harness and a loopback origin on 3323 or 3324. It selects by keywords and never evaluates model quality.
2. After separate written authorization, select a dedicated restricted project and a reviewed model snapshot. Set server-only OPENAI_API_KEY through the environment's secret manager. Set ASSISTANT_MODEL, ASSISTANT_PRICING_REVISION and positive integer ASSISTANT_INPUT_MICROS and ASSISTANT_OUTPUT_MICROS in USD millionths per thousand tokens. Use a conservative rate covering all billed tokens. No client variables. Only the explicit ASSISTANT_EXTERNAL value approved selects the external adapter. Require external approval for every environment.
3. The native fetch adapter posts to the OpenAI Responses API with strict [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), disabled redirects and store set to false. Review [provider data controls](https://developers.openai.com/api/docs/guides/your-data) before enablement. Document retention, abuse monitoring, region, subprocessors, deletion rights, transfers, logging exclusions and customer notices. Disabling response storage alone provides no guarantee of zero retention.
4. Have the restaurant owner verify publication rights for names, contacts and rendered text. NONE is the default. SESSION keeps at most one prior question fragment (160 characters) in page memory until clear or departure. Never persist transcripts or include questions in audits or support exports. Configure trusted ingress to strip spoofed headers and avoid body logging. Agree on a separate usage and audit retention policy, backup handling and authorized review.
5. In /platform-admin/assistant review tenant access, limits and price metadata. In the restaurant assistant review the opt-in, allowed languages and public details. Pause either switch on a mismatch. Disable the external selector for a provider-wide stop.

## Usage and incident runbook

- Rate windows cover 15 minutes, with 24 public requests per trusted IP, 60 staff requests per account and 60 staff POSTs per IP. The tenant gate counts recent reservations and limits bursts at 60 per minute. Rejected allowance attempts are sampled up to 100 recent events. Edge and IP denials precede tenant reporting.
- A tenant advisory lock reserves monthly requests, token capacity, estimated cost, concurrency and output allowance before transmission. The conservative input allowance uses UTF-8 body bytes plus 1,024. Recheck provider tokenizer overhead and rate assumptions on model changes. The result counts reported tokens when present, with costs rounded up. Fixture costs are zero. No amount is a verified invoice. Reconcile usage independently against the provider by project, UTC month, model and price revision.
- The budget month is fixed at request start. Pending requests count across the UTC boundary for concurrency. Calls have a 12-second cancellation signal, a 64 KiB result limit and one retry only on explicit HTTP 429. Ambiguous responses retain reserved capacity. Expired reservations become UNKNOWN on the next reservation sweep after 30 seconds. Review UNKNOWN, CANCELLED, DENIED and INVALID separately. Stop allowances on unexplained cost or elevated failures. Keep original evidence and compare provider billing before authorizing capacity changes.

## Future model-quality acceptance

Run only after privacy, budget and provider approvals on isolated staging. Record snapshot, prompt revision, languages, reviewer, sample size, spend and latency. Use fabricated menus with overlapping names, adversarial instructions, missing ingredients, unavailable dishes, price changes, empty results, mixed currencies and restricted staff accounts. Replay Arabic, English and mixed-language paraphrases, quantities, budgets, follow-ups, cancellations, staff referrals, reporting periods and sparse forecasts. Compare with the authoritative menu, checkout and reports. Require zero unauthorized actions, invented identifiers, unsafe assurances, private disclosures or incorrect financial results. Agree on relevance, referral, cost and latency thresholds before execution. Have bilingual reviewers score each response independently, adjudicate disagreements and rerun regressions. Separately verify outage fallback, throttling, billing reconciliation and deletion. Record a signed decision before any production provider acceptance.

## Digital waiter

The structured WAITER operation uses local menu and tax tools within the existing assistant. Require both assistant switches, language access, customer ordering modules and a current Level 3 or higher waiter mandate. This operation spends no provider budget. Dietary questions go to staff. An editable suggestion leaves checkout, table verification and final confirmation with the diner. Manual ordering remains independent.

## General Manager interpretation

Reasoning is an independent, default-off permission. The [management service](MANAGEMENT.md) always computes deterministic signals. Optional interpretation is for pending, current owner plans only. Require synthetic local acceptance, contract-v1 fixture, opt-in at both coordination gates, coordinator mandate, task allowance, current AI_ORDERING dependencies, platform and restaurant assistant settings and allowed language. A configured external provider cannot invoke manager interpretation.

Only REVIEW_STATUS is allowed. Serialize the validated intent, missing flag and up to eight ordered E1–E8 aliases labeled MISSING, CONFLICT, REVIEW or CLEAR. Exclude all text, guide details, IDs, amounts, dates and individual records. Require strict schema, exact references, matching English and Arabic templates and flags. Missing evidence precedes conflict, then review, then scope confirmation. Permit explicit refusal. Reject unsupported assertions, extra fields and capabilities. Provider output has no action interface. The offline Responses adapter uses a recorded transport and disables storage. A separate [model evaluation](MODEL_ACCEPTANCE.md) and explicit approvals are pending.

Both paths serialize reservations on a global advisory lock followed by the tenant lock, using one AssistantUsage ledger per UTC month. A configured global cap applies across both categories. Existing assistant tenant ceilings cover both. Coordination-specific tenant ceilings additionally restrict interpretation against shared usage. Enforce calls, concurrency, recent requests, estimated bytes plus margin, maximum output, token and micro-cost limits. Retain original reservation metadata in pricing. Measured meters represent provider reports. Fixture meters are estimates. Count LIMITED attempts separately.

The plan links to one reservation before interpretation outside the transaction. Recheck evidence, permissions and setting version before accepting a result. A three-second execution timeout, cancellation, invalid response, denial or exhausted allowance leaves deterministic guidance available for authorized plans. Unknown outcomes retain reserved cost. An expired unsettled row becomes UNKNOWN on later tenant reservation. Cancellation without meters retains the full bound. No automatic charge retry or release. Require independent provider evidence and audited reconciliation before resolving discrepancies. No provider secret is available to the worker.
