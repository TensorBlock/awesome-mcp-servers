import { execFileSync } from "node:child_process";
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

export function matches(run, pr) {
  return run.repository?.full_name === repo && run.event === "pull_request" &&
    run.path === workflow && run.run_attempt === 1 && run.status === "completed" &&
    run.conclusion === "action_required" && Number.isSafeInteger(run.id) &&
    pr.state === "open" && pr.draft === false && pr.base?.ref === "main" &&
    pr.base.repo?.full_name === repo && pr.head?.repo?.fork === true &&
    pr.head.repo.private === false && pr.head.repo.id === run.head_repository?.id &&
    pr.head.ref === run.head_branch && sha.test(run.head_sha) && pr.head.sha === run.head_sha &&
    Date.parse(pr.created_at) <= Date.parse(run.created_at) &&
    (!run.pull_requests?.length || (run.pull_requests.length === 1 && run.pull_requests[0].number === pr.number));
}

function singleEntry(before, after) {
  const oldLines = before.split("\n");
  const lines = after.split("\n");
  if (lines.length !== oldLines.length + 1 || !after.endsWith("\n")) return false;
  const index = lines.findIndex((line, i) => line !== oldLines[i]);
  const entry = lines[index];
  if (!entry || entry.length > 2048 || /[<>\p{Cc}\p{Cf}\uFFFD]/u.test(entry) ||
      !/^- \[[^\[\]]+\]\(https:\/\/[^\s()]+\)(?::| -) \S/.test(entry)) return false;
  lines.splice(index, 1);
  return lines.join("\n") === before && entry;
}

function entry(base, tip, read) {
  if (read("rev-parse", tip + ":" + workflow).trim() !== reviewedBlob) return;
  const diff = read("diff-tree", "-r", "--no-renames", "--no-abbrev", base, tip);
  const match = /^:100644 100644 ([a-f0-9]{40}) ([a-f0-9]{40}) M\t(docs\/[a-z0-9-]+\.md)\n$/.exec(diff);
  if (!match) return;
  const before = read("cat-file", "blob", match[1]);
  const after = read("cat-file", "blob", match[2]);
  const added = singleEntry(before, after);
  return added && match[3] + ":" + added;
}

// Inspect objects only. Never check out, import or run anything from a fork.
export function inspect(pr, read = git) {
  const merge = pr.merge_commit_sha;
  if (!pr.mergeable || pr.changed_files !== 1 || pr.additions !== 1 || pr.deletions !== 0 ||
      !sha.test(merge) || !sha.test(pr.base.sha) || !Number.isSafeInteger(pr.number)) return false;
  read("fetch", "--quiet", "--no-tags", "origin", "refs/pull/" + pr.number + "/merge");
  if (read("rev-parse", "FETCH_HEAD").trim() !== merge) return false;
  // GitHub can advance the merge ref without refreshing the API's base.sha.
  const parents = read("show", "-s", "--format=%P", merge).trim().split(" ");
  if (parents.length !== 2 || !sha.test(parents[0]) || parents[1] !== pr.head.sha) return false;
  read("merge-base", "--is-ancestor", parents[0], "HEAD");
  const base = read("merge-base", "--all", parents[0], pr.head.sha).trim();
  if (!sha.test(base)) return false;
  const added = entry(base, pr.head.sha, read);
  return !!added && added === entry(parents[0], merge, read);
}

export function approve(run, number, write, request = api, check = inspect) {
  const path = "/pulls/" + number;
  const pr = request(path);
  if (!matches(run, pr) || !check(pr)) return "skip";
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

function main(args) {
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
      console.log("#" + number, run.id, approve(run, number, write));
    } catch (error) {
      console.error("#" + number, run.id, "unable to verify or approve", error.status);
      process.exitCode = 1;
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2));
