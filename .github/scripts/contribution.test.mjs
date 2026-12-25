import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { APP, coauthor, commitMessage, configureBot, isAutomationBot, pushDraft } from "./contribution.mjs";

const user = { id: 123, login: "some-user", type: "User" };
const body = "### Maintainer\n\n@someone-else\n\n### Commit credit\n\n- [x] Credit me as a co-author using my GitHub ID-based noreply address.";

test("both contribution forms allow optional commit credit for the issue author only", () => {
  for (const form of ["add-mcp-server", "improve-metadata"]) {
    const yaml = readFileSync(new URL(`../ISSUE_TEMPLATE/${form}.yml`, import.meta.url), "utf8");
    assert.ok(yaml.includes("label: Commit credit"));
    assert.ok(yaml.includes(`label: ${body.split("[x] ")[1]}\n          required: false`));
  }
  assert.equal(commitMessage("Add\nServer", { user, body }),
    "Add Server\n\nCo-authored-by: some-user <123+some-user@users.noreply.github.com>");
  for (const text of ["", body.replace("[x]", "[ ]"), body.replace("Commit credit", "Notes")]) {
    assert.equal(commitMessage("Add", { user, body: text }), "Add");
  }
  for (const invalid of [{ type: "Bot" }, { id: 10137 }, { id: null }, { login: "a\nb" }]) {
    assert.equal(coauthor({ user: { ...user, ...invalid }, body }), "");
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
