# Standalone services and data integration

## Boundaries

Native services retain their module contracts, owner mandates and original workflow permissions. Only version 1 of the curated read-only interfaces below is implemented. The runtime requires the isolated local simulator and its database marker. No live connections, secret entry, free text, arbitrary files, endpoints, outbound requests, provider scripts or remote writes are accepted. Every external conclusion is a synthetic review aid requiring human judgment. No agent is commercially qualified.

| Specialist | Summary contract | Review signal |
| --- | --- | --- |
| Inventory Manager | STOCK from inventory or a structured fixture | Count balances below minimum |
| Procurement | BUY from procurement or a structured fixture | Review overdue deliveries against pending counts |
| Operations | SALES from POS or a structured fixture | Investigate delayed orders |
| Financial Controller | BOOK from accounting or a structured fixture | Review approved balances with liabilities above assets |
| Reception | TABLES from reservations or a structured fixture | Review overcapacity or waiting demand |
| Workforce | COVER from workforce or a structured fixture | Review availability below required coverage |
| Menu Analyst | SALES | Identify products with gross below supplied cost |
| Executive | SALES | Review delay and below-cost signals in a sales briefing |

The last two accept the same two sources as Operations. These bounded checks do not establish financial health, forecast demand, compute full menu margins or optimize rosters. No external posting, purchasing, payroll, employment, stock movement, reservation, communication or mutation proposal is produced. All other services retain their native dependencies.

## Configuration

1. Use the isolated integration fixture. Apply migrations and roles on disposable clusters only. No control or connection is enrolled on migration.
2. A platform control operator with MFA enables the global, version and restaurant gates under Digital Workforce. The smallest daily job and per-snapshot limits apply per restaurant. A control revision invalidates earlier work even after reopening. Platform monitoring shows only operational status, event type, scope, aggregate counts and time.
3. Draft, review and publish a synthetic level-one external service in Packages. Use one of the supported definitions above. Hybrid is limited to Inventory Manager. Each mode has its own offer series. Existing offers without a connection manifest are native. A package pins exact service revisions and cannot include one role twice.
4. An external-only quote may omit all software lines. Every selected service must carry a verified external-only manifest and no included native software. The existing acceptance, owner enrollment, signed local checkout and fulfillment processes issue a period pass. A standalone account has no implicit Website or other module grant. Other selections retain full module validation. The next-period change flow checks the same rule.
5. The active restaurant owner selects the pass, installs a first-party definition, authorizes summary reads, queues a simulation and processes pages in Integration Center. Acquisition and permission are independent. Designate exactly one completed snapshot per specialist by linking and activating it. The owner can subsequently run or pause the specialist. A new pass, new source revision or new snapshot requires explicit linking and an updated coordination mandate.
6. The existing native General Manager can delegate to independently activated connected specialists using the same one-hop plan and current target revisions. Handoffs use aggregate facts, period, zone, source and snapshot identity only. Connected delegation supports current-day or mandate-scoped objectives only. Existing time-window warnings, supply conflict checks, cancellations, limits, review and evidence checks apply. The coordinator itself still requires native access.

## Data contract and recovery

See src/lib/integration-registry.js and src/lib/connector.js. The seven categories expose six versioned schemas. FILE exercises the same normalized contract using generated JSON Lines only. The local adapter issues signed pages of up to 16 records and 16 KiB, with a maximum of 256 records per complete snapshot. The verification key is ephemeral to the simulated exchange. No provider secret is stored. Events bind tenant, installation, provider, domain, schema, job, sequence, expected cursor, count, period, timestamp, currency and zone. Unexpected fields, instructions, alternate IDs, incompatible units and precision, duplicate keys, expired or incomplete pages fail closed. The local simulator models a known ordered identifier set. Live providers would need independent completeness proofs.

