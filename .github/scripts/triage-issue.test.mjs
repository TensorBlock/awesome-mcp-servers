import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

import {
  extractField,
  labelsForIssue,
  routeIssue,
  serverIdFromProfileReference,
} from "./triage-issue.mjs";

const metadataIssue = {
  number: 42,
  title: "Improve metadata: example",
  labels: [{ name: "metadata" }],
  body: [
    "### TensorBlock profile URL or server id",
    "",
    "https://tensorblock.co/mcp/servers/github-owner-example",
    "",
    "### Project URL",
    "",
    "https://github.com/owner/example",
  ].join("\n"),
};

test("routes issues by issue-form label", () => {
  assert.equal(routeIssue(metadataIssue)?.id, "metadata");
});

test("routes issues by title prefix when labels are missing", () => {
  const issue = { ...metadataIssue, labels: [], title: "Claim MCP profile: example" };
  assert.equal(routeIssue(issue)?.id, "claim-profile");
});

test("routes free-form add-server issue titles", () => {
  assert.equal(routeIssue({ title: "[Add MCP Server] Example" })?.id, "server-submission");
  assert.equal(
    routeIssue({
      title: "Add server: ENTIA",
      labels: [],
      body: "**Repository:** https://github.com/ENTIA-IA/entia-mcp-server",
    })?.id,
    "server-submission",
  );

  assert.equal(
    routeIssue({
      title: "Add 400860 Radar to Finance & DeFi",
      labels: [],
      body: "Server URL: https://github.com/wangletiand/400860-radar",
    })?.id,
    "server-submission",
  );

  assert.equal(
    routeIssue({
      title: "Add VeraData LATAM Compliance MCP Server",
      labels: [],
      body: "- [VeraData](https://api.veradata.dev): LATAM compliance MCP server.",
    })?.id,
    "server-submission",
  );
});

test("adds triage and metadata labels on opened issues", () => {
  assert.deepEqual(labelsForIssue(metadataIssue, "opened"), [
    "community-intake",
    "needs-triage",
    "good-first-metadata",
  ]);
});

test("does not re-add needs-triage on edited issues", () => {
  assert.deepEqual(labelsForIssue(metadataIssue, "edited"), [
    "community-intake",
    "good-first-metadata",
  ]);
});

test("labels safety reports as high priority", () => {
  const issue = {
    number: 7,
    title: "Report broken MCP entry: example",
    labels: [{ name: "broken-entry" }],
    body: "- [X] Security or safety concern",
  };

  assert.deepEqual(labelsForIssue(issue, "opened"), [
    "community-intake",
    "needs-triage",
    "priority-high",
    "verification",
  ]);
});

test("extracts issue form fields", () => {
  assert.equal(
    extractField(metadataIssue.body, "Project URL"),
    "https://github.com/owner/example",
  );
});

test("normalizes server ids from supported profile references", () => {
  assert.equal(serverIdFromProfileReference("github-owner-demo-12345678"), "github-owner-demo-12345678");
  assert.equal(
    serverIdFromProfileReference("https://www.tensorblock.co/mcp/servers/github-owner-demo-12345678?utm_source=readme"),
    "github-owner-demo-12345678",
  );
  assert.equal(
    serverIdFromProfileReference("https://mcp-index.tensorblock.co/v1/servers/github-owner-demo-12345678"),
    "github-owner-demo-12345678",
  );
  assert.equal(
    serverIdFromProfileReference("https://mcp-index.tensorblock.co/servers/github-owner-demo-12345678"),
    "github-owner-demo-12345678",
  );
});

test("only an open issue author's reply queues a recheck, never PR or bot comments", () => {
  const issue = { state: "open", user: { id: 41 } };
  const reply = { user: { type: "User", id: 41 } };
  assert.deepEqual(labelsForIssue(issue, "created", reply), ["needs-recheck"]);
  for (const change of [{ state: "closed" }, { pull_request: {} }, { labels: ["needs-recheck"] }]) {
    assert.deepEqual(labelsForIssue({ ...issue, ...change }, "edited", reply), []);
  }
  for (const user of [{ type: "User", id: 42 }, { type: "Bot", id: 41 }]) {
    assert.deepEqual(labelsForIssue(issue, "created", { user }), []);
  }
});

test("issue forms avoid GitHub reserved dropdown options", () => {
  assert.doesNotThrow(() => {
    execFileSync("node", [".github/scripts/validate-issue-forms.mjs"], {
      stdio: "pipe",
    });
  });
});
