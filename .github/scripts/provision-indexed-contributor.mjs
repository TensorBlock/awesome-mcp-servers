#!/usr/bin/env node

import { fileURLToPath } from "node:url";
import { extractAddedCatalogEntries, slugFromUrl } from "./comment-merged-pr.mjs";

const REPOSITORY = "TensorBlock/awesome-mcp-servers";
const GITHUB_API = `https://api.github.com/repos/${REPOSITORY}`;

export function pilotPullRequests(value = "") {
  if (!value.trim()) return [];
  const numbers = value.split(",").map((part) => {
    if (!/^[1-9][0-9]*$/.test(part.trim())) throw new Error("Pilot PRs must be comma-separated positive integers.");
    const number = Number(part);
    if (!Number.isSafeInteger(number)) throw new Error("Invalid pilot PR number.");
    return number;
  });
  const unique = [...new Set(numbers)];
  if (unique.length > 10) throw new Error("This pilot supports at most 10 PRs.");
  return unique;
}

function humanId(user) {
  return user?.type === "User" && Number.isSafeInteger(user.id) && user.id > 0 && user.id !== 10137 ? user.id : null;
}

export function publicResults(results) {
  return results.map(({ pull_request, status }) => ({ pull_request, status: status === "skipped_non_human" ? status : "processed" }));
}

export async function contributorId(pr, github) {
  // Our issue-to-PR automation submits on behalf of the issue author.
  const issueBranch = pr.head?.repo?.full_name === REPOSITORY
    && pr.head?.ref?.match(/^mcp\/add-server-issue-([1-9][0-9]*)$/);
  if (issueBranch) {
    const number = Number(issueBranch[1]);
    const issue = await github(`/issues/${number}`);
    if (issue.pull_request || issue.number !== number) throw new Error("Invalid source issue.");
    return humanId(issue.user);
  }
  return humanId(pr.user);
}

export async function provisionPilot({ numbers, expectedSha, github, registry, provision }) {
  if (!numbers.length) return [];
  if (!/^[a-f0-9]{40}$/.test(expectedSha ?? "")) throw new Error("A deployed commit SHA is required.");
  const health = await registry("/health");
  if (health.build?.commitSha !== expectedSha) throw new Error("Registry has not deployed this commit.");

  const results = [];
  for (const number of numbers) {
    const pr = await github(`/pulls/${number}`);
    if (!pr.merged || pr.base?.ref !== "main" || pr.base?.repo?.full_name !== REPOSITORY) {
      throw new Error(`PR #${number} is not merged into the catalog main branch.`);
    }
    if (!/^[a-f0-9]{40}$/.test(pr.merge_commit_sha ?? "")) throw new Error(`PR #${number} has no merge commit.`);
    const comparison = await github(`/compare/${pr.merge_commit_sha}...${expectedSha}`);
    if (!["ahead", "identical"].includes(comparison.status)) {
      throw new Error(`PR #${number} is not included in the deployed commit.`);
    }
    const githubUserId = await contributorId(pr, github);
    if (!githubUserId) {
      results.push({ pull_request: number, status: "skipped_non_human" });
      continue;
    }
    const files = [];
    for (let page = 1; page <= 30; page++) {
      const batch = await github(`/pulls/${number}/files?per_page=100&page=${page}`);
      files.push(...batch);
      if (batch.length < 100) break;
    }
    if (files.length !== pr.changed_files) throw new Error(`Incomplete file list for PR #${number}.`);
    const categoryFiles = files.filter((file) => /^docs\/[^/]+\.md$/.test(file.filename));
    if (categoryFiles.some((file) => file.additions > 0 && !file.patch)) {
      throw new Error(`Missing category diff for PR #${number}.`);
    }
    const entries = extractAddedCatalogEntries(categoryFiles);
    let indexedEntry;
    for (const entry of entries) {
      const profile = await registry(`/v1/servers/${encodeURIComponent(entry.id)}`);
      if (profile?.id === entry.id && slugFromUrl(profile.links.primary) === entry.id) {
        indexedEntry = entry;
        break;
      }
    }
    if (!indexedEntry) throw new Error(`No indexed category entry found for PR #${number}.`);
    const account = await provision({
      github_user_id: githubUserId,
      pull_request: number,
      profile_id: indexedEntry.id,
    });
    results.push({ pull_request: number, ...account });
  }
  return results;
}

async function main() {
  const numbers = pilotPullRequests(process.env.MCP_ACCOUNT_PILOT_PRS);
  if (!numbers.length) {
    console.log("Pending-account pilot is disabled.");
    return;
  }
  if (process.env.GITHUB_REPOSITORY !== REPOSITORY) throw new Error("Unexpected repository.");
  const endpoint = new URL(process.env.MCP_ACCOUNT_PROVISIONING_URL);
  const allowedEndpoints = ["https://api.forge.tensorblock.co/v1/webhooks/mcp-index", "https://staging-api.forge.tensorblock.co/v1/webhooks/mcp-index"];
  if (!allowedEndpoints.includes(endpoint.href)) throw new Error("Unexpected account provisioning endpoint.");
  const token = process.env.MCP_ACCOUNT_PROVISIONING_SECRET;
  if (!token || !process.env.GITHUB_TOKEN) throw new Error("Provisioning and GitHub credentials are required.");
  const registryBase = "https://mcp-index.tensorblock.co";
  const json = async (url, options = {}, allowMissing = false) => {
    const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15000) });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`Request failed (${response.status}) at ${new URL(url).pathname}.`);
    return response.json();
  };
  const results = await provisionPilot({
    numbers,
    expectedSha: process.env.GITHUB_SHA,
    github: (path) => json(`${GITHUB_API}${path}`, { headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    } }),
    registry: (path) => json(`${registryBase}${path}`, {}, true),
    provision: (body) => json(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  console.log(JSON.stringify(publicResults(results)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
