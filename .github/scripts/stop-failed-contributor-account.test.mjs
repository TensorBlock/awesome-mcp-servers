import assert from "node:assert/strict";
import test from "node:test";
import { stopFailedContributorAccount } from "./stop-failed-contributor-account.mjs";

const repository = { full_name: "TensorBlock/awesome-mcp-servers" };
const path = ".github/workflows/contributor-account.yml";
const root = `repos/${repository.full_name}/actions`;
const workflow = `${root}/workflows/contributor-account.yml`;
const event = conclusion => ({ action: "completed", repository, workflow_run: {
  id: 42, repository, path, event: "pull_request_target", status: "completed", conclusion,
} });

function stub({ active = [], state = "disabled_manually", cancelError = false, completed = true } = {}) {
  const calls = [];
  return { calls, api: async (route, method = "GET") => {
    calls.push({ route, method });
    if (route === `${workflow}/disable` && method === "PUT") return null;
    if (route === workflow) return { state };
    if (route.startsWith(`${workflow}/runs?`)) {
      return { workflow_runs: route.includes("status=queued") ? active : [] };
    }
    if (route === `${root}/runs/43/cancel` && method === "POST") {
      if (cancelError) throw new Error("Cancellation failed");
      return null;
    }
    if (route === `${root}/runs/43`) return { status: completed ? "completed" : "in_progress" };
    assert.fail(`Unexpected request: ${method} ${route}`);
  } };
}

test("successful runs and intentional skips never change anything", async () => {
  for (const conclusion of ["success", "skipped"]) {
    assert.deepEqual(await stopFailedContributorAccount({ event: event(conclusion), api: () => assert.fail("network") }), { status: "unchanged" });
  }
});

test("failures stop only the provisioning workflow, before cancelling unfinished runs", async () => {
  for (const conclusion of ["failure", "timed_out", "cancelled", "startup_failure", "action_required"]) {
    const fake = stub({ active: [
      { id: 43, path, event: "pull_request_target", status: "queued" },
      { id: 44, path: ".github/workflows/other.yml", event: "pull_request_target", status: "queued" },
    ] });
    assert.deepEqual(await stopFailedContributorAccount({ event: event(conclusion), api: fake.api }),
      { status: "stopped", failed_run: 42, cancel_requested: 1 });
    assert.deepEqual(fake.calls[0], { route: `${workflow}/disable`, method: "PUT" });
    assert.equal(fake.calls.at(-1).route, `${root}/runs/43/cancel`);
    assert.equal(fake.calls.some(call => call.route.includes("/enable")), false);
  }
});

test("other repositories, workflows and untrusted PR events cannot trigger a stop", async () => {
  for (const change of [
    e => { e.repository = { full_name: "other/repo" }; },
    e => { e.workflow_run.repository = { full_name: "other/repo" }; },
    e => { e.workflow_run.path = ".github/workflows/other.yml"; },
    e => { e.workflow_run.event = "pull_request"; },
    e => { e.workflow_run.id = "42"; },
    e => { e.workflow_run.status = "in_progress"; },
    e => { e.action = "requested"; },
  ]) {
    const payload = event("failure"); change(payload);
    await assert.rejects(stopFailedContributorAccount({ event: payload, api: () => assert.fail("network") }));
  }
});

test("an unverified stop is reported as a failure", async () => {
  const fake = stub({ state: "active" });
  await assert.rejects(stopFailedContributorAccount({ event: event("failure"), api: fake.api }), /Could not verify/);
  assert.equal(fake.calls.length, 2);
});

test("cancellation tolerates only a run that already finished", async () => {
  const active = [{ id: 43, path, event: "pull_request_target", status: "queued" }];
  const finished = stub({ active, cancelError: true });
  assert.equal((await stopFailedContributorAccount({ event: event("failure"), api: finished.api })).cancel_requested, 0);
  const running = stub({ active, cancelError: true, completed: false });
  await assert.rejects(stopFailedContributorAccount({ event: event("failure"), api: running.api }), /Provisioning disabled; cancellation unconfirmed/);
});

test("one unconfirmed cancellation does not prevent stopping the remaining runs", async () => {
  const active = [43, 44, 44].map(id => ({ id, path, event: "pull_request_target", status: "queued" }));
  const fake = stub({ active, cancelError: true, completed: false });
  let secondCancellation = 0;
  const api = (route, method) => {
    if (route === `${root}/runs/44/cancel`) {
      secondCancellation++;
      return null;
    }
    return fake.api(route, method);
  };
  await assert.rejects(stopFailedContributorAccount({ event: event("failure"), api }), /unconfirmed for runs: 43/);
  assert.equal(secondCancellation, 1);
});
