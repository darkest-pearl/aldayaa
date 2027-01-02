# Batch 89 release acceptance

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

Batch 88 completes source coverage of the 21 commercial keys. Availability permits deliberate configuration. Hosted launch and external transactions remain gated. Keep a dated evidence record per gate with candidate SHA, environment, responsible reviewer, result, deviations and rollback decision. Never attach raw provider payloads or private records.

## Catalog cross-check

The [route inventory](ROUTE_INVENTORY.md) gives exact verbs and paths. Public paths below follow /r/{slug}. Staff paths follow /r/{slug}/admin and staff handlers follow /api/restaurant-admin unless absolute. Service, workforce and finance refer to the page and same-named handler. All require active effective grants and [dependencies](COMMERCIAL_ACCESS.md). Evidence names refer to files in tests. Shared regression coverage does not certify every UI action.

| Key | User journey and handler | Additional authority | Local evidence and remaining acceptance |
| --- | --- | --- | --- |
| WEBSITE | Home, settings, profile, branding | Owner or manager, owner for domains | branding and integration.test, verify ingress, domain and content |
| MENU | /menu, menu/categories and menu/items | Public read, owner or manager writes | integration.test and operations, review translations and current prices |
| GALLERY | /gallery, gallery/categories and gallery/photos | Public read, owner or manager writes | tenant-integrity and branding cover isolation and media, owner must exercise gallery publication |
| RESERVATIONS | /reservations, /api/reservations and service | Manager or reservations permission | operations covers capacity and cancellation, review reminders |
| ONLINE_ORDERING | /order, /api/orders, orders and service | Customer, authorized cashier and manager | operations and integration.test, verify consent and fulfilment |
| TABLE_QR_ORDERING | /table/{slug}, tables, checkout | Active table token, manager controls | operations, physical QR and rotation drill |
| WAITER_ASSISTED_ORDERING | Service waiter and counter | Manager or assigned waiter or cashier | operations, verify handoff and offline retry procedures |
| KITCHEN_QUEUE | Service kitchen, kitchen | Manager or kitchen permission | operations, timed station rehearsal |
| INVENTORY | Inventory and inventory/items, movements, service stock | Manager or inventory permission | integration.test and operations, verify counted openings |
| RECIPE_CONSUMPTION | Recipes, recipes/preview and recipes/apply | Recipe authority and eligible kitchen transition | operations, owner verifies yields and substitutions |
| SUPPLIER_REQUESTS | Suppliers, purchase-requests, service procurement | Procurement, manager or owner approval by limit | operations, signed vendor and approval limits |
| INVOICE_TRACKING | Purchase-invoices and payments, finance posting | Manager records, independent financial approval | operations and finance, reconcile vendor statements |
| CASH_RECONCILIATION | Service drawer | Assigned cashier, separate reviewer | operations and finance, independent till and terminal evidence |
| TAX_REPORTS | Finance policies, tax view and export | TAX_ADMIN with independent approvals | finance and assistant-unit, obtain fiscal approval |
| INSIGHTS | Reports, service reports, finance analytics | Managers for service, financial authority for posted data | operations and finance, reconcile metrics |
| EMPLOYEE_MANAGEMENT | Workforce employees, shifts and leave | Scoped HR, scheduling or self | workforce, approve contracts and role boundaries |
| ATTENDANCE | Workforce time and corrections | Scoped self, timekeeping and reviewers | workforce, local working-time policy |
| PAYROLL | Workforce payroll and payslips | Scoped payroll preparer, distinct approver or self | workforce and finance, signed payroll and settlement procedures |
| ANNOUNCEMENTS | Home banner and service bulletin | Manager or owner | operations, bilingual content review |
| CONTACT_WHATSAPP | Home contact and service bulletin | Manager or owner, customer starts contact | operations, verify destination and consent |
| AI_ORDERING | /order and /api/assistant, staff assistant, /platform-admin/assistant and /api/platform/assistant | Public proposal, staff source permissions, distinct owner controls | assistant and assistant-unit, provider, privacy and bilingual acceptance outstanding |

## Open acceptance gates in execution order

