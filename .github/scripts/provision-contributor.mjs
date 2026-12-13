#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPOSITORY = "TensorBlock/awesome-mcp-servers";
const ENDPOINTS = new Set([
  "https://api.forge.tensorblock.co/v1/webhooks/mcp-index",
  "https://staging-api.forge.tensorblock.co/v1/webhooks/mcp-index",
]);

export async function provisionContributor({ enabled = false, event, endpoint, secret, fetcher = fetch }) {
  if (!enabled) return { status: "disabled" };
  const pr = event?.pull_request;
  if (event?.action !== "opened" || event.repository?.full_name !== REPOSITORY
      || pr?.base?.repo?.full_name !== REPOSITORY
      || !Number.isSafeInteger(pr.number) || pr.number <= 0 || event.number !== pr.number) {
    throw new Error("Expected a PR-opened event for the MCP repository.");
  }
  const author = pr.user;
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
    secret: process.env.MCP_ACCOUNT_PROVISIONING_SECRET,
  });
  console.log(JSON.stringify(result));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
