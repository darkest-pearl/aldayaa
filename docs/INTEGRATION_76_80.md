# Consolidated integration verification, Batches 76 to 80

Reviewed 20 December 2026 on the detached Windows checkout of `708d595d883344c9a0d3b8b715af7517063a4286`. The evidence commit on the review branch records this run. The GitHub PR checks cover the published tree. These results apply to disposable synthetic data only.

## Ancestry and review evidence

The main baseline was `b1bda89cd732425a55242e0603d2d7810c2fd182`. Each row was checked against its predecessor using Git ancestry, remote heads and the corresponding open PR base. Existing reviews and CI were inspected without rerunning each intermediate suite.

| PR | Reviewed SHA | Prior GitHub checks |
| --- | --- | --- |
| [#76](https://github.com/darkest-pearl/aldayaa/pull/76) | `b5a5f0b41019d126ed08ada2cd95c081c6374a5f` | [success](https://github.com/darkest-pearl/aldayaa/actions/runs/49823619375) |
| [#77](https://github.com/darkest-pearl/aldayaa/pull/77) | `b0f772a5a2e912b44fd25b3ac40ba23150044e99` | [success](https://github.com/darkest-pearl/aldayaa/actions/runs/49902501250) |
| [#78](https://github.com/darkest-pearl/aldayaa/pull/78) | `ec9aea018865e4f164a6506aef6b27fa5803674c` | [success](https://github.com/darkest-pearl/aldayaa/actions/runs/49973528614) |
| [#79](https://github.com/darkest-pearl/aldayaa/pull/79) | `fdb2b93881dc43f4b297d738cc1cf61647b46d13` | [success](https://github.com/darkest-pearl/aldayaa/actions/runs/50571957962) |

## Reproduction and findings

Use [the CI sequence](RELEASE_ACCEPTANCE_CRITERIA.md) with Node 24.24.0 and the locked install. The Windows run used PostgreSQL 18 tooling and Chromium. The first detached checkout exposed a source assertion sensitive to Windows newlines. The final reader normalizes CRLF before checking the same required ownership field. The corrected run reused the clean install with an unchanged lockfile.

- Prisma validation and generation succeeded. Preserve the six database-specific selective SET NULL constraints that Prisma warns about. Catalog checks inspect their two-column ownership and exact nullable targets in both fresh and upgraded databases and again after restoration. Do not regenerate this history with db push.
- 33 migrations, 44 models. Fresh SQL replay and a second upgrade path start in separate empty databases. The upgrade path adds an existing administrator and a paused tenant at the 25-migration boundary. Invalid ownership blocks enforcement, fixture evidence resolves it, and the old role acquires no platform groups. An existing module preference creates no grants. Review all real tenant mappings separately. A pre-80 revision retains its text and nullable reference.
- Production-mode build, 8 unit tests, 67 source check groups and manifest comparison passed. The generated inventory has 63 pages, 92 API paths and 151 exported HTTP handlers. Lint returned no errors and 33 warnings, down from 39. Remaining React effect warnings flag synchronous state changes in legacy loaders and client synchronization. Changing their fetch and reset timing needs focused regression coverage. No rule was weakened.
- All 36 integration tests passed and npm audit reported zero vulnerabilities. The integration runner covers an MFA owner, restricted operator invitations, fail-then-retry delivery, published content and package, sales review, approved quote, recipient exchange, agreement, onboarding collision and retry, first owner, failed activation rollback, racing trial activation, tenant sign-in, allowed and denied modules, cross-tenant denial, paused recovery and trial revocation. This uses HTTP, SQL assertions and focused browser journeys. No live dispatch or real money movement.
- Shared reads were exercised under a held shared lead lock. Acceptance and revocation race under the write lock. The suite covers stale revision and session rejection, duplicate acceptance, expiry, immutable snapshots, unauthorized role changes, tenant ownership and operational workflows. This is functional concurrency coverage. Capacity, queue latency, mailbox timing leakage, pool limits and production lock duration remain staging work.
- A custom-format dump was restored to a third empty database. The runner compares IDs in seven commercial and tenant tables, validates catalog constraints and confirms deletion of activation evidence fails. This proves the tested synthetic path only. No production recovery-time or recovery-point commitment was measured.

## Release recommendation

Keep all reviewed PR heads intact. Preserve all four deployment exclusions. Resolve the [release gates](RELEASE_ACCEPTANCE_CRITERIA.md) and recheck main ancestry before selecting a separately approved release candidate. Rehearse the exact ordered migrations, real-data reconciliation plan, role mapping, monitored cutover, rollback and a protected staging restore. Require fresh checks for every changed release tree. Use a separate consolidation branch after approval, preserve review links and migration order, and promote one reviewed artifact with outbound traffic disabled until sign-off. Defer paid access to the [Batch 81 settlement boundary](PAYMENT_INTEGRATION_81.md).