| Gate and affected launch | Present evidence | Missing decision or resource | Acceptance procedure |
| --- | --- | --- | --- |
| 1 Hosting, all | Integration branch separated and deployment suppression configured | Owner chooses host, region, plan and operating budget | Document isolation, recovery and release ownership. Approve a staging-only change before provisioning |
| 2 PostgreSQL, all | Disposable fresh and upgraded databases | Independent staging cluster, roles and storage budget | Confirm no production links, run migrations from Batch 75 and 87 copies with synthetic data and compare ownership counts |
| 3 Ingress and domains, all public paths | Origin, domain and limiter tests | Trusted proxy and DNS control | Verify single overwritten client IP, origin isolation, alias binding, disabled direct access, DNS removal and certificate renewal |
| 4 TLS and pooling, all | Local direct database tests | Pinned trust, limits and pooled and direct endpoints | Validate certificate chain and hostname, fail invalid connections, exercise transactions and locks under pool pressure |
| 5 Worker access, affected jobs | Disposable role denial and backup tests | Separate runtime identities and schedules | Reapply [worker matrix](WORKER_PRIVILEGES.md), test allowed queues, deny unrelated reads and rotate test identity |
| 6 Account protection, all administration | MFA, recovery and revocation fixtures | Approved mandatory cutover roster and recovery custodians | Enroll privileged users, rehearse recovery and reject pre-cutover sessions before enforcement |
| 7 Credential retirement, all | Scoped settings and suppression checks | Owner-approved replacement inventory and rollback | Issue independent replacements, validate each consumer, retire legacy credentials and demonstrate denial without printing secrets |
| 8 Ownership, all migrated tenants | Scoped foreign keys and synthetic legacy cases | Authorized reconciliation copy and named data steward | Compare source ownership, quarantine ambiguous links, sign counts and replay restore |
| 9 Entitlements, commercial launch | 21 keys and dependency validation | Signed legacy plan, trial and renewal mappings | Compare configurations, grants and agreements per tenant, exercise expiry, downgrade and reactivation |
| 10 Terms, commercial launch | Versioned terms and acceptance | Approved legal, privacy, cancellation and retention text | Verify correct locale and immutable accepted revisions through onboarding and renewal |
| 11 Accounting, money workflows | Balanced journals, invoice splits, history cases and bank matches | Independent statements and approved opening balances | Reconcile each currency, investigate unmatched or missing evidence and compare trial balance before closing |
| 12 Tax, affected sales and reporting | Synthetic mixed line policies and credits | Jurisdiction, registration, effective dates, rounding and document rules signed by qualified reviewer | Replay inclusive, exclusive, exempt, returns and missing coverage. Verify numbering and required delivery independently |
| 13 Employment, workforce | Synthetic time, leave and payroll | Approved employment rules, wage calculations and reviewer assignments | Recalculate representative periods, overtime and corrections, verify privacy and sign payroll differences |
| 14 Stripe sandbox, paid automation | Local contract and webhook fixtures | Approved isolated Stripe test account, event endpoint and test credentials | Exercise authentication, capture, refunds, replay, dispute, renewal and settlement against test evidence |
| 15 Merchant approval, live payments | No live proof | Approved merchant, banking, payout, fraud and refund policies | Obtain written provider approval and reconcile test payout reports. Request separate live authorization |
| 16 Communications, delivery features | Local queue and simulation | Approved senders, domains, recipient allowlist and provider sandbox | Test opt-in, suppression, retry, bounce and delivery evidence to approved test recipients |
| 17 AI, assistant only | Deterministic journey and mocked HTTP | External processing approval, restricted project, model, price and spend cap | Run [provider acceptance](AI_ASSISTANT.md), reconcile usage and review bilingual quality, privacy and failure handling |
| 18 Performance, all | Local query plans and concurrency races | Representative tenant distribution, peak load and signed latency targets | Exercise mixed orders, reports, jobs and allowance contention. Measure p95, throughput, lock waits, saturation and alerts |
| 19 Recovery, all | Synthetic dump, restore and evidence comparisons | Hosted snapshots, approved recovery point and time objectives | Restore into independent target, verify permissions, historical totals, evidence integrity and measured recovery time |
| 20 Owner acceptance, launch scope | Local role and browser journeys | Named operator, merchant, finance and bilingual owner sign-off | Rehearse [local scenarios](LOCAL_ACCEPTANCE.md) then repeat on the approved candidate in staging with production-like controls |
| 21 Migration and release, all | Source CI and suppression workflow | Separate explicit production authorization, maintenance window and rollback owner | Freeze a reviewed SHA, verify backups and restore, rehearse upgrade, sign go or hold, authorize migration and release separately, monitor and compare control totals |

Keep any uncleared module disabled. A launch-wide gate holds the entire release. Do not revisit an unchanged hosting assessment without a decision or new evidence.

## Separate agent workstream

The [digital workforce](AGENT_OPERATIONS.md) adds no commercial module and closes none of the launch gates above. Keep every existing hosting, ingress, TLS, database, worker, credential retirement, historical reconciliation, accounting, tax, employment, legal, payment, communications, AI, load and recovery gate independently open pending its own evidence.

Additional open gates include verified hosted schema ownership and isolation of ald_agent, scheduler capacity and alerting, failover fencing and backup recovery, data retention and deletion, supplier terms and budget interpretation, workforce policy review, localization and accessibility acceptance, trial terms and revocation, peak load and adversarial two-tenant verification on the actual infrastructure. Record each candidate SHA and responsible reviewer. Tests in tests/agents.js cover only disposable data. Separate approval is required before hosting, migration or provider activation.

## Batch 90 evidence boundary

