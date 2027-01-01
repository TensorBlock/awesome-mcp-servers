import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const repo = "TensorBlock/awesome-mcp-servers";
const root = "repos/" + repo;
const workflow = ".github/workflows/validate-registry.yml";
// Re-review the validation job whenever its permissions or steps change.
const reviewedBlob = "dff6379b42e6fe774477e4f1e2e9d9d06bcf0310";
const sha = /^[0-9a-f]{40}$/;

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
}

function api(path, method = "GET") {
  const data = execFileSync("gh", ["api", "--method", method, root + path],
    { encoding: "utf8", timeout: 20000, maxBuffer: 8 * 1024 * 1024 });
  return data && JSON.parse(data);
}

function intakeRun(run, pr) {
  const branch = /^mcp\/(?:add-server|claim-profile|improve-metadata|broken-entry|client-config)-issue-([1-9]\d*)$/.exec(pr.head?.ref);
  return !!branch && pr.head.repo?.full_name === repo && pr.head.repo.id === pr.base.repo.id &&
    pr.user?.id === 295316864 && pr.user.login === "tensorblock-mcp-automation[bot]" &&
    run.actor?.id === 41898282 && run.actor.login === "github-actions[bot]" &&
    Number.isSafeInteger(pr.id) && run.pull_requests?.length === 1 && run.pull_requests[0].id === pr.id &&
    pr.body?.trimEnd().endsWith("\nCloses #" + branch[1]);
}

export function matches(run, pr) {
  return run.repository?.full_name === repo && run.event === "pull_request" &&
    run.path === workflow && run.run_attempt === 1 && run.status === "completed" &&
    run.conclusion === "action_required" && Number.isSafeInteger(run.id) &&
    pr.state === "open" && pr.draft === false && pr.base?.ref === "main" &&
    pr.base.repo?.full_name === repo && (pr.head?.repo?.fork === true || intakeRun(run, pr)) &&
    pr.head.repo.private === false && pr.head.repo.id === run.head_repository?.id &&
    pr.head.ref === run.head_branch && sha.test(run.head_sha) && pr.head.sha === run.head_sha &&
    Date.parse(pr.created_at) <= Date.parse(run.created_at) &&
    (!run.pull_requests?.length || (run.pull_requests.length === 1 && run.pull_requests[0].number === pr.number));
}

// Approval runs read-only validation. Content quality and acceptance belong to review.
function catalogChanges(base, tip, read) {
  if (read("rev-parse", tip + ":" + workflow).trim() !== reviewedBlob) return;
  const diff = read("diff-tree", "-r", "--no-renames", "--no-abbrev", base, tip);
  if (!diff) return;
  const changes = [];
  for (const row of diff.replace(/\n$/, "").split("\n")) {
    const match = /^:(100644|000000) 100644 ([a-f0-9]{40}) ([a-f0-9]{40}) ([AM])\t(docs\/[a-z0-9-]+\.md|data\/server-metadata\/[a-zA-Z0-9_.-]+\.json)$/.exec(row);
    if (!match) return;
    const [, mode, before, after, status, path] = match;
    if (status === "A") {
      if (mode !== "000000" || path.startsWith("docs/")) return;
      changes.push([path, status, after]);
    } else {
      if (mode !== "100644") return;
      // main can advance; compare actual edits, not blob ids or line numbers.
      const patch = read("diff", "--no-ext-diff", "--no-textconv", "--no-color", "-U0", before, after);
      const edits = patch.split("\n").slice(4).filter(line => !line.startsWith("@@ "));
      if (!edits.some(line => line.startsWith("+") || line.startsWith("-"))) return;
      changes.push([path, status, edits]);
    }
  }
  return JSON.stringify(changes);
}

// Inspect objects only. Never check out, import or run anything from a fork.
export function inspect(pr, read = git) {
  const merge = pr.merge_commit_sha;
  if (!pr.mergeable ||
      !sha.test(merge) || !sha.test(pr.base.sha) || !Number.isSafeInteger(pr.number)) return false;
  read("fetch", "--quiet", "--no-tags", "origin", "refs/pull/" + pr.number + "/merge");
  if (read("rev-parse", "FETCH_HEAD").trim() !== merge) return false;
  // GitHub can advance the merge ref without refreshing the API's base.sha.
  const parents = read("show", "-s", "--format=%P", merge).trim().split(" ");
  if (parents.length !== 2 || !sha.test(parents[0]) || parents[1] !== pr.head.sha) return false;
  read("merge-base", "--is-ancestor", parents[0], "HEAD");
  const base = read("merge-base", "--all", parents[0], pr.head.sha).trim();
  if (!sha.test(base)) return false;
  const changes = catalogChanges(base, pr.head.sha, read);
  return !!changes && changes === catalogChanges(parents[0], merge, read);
}

export function approve(run, number, write, request = api, check = inspect) {
  const path = "/pulls/" + number;
  const pr = request(path);
  if (!matches(run, pr)) return "skip: run no longer matches PR";
  if (pr.mergeable === null) return "pending: GitHub computing merge";
  if (pr.mergeable === false) return "skip: merge conflict";
  if (!check(pr)) return "skip: merge ref or catalog diff not verified";
  const latest = request(path);
  const target = "/actions/runs/" + run.id;
  const current = request(target);
  if (!matches(current, latest) || current.id !== run.id || current.head_sha !== run.head_sha ||
      latest.mergeable !== true || latest.merge_commit_sha !== pr.merge_commit_sha ||
      latest.base.sha !== pr.base.sha) return "changed";
  if (!write) return "eligible";
  request(target + "/approve", "POST");
  return "approved";
}

function pages(path) {
  const all = [];
  for (let page = 1; ; page++) {
    const response = api(path + "&per_page=100&page=" + page);
    const rows = response.workflow_runs ?? response;
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}

export async function approveWhenReady(run, number, write, request = api, check = inspect, wait = delay) {
  const result = approve(run, number, write, request, check);
  if (result !== "pending: GitHub computing merge") return result;
  console.log("#" + number, run.id, result);
  await wait(2000);
  return approve(run, number, write, request, check);
}

async function main(args) {
  const write = args[0] === "--approve";
  const only = (write ? args.slice(1) : args).map(Number);
  if (!only.every(n => Number.isSafeInteger(n) && n > 0)) throw Error("Invalid PR number");
  const pulls = pages("/pulls?state=open").filter(pr => !only.length || only.includes(pr.number));
  const runs = pages("/actions/workflows/validate-registry.yml/runs?event=pull_request&status=action_required");
  for (const run of runs) {
    // GitHub often returns pull_requests: [] for forks. Match repo ID, ref and SHA.
    const matchesForRun = pulls.filter(pr => matches(run, pr));
    if (matchesForRun.length !== 1) continue;
    const { number } = matchesForRun[0];
    try {
      console.log("#" + number, run.id, await approveWhenReady(run, number, write));
    } catch (error) {
      console.error("#" + number, run.id, "unable to verify or approve", error.status);
      process.exitCode = 1;
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main(process.argv.slice(2));
