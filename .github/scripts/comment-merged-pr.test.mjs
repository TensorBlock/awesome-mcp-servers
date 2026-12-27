import assert from "node:assert/strict";
import test from "node:test";

import {
  buildMergedPrComment,
  extractAddedCatalogEntries,
  followUp,
  mergedFiles,
  parseAddedMarkdownEntry,
  slugFromUrl,
  sourceIssue,
} from "./comment-merged-pr.mjs";
import { APP } from "./contribution.mjs";

const repository = "TensorBlock/awesome-mcp-servers";
const merge_commit_sha = "b".repeat(40);
const mergePath = `/commits/${merge_commit_sha}?per_page=100&page=1`;

test("multi-commit rebase keeps entries before the last commit", async () => {
  const files = await mergedFiles(async path => {
    if (path === mergePath) return { parents: [{}], files: [] };
    assert.equal(path, "/pulls/77/files?per_page=100&page=1");
    return [docs];
  }, { number: 77, commits: 2, merge_commit_sha });
  assert.deepEqual(files, [docs]);
});

test("a spec-only merge never advertises profiles from the PR branch", async () => {
  await followUp(async path => {
    assert.equal(path, mergePath);
    return { files: [{ filename: "docs/client-config-requests/clients.md", status: "added" }] };
  }, { number: 11486, merged: true, base: { ref: "main" }, merge_commit_sha }, repository);
});
const docs = { filename: "docs/search.md", patch: "+- [Search](https://example.org): Search MCP." };
const sidecar = { filename: `data/server-metadata/${slugFromUrl("https://example.org")}.json`, status: "modified" };
const agent = { login: "wilsonccccc", id: 6146503 };

test("send one public profile to the original contribution thread, including on retry", async () => {
  for (const [ref, user, files, title, expected, change] of [
    ["mcp/add-server-issue-42", APP, [docs, sidecar], "Add MCP server: Search", 42, "listing"],
    ["mcp/claim-profile-issue-42", APP, [sidecar], "Claim MCP profile: Search", 42, "profile claim"],
    ["mcp/improve-metadata-issue-42", APP, [sidecar], "Improve metadata: Search", 42, "metadata update"],
    ["codex/intake-issue-42", agent, [docs], "Add server: Search", 42, "listing"],
    ["codex/intake-issue-42", agent, [sidecar], "Claim MCP profile: Search", 42, "profile claim"],
    ["codex/intake-issue-42", APP, [docs], "", 77, "listing"],
    ["mcp/claim-profile-issue-42", agent, [sidecar], "", 77, "metadata update"],
    ["patch", { id: 123 }, [docs], "", 77, "listing"],
  ]) {
    const pr = { number: 77, user, merged: true, merge_commit_sha, base: { ref: "main" }, body: "Closes #42",
      head: { ref, repo: { full_name: repository } } };
    const comments = [];
    const request = async (path, options) => {
      if (path === mergePath) return { files };
      if (expected === 42 && path === "/issues/42") return { title };
      if (path === `/issues/${expected}/comments?per_page=100&page=1`) return comments;
      assert.equal(path, `/issues/${expected}/comments`);
      assert.equal(options.method, "POST");
      comments.push({ ...options.body, user: APP });
    };
    await followUp(request, pr, repository);
    await followUp(request, pr, repository);
    assert.equal(comments.length, 1);
    assert.ok(comments[0].body.includes(change));
    assert.equal(comments[0].body.split("/mcp/servers/").length, 2);
    assert.match(comments[0].body, /star the repo/);
  }
});

test("do not follow up on a removed profile or redirect to another PR", async () => {
  const pr = { number: 77, merged: true, merge_commit_sha, base: { ref: "main" }, user: agent, body: "Closes #42",
    head: { ref: "codex/intake-issue-42", repo: { full_name: repository } } };
  for (const status of ["removed", "modified"]) {
    await followUp(async path => {
      if (path === mergePath) return { files: [{ ...sidecar, status }] };
      assert.equal(status, "modified");
      assert.equal(path, "/issues/42");
      return { pull_request: {} };
    }, pr, repository);
  }
});

