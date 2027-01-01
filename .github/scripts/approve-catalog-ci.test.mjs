import test from "node:test";
import assert from "node:assert/strict";
import { approve, approveWhenReady, inspect, matches } from "./approve-catalog-ci.mjs";

const repo = { full_name: "TensorBlock/awesome-mcp-servers" };
const fork = { id: 5, fork: true, private: false };
const head = "a".repeat(40), base = "b".repeat(40), merge = "c".repeat(40);
const pr = {
  number: 42, created_at: "2026-01-01", state: "open", draft: false,
  head: { repo: fork, sha: head, ref: "patch" }, base: { repo, ref: "main", sha: base },
  changed_files: 1, additions: 1, deletions: 0, mergeable: true, merge_commit_sha: merge
};
const run = {
  id: 7, event: "pull_request", path: ".github/workflows/validate-registry.yml",
  status: "completed", conclusion: "action_required", run_attempt: 1, repository: repo,
  head_repository: fork, head_branch: "patch", head_sha: head, created_at: "2026-01-02", pull_requests: []
};

test("requires the exact public fork, branch, SHA, repository, event and initial validation run", () => {
  assert.ok(matches(run, pr));
  for (const change of [{ head_repository: { id: 6 } }, { head_sha: base }, { head_branch: "other" },
    { path: "other" }, { run_attempt: 2 }, { event: "pull_request_target" }, { repository: {} },
    { pull_requests: [{ number: 43 }] }, { conclusion: "success" }, { created_at: "2025-01-01" }]) {
    assert.ok(!matches({ ...run, ...change }, pr));
  }
  for (const change of [{ draft: true }, { state: "closed" }, { base: { ...pr.base, ref: "other" } }]) {
    assert.ok(!matches(run, { ...pr, ...change }));
  }
});

test("only linked same-repository intake bot runs reach the same diff inspection", () => {
  const project = { ...repo, id: 10, fork: false, private: false };
  const ref = "mcp/claim-profile-issue-41";
  const bot = { ...pr, id: 99, body: "Claim\nCloses #41", user: {id:295316864,login:"tensorblock-mcp-automation[bot]"},
    head: { repo: project, sha: head, ref }, base: { ...pr.base, repo: project } };
  const job = { ...run, actor:{id:41898282,login:"github-actions[bot]"}, head_branch:ref,
    head_repository:project, pull_requests:[{number:42,id:99}] };
  assert.ok(matches(job, bot));
  for (const change of [{ user:{} }, { body:"Closes #99" }, { draft:true },
    { head:{...bot.head, repo:{...project, full_name:"other/repo"}} }])
    assert.ok(!matches(job, {...bot,...change}));
  for (const change of [{actor:{}},{pull_requests:[]},{pull_requests:[{number:42,id:100}]}])
    assert.ok(!matches({...job,...change},bot));
  assert.match(approve(job,42,true,()=>bot,()=>false),/^skip/);
});

test("recheck only unknown mergeability, never a conflict, changed head or a POST", async () => {
  for (const [first, second, expected] of [[null,pr,1],[null,{...pr,mergeable:null},0],
    [null,{...pr,head:{...pr.head,sha:base}},0],[false,pr,0]]) {
    let reads = 0, posts = 0, waits = 0;
    const api = (path, method) => {
      if (method) return posts++;
      if (path === "/pulls/42") return reads++ ? second : {...pr,mergeable:first};
      return run;
    };
    await approveWhenReady(run,42,true,api,()=>true,()=>waits++);
    assert.equal(posts,expected);
    assert.equal(waits,first === null ? 1 : 0);
  }
});

const diff = ":100644 100644 " + base + " " + head + " M\tdocs/search.md\n";
const sidecar = ":000000 100644 " + "0".repeat(40) + " " + head + " A\tdata/server-metadata/example.json\n";
function proof({ change = diff, workflow = "dff6379b42e6fe774477e4f1e2e9d9d06bcf0310",
  parents = base + " " + head, contributorDiff = change, mismatched = false } = {}) {
  let patches = 0;
  return inspect({ ...pr, additions: 5, deletions: 1, changed_files: change.trim().split("\n").length }, (cmd, ...args) => {
    if (cmd === "fetch") return;
    if (cmd === "rev-parse") return args[0] === "FETCH_HEAD" ? merge : workflow;
    if (cmd === "show") return parents;
    if (cmd === "merge-base") return base;
    if (cmd === "diff-tree") return args.at(-1) === head ? contributorDiff : change;
    if (cmd === "diff") {
      const edit = mismatched && ++patches === 2 ? "unexpected" : "new";
      return "diff\nindex\n--- a\n+++ b\n@@ -3 +3,3 @@\n-old\n+" + edit + "\n+\n+Use `cli <name>`\n";
    }
    throw Error(cmd);
  });
}

test("multiline edits, examples, and new or updated metadata can run validation", () => {
  assert.ok(proof());
  assert.ok(proof({ change: sidecar }));
  assert.ok(proof({ change: sidecar + diff }));
  assert.ok(proof({ change: diff.replace("docs/search.md","data/server-metadata/example.json") }));
});

test("only matching regular catalog file changes under the reviewed workflow", () => {
  for (const options of [{ mismatched: true }, { workflow: head }, { parents: base + " " + merge }, { contributorDiff: sidecar + diff },
    { change: diff + diff.replace("docs/search.md", ".github/workflows/validate-registry.yml") },
    { change: diff.replace("100644", "120000") },
    { change: diff.replace("100644", "100755") }, { change: diff.replace("docs/search.md", "package.json") },
    { change: sidecar.replace("100644", "120000") }, { change: diff.replace(" M\t", " D\t") },
    { change: sidecar.replace("data/server-metadata/example.json", "docs/new.md") }, { change: "" }]) {
    assert.ok(!proof(options));
  }
});

test("dry run, stale PR, stale run and merge conflicts cannot approve; one specific POST on success", () => {
  const posted = [];
  const api = (fresh = pr, target = run) => {
    let reads = 0;
    return (path, method) => {
      if (method) return posted.push([method, path]);
      if (path === "/pulls/42") return reads++ ? fresh : pr;
      return target;
    };
  };
  assert.equal(approve(run, 42, false, api(), () => true), "eligible");
  assert.equal(approve(run, 42, true, api({ ...pr, mergeable: false }), () => true), "changed");
  assert.equal(approve(run, 42, true, api({ ...pr, head: { ...pr.head, sha: base } }), () => true), "changed");
  assert.equal(approve(run, 42, true, api(pr, { ...run, status: "queued" }), () => true), "changed");
  assert.deepEqual(posted, []);
  assert.equal(approve(run, 42, true, api(), () => true), "approved");
  assert.deepEqual(posted, [["POST", "/actions/runs/7/approve"]]);
});
