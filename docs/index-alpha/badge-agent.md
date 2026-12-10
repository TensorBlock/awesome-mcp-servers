# Badge PR agent

Accepted catalog PRs trigger the independent Lagrange `mcp-badge-pr` agent.
Merging into `main` is the trigger: no deployment, Profile availability, Claim,
login or additional opt-in is required. The target maintainer reviews and decides
whether to merge the external README Badge PR.

## Operation

- `.github/workflows/badge-pr.yml` reads main push commits and their merged PRs.
- The dispatcher excludes description-only edits, moves and deletions. The agent
  independently verifies genuinely new entries, source repo and README placement.
- Only `{ "catalog_pr": NUMBER }` is sent to the agent-scoped webhook. No PR body,
  contributor token, README text or arbitrary instructions are forwarded.
- The agent checks existing badges and prior PRs in all states. Rejected/closed
  proposals are not reopened or resubmitted. Only the selected README is changed.
- A successful dispatch means Lagrange accepted the task, not that an external
  PR has been created. Inspect the agent run for submitted/skipped/blocked results.
- No history is backfilled. Manual workflow dispatch accepts one merged catalog
  PR number for a retry; first inspect Lagrange after an unconfirmed delivery.

## Configuration

`MCP_BADGE_PR_WEBHOOK_URL` is a repository secret containing the dedicated Lagrange
webhook URL. Treat it as a credential; never put it in source code or public logs.
The agent uses the GitHub credential already configured in Lagrange, not the
catalog workflow's read-only token. No extra GitHub App permissions are needed.

Pause by disabling the `MCP Badge PR` workflow and the `mcp-badge-pr-merged`
Lagrange trigger. This does not affect review, account provisioning or deployment.
Review/cancel any already-running Badge tasks separately.

GitHub does not emit downstream push workflows for changes made with its built-in
`GITHUB_TOKEN`; merge via the existing Lagrange user credential, a GitHub App or a
human account. Test dispatch rules with:

```sh
node --test .github/scripts/dispatch-badge-pr.test.mjs .github/scripts/comment-merged-pr.test.mjs
```
