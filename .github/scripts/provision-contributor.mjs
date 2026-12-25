#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { intakeIssueNumber } from "./contribution.mjs";
import { routeIssue } from "./triage-issue.mjs";

const REPOSITORY = "TensorBlock/awesome-mcp-servers";
const ENDPOINTS = new Set([
  "https://api.forge.tensorblock.co/v1/webhooks/mcp-index",
  "https://staging-api.forge.tensorblock.co/v1/webhooks/mcp-index",
]);

export async function provisionContributor({ enabled = false, event, endpoint, secret, githubToken, fetcher = fetch }) {
  if (!enabled) return { status: "disabled" };
  const pr = event?.pull_request;
  if (event?.action !== "opened" || event.repository?.full_name !== REPOSITORY
      || pr?.base?.repo?.full_name !== REPOSITORY
      || !Number.isSafeInteger(pr.number) || pr.number <= 0 || event.number !== pr.number) {
    throw new Error("Expected a PR-opened event for the MCP repository.");
  }
  let author = pr.user;
  const ref = pr.head?.ref ?? "";
  if (pr.head?.repo?.full_name === REPOSITORY && /^(?:mcp\/[^/]+-issue-|codex\/intake-issue-)/.test(ref)) {
    const number = intakeIssueNumber(pr, REPOSITORY);
    const skip = { pull_request: pr.number, status: "skipped_source" };
    if (!number || ref.startsWith("mcp/claim-profile-issue-")) return skip;
    // A source lookup failure must not trip the global account kill switch for direct PRs.
    let issue;
    try {
      const response = await fetcher(`https://api.github.com/repos/${REPOSITORY}/issues/${number}`, {
        headers: { Authorization: `Bearer ${githubToken}` },
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
      if ([301, 302, 404, 410].includes(response.status)) return skip;
      if (response.status === 401 || (response.status === 403 &&
          response.headers?.get("x-ratelimit-remaining") !== "0" && !response.headers?.has("retry-after"))) {
        console.warn("::warning::Contributor lookup denied. Check Issues read access before rerunning.");
        return { pull_request: pr.number, status: "source_access_denied" };
      }
      if (!response.ok) throw new Error("Source lookup failed");
      issue = await response.json();
    } catch {
      console.warn("::warning::Issue lookup unavailable; rerun this account job after recovery.");
      return { pull_request: pr.number, status: "source_unavailable" };
    }
    if (issue?.number !== number || issue.pull_request || issue.repository_url !== `https://api.github.com/repos/${REPOSITORY}`) return skip;
    const route = routeIssue(issue)?.id;
    if (route && !["metadata", "server-submission"].includes(route)) return skip;
    if (!route && ref.startsWith("codex/") && !/^\[Server Submission\]/i.test(issue.title ?? "")) return skip;
    author = issue.user;
  }
  if (author?.type !== "User" || author.id === 10137) {
    return { pull_request: pr.number, status: "skipped_non_human" };
  }
  if (!Number.isSafeInteger(author.id) || author.id <= 0) throw new Error("Missing numeric GitHub author ID.");
  if (!ENDPOINTS.has(endpoint)) throw new Error("Unexpected account provisioning endpoint.");
  if (typeof secret !== "string" || secret.length < 32 || !/^[\x00-\x7F]+$/.test(secret)) {
    throw new Error("A dedicated account provisioning credential is required.");
  }
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ github_user_id: author.id, pull_request: pr.number }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Account provisioning failed (HTTP ${response.status}).`);
  // Public Actions logs never expose account IDs or whether the user already existed.
  return { pull_request: pr.number, status: "processed" };
}

async function main() {
  const enabled = process.env.MCP_ACCOUNTS_ENABLED === "true";
  const result = await provisionContributor({
    enabled,
    event: enabled ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")) : undefined,
    endpoint: process.env.MCP_ACCOUNT_PROVISIONING_URL,
    githubToken: process.env.GITHUB_TOKEN,
    secret: process.env.MCP_ACCOUNT_PROVISIONING_SECRET,
  });
  console.log(JSON.stringify(result));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
