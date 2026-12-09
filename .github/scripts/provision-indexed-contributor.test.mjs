import assert from "node:assert/strict";
import test from "node:test";
import { contributorId, pilotPullRequests, provisionPilot, publicResults } from "./provision-indexed-contributor.mjs";
import { slugFromUrl } from "./comment-merged-pr.mjs";

const repository = "TensorBlock/awesome-mcp-servers";
const sha = "a".repeat(40);
const url = "https://github.com/example/mcp";
const profileId = slugFromUrl(url);
const pr = {
  merged: true,
  merge_commit_sha: "b".repeat(40),
  changed_files: 1,
  user: { id: 123, type: "User" },
  base: { ref: "main", repo: { full_name: repository } },
};
const file = { filename: "docs/search.md", additions: 1, patch: `+- [Example](${url}): Search example documents.` };

function fixture(overrides = {}) {
  const writes = [];
  return {
    writes,
    options: {
      numbers: [42], expectedSha: sha,
      github: async (path) => path.startsWith("/compare/") ? { status: "ahead" } : path.includes("/files?") ? [file] : structuredClone(pr),
      registry: async (path) => path === "/health" ? { build: { commitSha: sha } } : { id: profileId, links: { primary: url } },
      provision: async (body) => { writes.push(body); return { user_id: 9, status: "pending", created: true }; },
      ...overrides,
    },
  };
}

test("pilot is off by default and limited to explicit PRs", () => {
  assert.deepEqual(pilotPullRequests(), []);
  assert.deepEqual(pilotPullRequests("42, 43,42"), [42, 43]);
  for (const value of ["all", "-1", "0", "1.2", "1,", "9007199254740992", Array.from({ length: 11 }, (_, i) => i + 1).join(",")]) {
    assert.throws(() => pilotPullRequests(value));
  }
});

test("disabled pilot makes no requests", async () => {
  await provisionPilot({ numbers: [], registry: () => assert.fail("network called") });
});

test("provisions human contributor only after merged PR and deployed profile checks", async () => {
  const { options, writes } = fixture();
  assert.deepEqual(await provisionPilot(options), [{ pull_request: 42, user_id: 9, status: "pending", created: true }]);
  assert.deepEqual(writes, [{ github_user_id: 123, pull_request: 42, profile_id: profileId }]);
});

test("wrong deployment, invalid SHA, unmerged or foreign PR never provisions", async () => {
  for (const overrides of [
    { registry: async () => ({ build: { commitSha: "b".repeat(40) } }) },
    { expectedSha: "main" },
    { github: async () => ({ ...pr, merged: false }) },
    { github: async () => ({ ...pr, base: { ref: "main", repo: { full_name: "other/repo" } } }) },
  ]) {
    const { options, writes } = fixture(overrides);
    await assert.rejects(provisionPilot(options));
    assert.deepEqual(writes, []);
  }
});

test("missing profile, README-only, truncated diff and incomplete files never provisions", async () => {
  for (const overrides of [
    { registry: async (path) => path === "/health" ? { build: { commitSha: sha } } : null },
    { github: async (path) => path.startsWith("/compare/") ? { status: "ahead" } : path.includes("/files?") ? [{ ...file, filename: "README.md" }] : pr },
    { github: async (path) => path.startsWith("/compare/") ? { status: "ahead" } : path.includes("/files?") ? [{ ...file, patch: undefined }] : pr },
    { github: async (path) => path.startsWith("/compare/") ? { status: "ahead" } : path.includes("/files?") ? [] : pr },
  ]) {
    const { options, writes } = fixture(overrides);
    await assert.rejects(provisionPilot(options), /No indexed category entry|Missing category diff|Incomplete file list/);
    assert.deepEqual(writes, []);
  }
});

test("bot PRs do not create bot accounts", async () => {
  const { options, writes } = fixture({ github: async (path) => path.startsWith("/compare/") ? { status: "ahead" } : ({ ...pr, user: { id: 1, type: "Bot" } }) });
  assert.deepEqual(await provisionPilot(options), [{ pull_request: 42, status: "skipped_non_human" }]);
  assert.deepEqual(writes, []);
});

test("deleted authors do not become a shared ghost account", async () => {
  assert.equal(await contributorId({ ...pr, user: { id: 10137, type: "User" } }), null);
});

test("public logs do not disclose account IDs, activation state or whether an account already existed", () => {
  assert.deepEqual(publicResults([
    { pull_request: 42, user_id: 91234, status: "active", created: false },
    { pull_request: 43, user_id: 91235, status: "pending", created: true },
    { pull_request: 44, status: "skipped_non_human" },
  ]), [
    { pull_request: 42, status: "processed" },
    { pull_request: 43, status: "processed" },
    { pull_request: 44, status: "skipped_non_human" },
  ]);
});

test("issue-generated PR uses source issue author, even for a human automation account", async () => {
  const automated = { ...pr, head: { repo: { full_name: repository }, ref: "mcp/add-server-issue-88" } };
  const get = async (path) => {
    assert.equal(path, "/issues/88");
    return { number: 88, state: "closed", user: { id: 456, type: "User" } };
  };
  assert.equal(await contributorId(automated, get), 456);
  assert.equal(await contributorId({ ...automated, head: { ...automated.head, repo: { full_name: "other/fork" } } }, get), 123);
  await assert.rejects(contributorId(automated, async () => ({ number: 88, pull_request: {} })));
});

test("all file pages are read before deriving the profile", async () => {
  const first = Array.from({ length: 100 }, (_, index) => ({ filename: `data/${index}.json` }));
  const { options, writes } = fixture({ github: async (path) => {
    if (path.startsWith("/compare/")) return { status: "ahead" };
    if (path.endsWith("page=1")) return first;
    if (path.endsWith("page=2")) return [file];
    return { ...pr, changed_files: 101 };
  } });
  await provisionPilot(options);
  assert.equal(writes.length, 1);
});

test("a merged PR not yet in the deployed build cannot provision even if its URL is already indexed", async () => {
  for (const status of ["behind", "diverged"]) {
    const { options, writes } = fixture({ github: async (path) => path.startsWith("/compare/") ? { status } : pr });
    await assert.rejects(provisionPilot(options), /not included/);
    assert.deepEqual(writes, []);
  }
});
