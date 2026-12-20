# Development and release workflow

## Complete each feature or cohesive batch

1. Fetch origin. Start from the latest origin/main with a clean worktree.
2. Create one dedicated feature branch. Use a stacked branch only for a specific technical dependency.
3. Implement the complete scope and update affected documentation.
4. Run appropriate unit, integration, browser, security, migration and production build checks. Use synthetic identities and isolated databases.
5. Review the complete diff against origin/main, including generated files and migrations.
6. Commit and push without rewriting reviewed history.
7. Open a pull request against main. Mark it ready when complete.
8. Inspect comments, resolve findings, verify CI on the resulting candidate and obtain required approvals.
9. Merge the approved head into origin/main with a merge commit. Never bypass branch protections or merge failing or unreviewed code.
10. Fetch origin, switch to main and fast-forward only.
11. Verify local main, origin/main and the remote branch have the same SHA and the PR is merged.
12. Confirm a clean worktree and verify no unexpected deployment occurred.
13. Begin the next batch only after verification. A pushed branch or draft PR alone leaves the batch incomplete.

## Production boundary

Main integrates source. The production branch controls releases. Verify project-level preview suppression, production tracking and All Deployments protection before publishing. Stop if those controls drift. Preserve deployment suppression in the repository.

Production releases require separate explicit authorization. Never automatically advance production, promote a deployment, apply production migrations, seed production, enable live integrations or rotate production credentials. Keep all credentials and raw provider payloads out of chat, logs, reviews and source control.

See [development procedures](docs/DEVELOPMENT.md) and the [deployment runbook](docs/DEPLOYMENT_RUNBOOK.md).
