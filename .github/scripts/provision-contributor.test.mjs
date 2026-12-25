import assert from "node:assert/strict";
import test from "node:test";
import { provisionContributor } from "./provision-contributor.mjs";
import { APP } from "./contribution.mjs";

const repository = "TensorBlock/awesome-mcp-servers";
const endpoint = "https://staging-api.forge.tensorblock.co/v1/webhooks/mcp-index";
const secret = "test-mcp-account-provisioning-secret-0123456789";
function event() {
  return {
    action: "opened", number: 42, repository: { full_name: repository },
    pull_request: {
      number: 42, merged: false, draft: true,
      user: { id: 123, type: "User" },
      base: { repo: { full_name: repository } },
      head: { repo: { full_name: "contributor/fork" } },
    },
  };
}

test("disabled workflow makes no requests and needs no event or credentials", async () => {
  assert.deepEqual(await provisionContributor({ fetcher: () => assert.fail("network") }), { status: "disabled" });
});

test("an opened PR creates an ordinary user without waiting for review, merge or indexing", async () => {
  const calls = [];
  const result = await provisionContributor({ enabled: true, event: event(), endpoint, secret, fetcher: async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: () => assert.fail("Internal account details must not be read for public logs") };
  } });
  assert.deepEqual(result, { pull_request: 42, status: "processed" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, endpoint);
  assert.deepEqual(JSON.parse(calls[0].options.body), { github_user_id: 123, pull_request: 42 });
  assert.equal(calls[0].options.headers.Authorization, `Bearer ${secret}`);
  assert.equal(calls[0].options.redirect, "error");
});

test("bots and deleted authors are skipped without any requests", async () => {
  for (const user of [{ id: 1, type: "Bot" }, { id: 10137, type: "User" }]) {
    const payload = event();
    payload.pull_request.user = user;
    assert.deepEqual(await provisionContributor({ enabled: true, event: payload, fetcher: () => assert.fail("network") }),
      { pull_request: 42, status: "skipped_non_human" });
  }
});

function intake(ref = "mcp/add-server-issue-25") {
  const payload = event();
  const pr = payload.pull_request;
  pr.base.ref = "main";
  pr.head = { ref, repo: { full_name: repository } };
  pr.body = "Closes #25";
  pr.user = ref.startsWith("codex/")
    ? { type: "User", login: "wilsonccccc", id: 6146503 }
    : { type: "Bot", ...APP };
  return payload;
}
const source = {
  number: 25, repository_url: `https://api.github.com/repos/${repository}`,
  title: "Add MCP server: Example", user: { type: "User", id: 456 },
};

test("trusted drafts and fallback PRs use the live issue author, never the automation actor", async () => {
  for (const [branch, title] of [
    ["mcp/add-server-issue-25", source.title],
    ["mcp/improve-metadata-issue-25", "Improve metadata: Example"],
    ["codex/intake-issue-25", "[Server Submission] Example"],
  ]) {
    const calls = [];
    const result = await provisionContributor({ enabled: true, event: intake(branch), endpoint, secret,
      githubToken: "github-only", fetcher: async (url, opts) => {
        calls.push([url, opts.headers.Authorization, opts.body, opts.redirect]);
        return { ok: true, json: async () => ({ ...source, title }) };
      } });
    assert.equal(result.status, "processed");
    assert.deepEqual(calls, [
      [source.repository_url + "/issues/25", "Bearer github-only", undefined, "manual"],
      [endpoint, "Bearer " + secret, JSON.stringify({ github_user_id: 456, pull_request: 42 }), "error"],
    ]);
  }
});

test("a fork cannot redirect credit and an untrusted automation branch cannot provision", async () => {
  for (const change of [
    p => { p.body = "Closes #26"; }, p => { p.base.ref = "other"; },
    p => { p.user.id++; }, p => { p.head.ref = "mcp/claim-profile-issue-25"; },
    p => { p.head.repo.full_name = "untrusted/fork"; },
  ]) {
    const payload = intake();
    change(payload.pull_request);
    let calls = 0;
    await provisionContributor({ enabled: true, event: payload, endpoint, secret, fetcher: () => { calls++; } });
    assert.equal(calls, 0);
  }
  const direct = event();
  direct.pull_request.head.ref = "mcp/add-server-issue-25";
  await provisionContributor({ enabled: true, event: direct, endpoint, secret, fetcher: async (url, options) => {
    assert.equal(url, endpoint);
    assert.equal(JSON.parse(options.body).github_user_id, 123);
    return { ok: true };
  } });
});

test("unavailable or ineligible sources never send the maintainer ID to Forge", async () => {
  for (const row of [{number: 1}, {pull_request: {}}, {repository_url: "elsewhere"},
    {title: "Claim MCP profile: Test"}, {user: {type: "Bot"}}, {user: {type: "User", id: 10137}},
    {status: 301}, {status: 403}, {status: 404}, {status: 503}, {offline: true}]) {
    const calls = [];
    const result = await provisionContributor({ enabled: true, event: intake("codex/intake-issue-25"), endpoint, secret,
      fetcher: async url => {
        calls.push(url);
        if (row.offline) throw new Error("offline");
        return { ok: !row.status, status: row.status, json: async () => ({...source,...row}) };
      } });
    assert.deepEqual(calls, [source.repository_url + "/issues/25"]);
    assert.equal(result.status === "source_unavailable", row.status === 503 || !!row.offline);
    assert.equal(result.status === "source_access_denied", row.status === 403);
  }
});

test("untrusted events and invalid identities never reach the account API", async () => {
  for (const change of [
    e => { e.action = "closed"; },
    e => { e.repository.full_name = "other/repo"; },
    e => { e.pull_request.base.repo.full_name = "other/repo"; },
    e => { e.number = 43; },
    e => { e.pull_request.number = 0; },
    e => { e.pull_request.user.id = "123"; },
    e => { e.pull_request.user.id = 0; },
  ]) {
    const payload = event();
    change(payload);
    await assert.rejects(provisionContributor({ enabled: true, event: payload, endpoint, secret, fetcher: () => assert.fail("network") }));
  }
});

test("credentials cannot be sent to an unapproved URL", async () => {
  for (const overrides of [{ endpoint: "https://example.com/webhook" }, { secret: "short" }]) {
    await assert.rejects(provisionContributor({ enabled: true, event: event(), endpoint, secret, ...overrides, fetcher: () => assert.fail("network") }));
  }
});

test("API failures are reported without exposing its response or user details", async () => {
  await assert.rejects(provisionContributor({ enabled: true, event: event(), endpoint, secret, fetcher: async () => ({ ok: false, status: 503 }) }),
    /Account provisioning failed \(HTTP 503\)/);
});
