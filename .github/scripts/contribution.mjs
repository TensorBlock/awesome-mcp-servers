import { extractField } from "./triage-issue.mjs";

export const APP = { id: 295316864, login: "tensorblock-mcp-automation[bot]" };
const ACTIONS = { id: 41898282, login: "github-actions[bot]" };

export function isAutomationBot(user) {
  return [APP, ACTIONS].some(bot => bot.id === user?.id && bot.login === user.login);
}

export function intakeIssueNumber(pr, repository) {
  if (pr.base.ref !== "main" || pr.head.repo?.full_name !== repository) return null;
  const bot = isAutomationBot(pr.user);
  const intake = pr.user?.id === 6146503 && pr.user.login === "wilsonccccc";
  const match = bot
    ? /^mcp\/(?:add-server|claim-profile|improve-metadata)-issue-([1-9]\d*)$/.exec(pr.head.ref)
    : intake && /^codex\/intake-issue-([1-9]\d*)$/.exec(pr.head.ref);
  if (!match || !Number.isSafeInteger(Number(match[1]))) return null;
  const source = match[1];
  return pr.body?.split(/\r?\n/).some(line =>
    line === `Closes #${source}` || (bot && line === `https://github.com/${repository}/issues/${source}`)
  ) ? Number(source) : null;
}

export function configureBot(run) {
  const bot = process.env.MCP_APP_TOKEN_USED === "true" ? APP : ACTIONS;
  run("git", ["config", "user.name", bot.login]);
  run("git", ["config", "user.email", `${bot.id}+${bot.login}@users.noreply.github.com`]);
}

// Override checkout's GITHUB_TOKEN only for this push so refreshed drafts trigger CI.
export function pushDraft(run, branch) {
  const args = ["push", "--force-with-lease", "origin", `HEAD:${branch}`];
  if (process.env.MCP_APP_TOKEN_USED !== "true") return run("git", args);
  const header = "http.https://github.com/.extraheader";
  const auth = Buffer.from(`x-access-token:${process.env.GITHUB_TOKEN}`).toString("base64");
  process.env.MCP_PUSH_HEADER = `AUTHORIZATION: basic ${auth}`;
  try {
    run("git", ["-c", `${header}=`, `--config-env=${header}=MCP_PUSH_HEADER`, ...args]);
  } finally {
    delete process.env.MCP_PUSH_HEADER;
  }
}

export function issueAuthor(issue) {
  const { id, login, type } = issue.user ?? {};
  if (type !== "User" || !Number.isSafeInteger(id) || id <= 0 || id === 10137 ||
      !/^[a-z\d][a-z\d-]{0,38}$/i.test(login ?? "")) return "";
  // Honor submissions made under the old opt-in form when refreshing drafts.
  const credit = extractField(issue.body ?? "", "Commit credit");
  if (credit && !/^- \[[xX]\] Credit me as a co-author using my GitHub ID-based noreply address\.$/.test(credit)) return "";
  return `${login} <${id}+${login}@users.noreply.github.com>`;
}

export function submissionCommitArgs(title, issue) {
  const author = issueAuthor(issue);
  return ["commit", ...(author ? ["--author", author] : []), "-m", title.replace(/[\r\n]+/g, " ")];
}
