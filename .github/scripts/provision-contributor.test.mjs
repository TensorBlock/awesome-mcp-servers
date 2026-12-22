import assert from "node:assert/strict";
import test from "node:test";
import { provisionContributor } from "./provision-contributor.mjs";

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