test("extracts added docs catalog entries from pull request files", () => {
  const entries = extractAddedCatalogEntries([
    {
      filename: "docs/search.md",
      patch: [
        "@@ -1,2 +1,3 @@",
        " ## Search",
        "+- [Example Search](https://github.com/example/search-mcp): Search MCP server for agents.",
        "+not a markdown entry",
      ].join("\n"),
    },
    {
      filename: "README.md",
      patch: "+- [Ignored](https://github.com/example/ignored): README entries are ignored.",
    },
  ]);

  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, "Example Search");
  assert.equal(entries[0].url, "https://github.com/example/search-mcp");
  assert.equal(entries[0].sourcePath, "docs/search.md");
});

test("also supports gh JSON file path shape", () => {
  const entries = extractAddedCatalogEntries([
    {
      path: "docs/databases.md",
      patch: "+- [Database MCP](https://github.com/example/db-mcp): Database MCP server.",
    },
  ]);

  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourcePath, "docs/databases.md");
});

test("parses markdown entries with colon or dash separators", () => {
  assert.deepEqual(
    parseAddedMarkdownEntry("+- [One](https://example.com/mcp): Example server."),
    {
      id: slugFromUrl("https://example.com/mcp"),
      name: "One",
      url: "https://example.com/mcp",
      description: "Example server.",
    },
  );

  assert.equal(
    parseAddedMarkdownEntry("+- [Two](https://example.com/two) - Another server.")?.description,
    "Another server.",
  );
});

test("uses the same stable slug format as catalog profiles", () => {
  assert.equal(
    slugFromUrl("https://github.com/CursorTouch/Windows-MCP"),
    "github-cursortouch-windows-mcp-83a6332f",
  );
});

test("builds a concise merged PR follow-up with profile and repository links", () => {
  const entries = extractAddedCatalogEntries([
    {
      path: "docs/operating-system--command-line.md",
      patch: "+- [CursorTouch/Windows-MCP](https://github.com/CursorTouch/Windows-MCP): Windows automation MCP server.",
    },
  ]);
  const comment = buildMergedPrComment({
    pullRequest: { number: 726 },
    entries,
  });

  assert.match(comment, /tensorblock-mcp-merge-follow-up:v1/);
  assert.match(comment, /https:\/\/tensorblock\.co\/mcp\/servers\/github-cursortouch-windows-mcp-83a6332f/);
  assert.match(comment, /free indexing/);
  assert.match(comment, /star the repo/);
  assert.doesNotMatch(comment, /mcp-index\.tensorblock\.co/);
  assert.doesNotMatch(comment, /badge\.svg/);
  assert.doesNotMatch(comment, /claim-profile\.yml/);
  assert.doesNotMatch(comment, /improve-metadata\.yml/);
  assert.doesNotMatch(comment, /report-broken-entry\.yml/);
  assert.doesNotMatch(comment, /install-config\?client=/);
  assert.doesNotMatch(comment, /discord\.com\/invite/);
  assert.doesNotMatch(comment, /MCP author onboarding/);
});

test("only trusted same-repo intake PRs can target the source issue", () => {
  const repo = "TensorBlock/awesome-mcp-servers";
  const pr = { merged: true, base: { ref: "main" }, body: "Closes #42",
    head: { ref: "mcp/add-server-issue-42", repo: { full_name: repo } },
    user: { id: 295316864, login: "tensorblock-mcp-automation[bot]" } };
  assert.equal(sourceIssue(pr, repo), 42);
  assert.equal(sourceIssue({ ...pr, body: `https://github.com/${repo}/issues/42` }, repo), 42);
  for (const change of [{ user: { id: 1 } }, { head: { ...pr.head, repo: null } },
    { body: "Closes #420" }, { merged: false }]) {
    assert.equal(sourceIssue({ ...pr, ...change }, repo), null);
  }
});
