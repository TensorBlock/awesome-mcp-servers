import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { APP, configureBot, isAutomationBot, pushDraft, submissionCommitArgs } from "./contribution.mjs";

const user = { id: 123, login: "some-user", type: "User" };
const body = "### Maintainer\n\n@someone-else";
const legacy = body + "\n\n### Commit credit\n\n- [x] Credit me as a co-author using my GitHub ID-based noreply address.";

test("both forms credit the issue author without a checkbox", () => {
  for (const form of ["add-mcp-server", "improve-metadata"]) {
    const yaml = readFileSync(new URL(`../ISSUE_TEMPLATE/${form}.yml`, import.meta.url), "utf8");
    assert.doesNotMatch(yaml, /commit-credit|Commit credit/);
    assert.match(yaml, /credits you as the author/);
  }
  for (const text of [body, "Free-form submission", legacy]) {
    assert.deepEqual(submissionCommitArgs("Add\nServer", { user, body: text }),
      ["commit", "--author", "some-user <123+some-user@users.noreply.github.com>", "-m", "Add Server"]);
  }
});

test("legacy unchecked submissions, bots and invalid identities keep the default bot author", () => {
  const fallback = ["commit", "-m", "Add"];
  assert.deepEqual(submissionCommitArgs("Add", { user, body: legacy.replace("[x]", "[ ]") }), fallback);
  assert.deepEqual(submissionCommitArgs("Add", { user: null, body }), fallback);
  for (const invalid of [{ type: "Bot" }, { id: 10137 }, { id: null }, { login: "a\nb" }]) {
    assert.deepEqual(submissionCommitArgs("Add", { user: { ...user, ...invalid }, body }), fallback);
  }
});

test("App and legacy Actions drafts remain refreshable; human edits do not", t => {
  const previous = process.env.MCP_APP_TOKEN_USED;
  t.after(() => {
    if (previous === undefined) delete process.env.MCP_APP_TOKEN_USED;
    else process.env.MCP_APP_TOKEN_USED = previous;
  });
  for (const bot of [APP, { id: 41898282, login: "github-actions[bot]" }]) {
    process.env.MCP_APP_TOKEN_USED = String(bot === APP);
    const args = [];
    configureBot((cmd, argv) => args.push([cmd, ...argv]));
    assert.deepEqual(args, [
      ["git", "config", "user.name", bot.login],
      ["git", "config", "user.email", `${bot.id}+${bot.login}@users.noreply.github.com`],
    ]);
    assert.ok(isAutomationBot(bot));
    assert.ok(!isAutomationBot({ ...bot, id: user.id }));
    pushDraft((cmd, argv) => {
      assert.equal(cmd, "git");
      assert.deepEqual(argv.slice(-4), ["push", "--force-with-lease", "origin", "HEAD:example"]);
      assert.equal(Boolean(process.env.MCP_PUSH_HEADER), bot === APP);
    }, "example");
    assert.equal(process.env.MCP_PUSH_HEADER, undefined);
  }
  assert.ok(!isAutomationBot(null));
});
