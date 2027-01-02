# Integrating a batch

Follow [the repository workflow](../AGENTS.md). Fetch origin, fast-forward main, check for a clean worktree and create a dedicated branch from origin/main. Finish the cohesive scope, update its runbooks and test the full diff. Stacking requires a specific dependency.

Use the Node version in .nvmrc. Install with npm ci. Follow .github/workflows/ci.yml for Prisma validation and generation, lint, unit tests, production build, smoke checks, generated route comparison, the [offline evaluation](EVALUATION_METHOD.md) with npm run evaluate, PostgreSQL and Chromium integration, and dependency audit. Use the disconnected CI build URL. Keep test databases and credentials disposable. Check git diff --check and review every changed file, including SQL and generated documentation.

Push and open a ready PR against main. Check review threads, CI and approval requirements again after changes. Resolve findings and use the approved exact head with normal merge ancestry. Fetch again, fast-forward local main and compare git rev-parse HEAD, git rev-parse origin/main and git ls-remote origin refs/heads/main. Confirm the merged PR, clean status and unchanged Vercel deployment before beginning the next batch.

## Release isolation

The linked project tracks production. Preview deployments are disabled at project level. Verify the current deployment identity, Git tracking, preview suppression, protection and the production Git SHA before and after integration. Stop on drift. Production branch updates may automatically publish a release. Leave that branch untouched throughout development. Never promote deployments, run production migrations or seed, enable integrations or rotate credentials automatically. Follow the [release runbook](DEPLOYMENT_RUNBOOK.md) only under separate authorization.

## Batch 83 validation

Use the [Windows owner rehearsal](LOCAL_ACCEPTANCE.md) for a private interactive instance. CI runs `node scripts/acceptance.js --check` after the PostgreSQL and browser suite. Reserve loopback 3323 for the automated check. Default, -Alternate and -Workforce owner rehearsals use 3320, 3321 and 3322 in separate directories. [Operational gates](READINESS_83.md) track the remaining external work. Keep fixtures isolated. A hosted trial requires a separate database, new credentials and approval.

## Agent operations

Review the [architecture decision](AGENT_OPERATIONS.md) with every policy or queue change. Run the [isolated rehearsal](LOCAL_ACCEPTANCE.md) including tests/agents.js and the [role checks](WORKER_PRIVILEGES.md) before integration. Release qualification remains independent.