Every job records ingestion context and the observation instant for the restaurant-local day. Rows retain stable source identifiers, revision, observed and ingested times, product or supplier references where applicable and original unit when converted. Quantity uses integer grams or each. Kilograms convert by exactly 1000. Monetary input is bounded integer minor units in the tenant currency. No FX or estimated cost substitution is allowed. No raw provider message enters the database, logs, agent worker or model.

A transaction under the restaurant synchronization lock processes one page and advances its durable cursor. Repeating a committed cursor fails. A process interruption before commit leaves the prior checkpoint. Resume the next page from the desk. Retry delays start at one second and double. Three failed attempts or invalid input terminate the job. Cancel a blocked job before starting another. Suspensions and revocations clear current evidence and cancel pending work. Revocation is permanent, followed by optional retirement. Resume after suspension requires fresh authorization and synchronization. Evidence and audit history are retained until disposal. No live retention or erasure workflow is approved.

Only one installation can be authoritative per restaurant and domain. Suspend the existing source before authorizing a replacement. This clears the prior checkpoint and fences old evidence.

The delta fixture updates every fourth identifier against an exact same-day, same-size baseline. The provider reattests the entire fixed population, including unchanged rows. A partial job cannot replace an earlier valid snapshot. Only the newest complete revision is eligible within its local day and one hour of observation. Owner-triggered page processing uses the existing web application under its restricted role. There is no deployed polling worker.

## Reconciliation

An external specialist consults one pinned authoritative feed. Native records are never summed with an imported total. Hybrid inventory requires all original modules and compares the entire active SKU set, exact normalized balances and reorder levels. Missing, extra, duplicate or incompatible items block use. Owners review the mismatch and correct the source independently before resynchronizing. Imported data cannot update native stock. A conflict may be resolved only by a verified match. Live evidence is checked again on admission, worker execution, report display, delegation and acceptance.

## Future qualification

Before any provider trial, separately approve a named provider, legal basis, owner consent, narrow read scopes, revocation behavior, vault references, rotation, redirect binding, network egress policy, request limits, signature verification, replay windows and retention/deletion. Require independent per-provider source integrity tests, full and incremental reconciliation, recovery drills, accounting and privacy review and a least-privileged connector identity before adding asynchronous network work. Do not give a connector membership of the agent, billing, posting or general web roles. Live authorization and external connectivity remain disabled.

## Batch 96 source decision

The [seven specialist definitions](SPECIALISTS.md) require native evidence. None is in the external or hybrid replacement map. Stock and purchase summaries cannot establish recipe yield, lot provenance, cash or journal reconciliation. No existing provider supplies authorized maintenance, physical checks, obligations or meter intervals. Reject external variants even when the restaurant has a valid feed. Retain the eight standalone capabilities and isolated hybrid inventory comparison unchanged.

## Batch 97

In Integration Center authorize a schedule for an eligible installation, choose 5–10,080 minutes and 1–256 synthetic records within all gate ceilings. The local supervisor may invoke `node scripts/connectors.js` once per poll with an isolated loopback connector login in CONNECTOR_DATABASE_URL and COMMERCIAL_TEST_IPC set to isolated. Keep credentials outside source and logs. No cron service is installed. Default eight pages per invocation, maximum 32. Each claim reserves one tenant page for 30 seconds. A third lost lease requires review. Daily UTC admission counts tenant batches against the strictest applicable global, tenant and provider cap. Every fourth record changes on a compatible incremental run. Only the last complete snapshot can serve as the base. A new complete snapshot still needs owner linking.

Review status, due time, failures and attempts. Pause globally during an incident. Disable the schedule, verify owner session, gates, entitlement and source continuity, then reauthorize and reconcile a complete snapshot before relinking. A changed database OID or PostgreSQL restart invalidates the schedule fence. Restores must remain disconnected, with workers stopped, while an operator reviews all queued work. The marker and fence supplement quarantine. They cannot attest an arbitrary host or replace recovery procedures.