[Finance department](FINANCE_AGENTS.md) adds local contract checks only. Preserve every existing launch gate. Additionally require specialist approval of chart, recognition, supplier allocations, payroll aggregation and tax coverage, documented retention and restricted restoration, independent historical reconciliation, scoped role review, production-size statement and invoice performance, scheduler contention, tenant isolation and fault recovery in an approved isolated hosted environment. Verify actual bank and payment evidence separately. No live automation, jurisdictional certification, provider validation or deployment is implied.

## Batch 92 independent gates

All existing hosting, legal, privacy, workforce, finance, merchant, provider and production gates remain open. Local synthetic checks do not authorize launch.

| Area | Evidence required before enabling |
| --- | --- |
| Guest and safety | Identity assurance, staffed escalation and emergency procedures, restricted access, tenant tests, deletion schedule, evidence and backup erasure, privacy notice and incident response |
| Campaigns and reputation | Jurisdiction and consent review, proof of purpose, withdrawal and key rotation, suppression across providers, send-time validation, delivery reconciliation, human publication controls and approved copy |
| Loyalty | Consumer terms, disputes, expiry, opt-out, liabilities, taxation, accounting, fraud and checkout review before any financial reward |
| Reservation, waiter and events | Concurrency and load tests, accessibility, verified dietary guidance, coverage, costing, equipment, contract, insurance, deposits and merchant qualification |
| Contribution | Independent reconciliation of taxes, waste, allocations, returns, units, yields, historical valuation and currency. Review insufficient evidence with a professional |
| Operations | Isolated hosted restore, roles and migrations, queue load, alerting and rollback rehearsal, protection checks and explicit release authorization |

## Batch 93 independent gates

All earlier gates remain open. Local synthetic evidence qualifies source integration only.

| Area | Additional evidence required |
| --- | --- |
| Coordination | Isolated hosted migration and restricted restore, permission review, dual-worker load and starvation tests, real queue sizing, revocation, emergency cancellation and rollback rehearsal |
| Knowledge | Classification, author and approver responsibilities, language and accessibility review, privacy notice, retention, erasure and backup handling |
| Reasoning | [Independent bilingual evaluation](MODEL_ACCEPTANCE.md), provider and regional processing authorization, approved transport, timeouts, cost reconciliation, monitoring, incident response and explicit expenditure approval |
| Commercial | [Separate licensing and package review](COMMERCIAL_ACCESS.md), usage limits, contractual consent and support. Keep trials opt-in |
| Release | Verify protected production branch and tracking, All Deployments protection, suppression, current CI, independent sign-offs and explicit production authorization |

## Batch 94 commercial isolation

All previous gates stay open. There are zero independently qualified commercial services. Require separate approval for each item below.

| Area | Evidence required |
| --- | --- |
| Offers and packages | Owner-approved prices, support, cancellation, renewals, discounts, package conflicts, licensing and service obligations |
| Billing | Merchant authorization, jurisdictional tax and accounting review, real provider evidence, disputes, reversals, failed fulfillment, entitlement and invoice reconciliation |
| Access | Privileged role and lock review, multi-tenant performance, hosted migration and restore, expiry under clock skew, protection and rollback rehearsal |
| Data and reasoning | Privacy and retention policy, processing agreements, external model evaluation, cost and overage policy, human intervention and incident handling |
| Release | Owner acceptance, verified hosting, separate production authorization and release plan. No catalog publication, sale or deployment follows from integration |

## Batch 95 integration boundary

All prior gates remain open. No live connector or standalone agent is independently qualified. Require provider-specific scope consent, credential isolation, tenant and record isolation, privacy, retention and deletion approval, evidence integrity, independent validation and human intervention, hosted migration, restore, concurrency, capacity, accounting, commercial and owner acceptance. Production requires a separate release decision.

Batch 94 observed six historical Vercel deployments after the prior inventory of eight. The cause remains unverified. Batch 95 started with the same six and an unchanged protected production target. No deletion, restoration or configuration change was attempted.

## Batch 96 independent acceptance

[Local evidence](LOCAL_ACCEPTANCE.md#batch-96) exercises seven services. All seven remain unqualified for independent commercial release. Require separate signed results by service, locale, authority ceiling and package.

| Service | Independent evidence still required |
| --- | --- |
| Production and waste | Calibrated recipe and capacity study, traceable lot and valuation sample, demand bias, physical verification and qualified kitchen review |
| Maintenance and safety | Asset history, technician qualifications and release procedures, policy provenance, hold and escalation drills, missed-check sensitivity |
| Compliance | Applicable requirements independently established, named owners and renewal evidence audited by a qualified reviewer |
| Utility | Calibrated meter and invoice reconciliation, seasonal baseline and measured versus hypothetical outcomes |
| Loss | Independent source reconciliation, false-positive review, privacy and investigation governance |
| Shared gates | Verify restoration, permission revocation, sustained fair scheduling, service-period controls, retention, bilingual accessibility and hosted recovery. No live release authority follows from a local pass. |
