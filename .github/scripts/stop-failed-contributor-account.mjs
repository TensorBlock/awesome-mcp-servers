#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPOSITORY = "TensorBlock/awesome-mcp-servers";
const WORKFLOW = "contributor-account.yml";
const WORKFLOW_PATH = `.github/workflows/${WORKFLOW}`;
const ROOT = `repos/${REPOSITORY}/actions`;

export async function stopFailedContributorAccount({ event, api }) {
  const run = event?.workflow_run;
  if (event?.action !== "completed" || event.repository?.full_name !== REPOSITORY
      || run?.repository?.full_name !== REPOSITORY || run.path !== WORKFLOW_PATH
      || run.event !== "pull_request_target" || run.status !== "completed"
      || !Number.isSafeInteger(run.id) || run.id <= 0) {
    throw new Error("Expected a completed contributor-account run from the MCP repository.");
  }
  if (["success", "skipped"].includes(run.conclusion)) return { status: "unchanged" };
  if (!run.conclusion) throw new Error("The completed run has no conclusion.");

  // Stop future events first. Existing accounts and every other workflow are untouched.
  await api(`${ROOT}/workflows/${WORKFLOW}/disable`, "PUT");
  const workflow = await api(`${ROOT}/workflows/${WORKFLOW}`);
  if (workflow.state !== "disabled_manually") throw new Error("Could not verify that provisioning is disabled.");

  const pending = [];
  for (const status of ["queued", "in_progress", "waiting", "pending", "requested"]) {
    for (let page = 1; ; page++) {
      const result = await api(`${ROOT}/workflows/${WORKFLOW}/runs?status=${status}&per_page=100&page=${page}`);
      pending.push(...result.workflow_runs);
      if (result.workflow_runs.length < 100) break;
    }
  }
  let cancelRequested = 0;
  const unconfirmed = [];
  for (const active of new Map(pending.map(item => [item.id, item])).values()) {
    if (active.path !== WORKFLOW_PATH || active.event !== "pull_request_target"
        || !Number.isSafeInteger(active.id) || active.id <= 0 || active.status === "completed") continue;
    try {
      await api(`${ROOT}/runs/${active.id}/cancel`, "POST");
      cancelRequested++;
    } catch {
      // A run can finish between listing and cancellation; only that race is harmless.
      try {
        const current = await api(`${ROOT}/runs/${active.id}`);
        if (current.status !== "completed") unconfirmed.push(active.id);
      } catch {
        unconfirmed.push(active.id);
      }
    }
  }
  if (unconfirmed.length) {
    throw new Error(`Provisioning disabled; cancellation unconfirmed for runs: ${unconfirmed.join(", ")}`);
  }
  return { status: "stopped", failed_run: run.id, cancel_requested: cancelRequested };
}

async function main() {
  const result = await stopFailedContributorAccount({
    event: JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")),
    api: (path, method = "GET") => {
      try {
        const output = execFileSync("gh", ["api", "--method", method, path], {
          encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"],
        });
        return output.trim() ? JSON.parse(output) : null;
      } catch {
        throw new Error(`GitHub ${method} request failed while stopping account provisioning.`);
      }
    },
  });
  console.log(JSON.stringify(result));
  if (result.status === "stopped" && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `### Contributor account provisioning stopped\n\nFailed run: https://github.com/${REPOSITORY}/actions/runs/${result.failed_run}\n\nNew runs are disabled. Cancellation requested for ${result.cancel_requested} unfinished runs. Existing users and community workflows were not changed. Investigate before manually re-enabling.\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
