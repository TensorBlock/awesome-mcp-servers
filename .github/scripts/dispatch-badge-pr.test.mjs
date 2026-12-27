import assert from 'node:assert/strict';
import test from 'node:test';
import { REPOSITORY, dispatchBadgePrs, newCatalogEntries, sendBadgeTask } from './dispatch-badge-pr.mjs';

const row = '- [Example](https://github.com/example/mcp): An MCP server.';
const files = [{ filename: 'docs/search.md', patch: `+${row}` }];
const sha = 'b'.repeat(40);
const base = { ref: 'main', repo: { full_name: REPOSITORY } };
const pr = { number: 123, merged: true, merged_at: '2026-12-10T00:00:00Z', merge_commit_sha: sha, base };
const event = { repository: { full_name: REPOSITORY }, ref: 'refs/heads/main', before: 'a'.repeat(40), after: sha };

function fixture(overrides = {}) {
  const calls = [];
  const sent = [];
  const request = async path => {
    calls.push(path);
    if (path.includes('/compare/')) return { commits: [{ sha }], total_commits: 1 };
    if (path.startsWith(`/commits/${sha}?`)) return { files: overrides.files ?? files };
    if (path.includes('/commits/')) return overrides.associated ?? [pr];
    if (path === '/pulls/123') return overrides.pr ?? pr;
    throw new Error(`Unexpected path ${path}`);
  };
  return { calls, sent, request, send: async number => { sent.push(number); } };
}

test('dispatches a merged new catalog entry using only its PR number', async () => {
  const f = fixture();
  assert.deepEqual(await dispatchBadgePrs({ ...f, event, eventName: 'push', ref: event.ref }), [{ pull_request: 123, status: 'dispatched' }]);
  assert.deepEqual(f.sent, [123]);
});

test('only dispatch hosted listings with an explicit repository, not documentation alone', async () => {
  for (const [suffix, expected] of [['', []], ['Docs: https://github.com/org/docs', []],
    ['[GitHub](https://github.com/org/server)', [123]], ['Repository: https://github.com/org/server.', [123]]]) {
    const f = fixture({ files: [{ filename: 'docs/search.md', patch: '+- [X](https://example.org): MCP. ' + suffix }] });
    await dispatchBadgePrs({ ...f, event, eventName: 'push', ref: event.ref });
    assert.deepEqual(f.sent, expected);
  }
});

test('does not dispatch direct pushes or unrelated/unmerged associated PRs', async () => {
  const f = fixture({ associated: [{ ...pr, merged_at: null }, { ...pr, merge_commit_sha: 'c'.repeat(40) }] });
  assert.deepEqual(await dispatchBadgePrs({ ...f, event, eventName: 'push', ref: event.ref }), []);
  assert.deepEqual(f.sent, []);
});

test('metadata edits, category moves, deletions and README-only changes are not new entries', () => {
  for (const changed of [
    [{ filename: 'docs/search.md', patch: `-${row}\n+${row.replace('An MCP', 'A new MCP')}` }],
    [{ filename: 'docs/old.md', patch: `-${row}` }, { filename: 'docs/new.md', patch: `+${row}` }],
    [{ filename: 'docs/search.md', patch: `-${row}` }],
    [{ filename: 'README.md', patch: `+${row}` }],
  ]) assert.deepEqual(newCatalogEntries(changed), []);
  assert.throws(() => newCatalogEntries([{ filename: 'docs/search.md' }]), /Missing catalog diff/);
});

test('manual retry verifies merged main PR and skips metadata-only changes', async () => {
  const f = fixture({ files: [{ filename: 'docs/search.md', patch: `-${row}\n+${row}` }] });
  const manual = { repository: event.repository, inputs: { pull_request: '123' } };
  assert.deepEqual(await dispatchBadgePrs({ ...f, event: manual, eventName: 'workflow_dispatch', ref: event.ref }), [{ pull_request: 123, status: 'skipped_no_new_entries' }]);
  assert.deepEqual(f.sent, []);
  await assert.rejects(dispatchBadgePrs({ ...fixture({ pr: { ...pr, merged: false } }), event: manual, eventName: 'workflow_dispatch', ref: event.ref }), error => /not merged/.test(error.results[0].reason));
});

test('rejects foreign repositories, PR events, non-main refs and force pushes', async () => {
  for (const input of [
    { event: { ...event, repository: { full_name: 'other/repo' } }, eventName: 'push', ref: event.ref },
    { event, eventName: 'pull_request', ref: event.ref },
    { event, eventName: 'push', ref: 'refs/heads/other' },
    { event: { ...event, forced: true }, eventName: 'push', ref: event.ref },
  ]) {
    const f = fixture();
    await assert.rejects(dispatchBadgePrs({ ...f, ...input }));
    assert.deepEqual(f.sent, []);
  }
});

test('deduplicates associated PRs and paginates commits and changed files', async () => {
  const sent = [];
  const request = async path => {
    if (path.startsWith('/compare/')) return path.endsWith('page=1')
      ? { commits: Array.from({ length: 100 }, (_, i) => ({ sha: String(i).padStart(40, '0') })), total_commits: 101 }
      : { commits: [{ sha }], total_commits: 101 };
    if (path.startsWith(`/commits/${sha}/`)) return [pr, pr];
    if (path.startsWith(`/commits/${sha}?`)) return { files: path.endsWith('page=1')
      ? Array.from({ length: 100 }, (_, i) => ({ filename: `other/${i}.txt` })) : files };
    if (path.startsWith('/commits/')) return [];
    if (path === '/pulls/123') return pr;
    throw new Error(path);
  };
  await dispatchBadgePrs({ event, eventName: 'push', ref: event.ref, request, send: async n => sent.push(n) });
  assert.deepEqual(sent, [123]);
});

test('sends only numeric catalog input, with no redirect or deployment checks', async () => {
  const calls = [];
  await sendBadgeTask(123, 'https://lgr.tensorblock.co/hooks/test-secret', async (url, init) => {
    calls.push({ url: url.toString(), init }); return { ok: true };
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.redirect, 'error');
  assert.deepEqual(JSON.parse(calls[0].init.body), { catalog_pr: 123 });
  await assert.rejects(sendBadgeTask('123', 'https://lgr.tensorblock.co/hooks/test-secret'), /Invalid catalog PR/);
});

test('one failed delivery does not prevent other merged PRs in the same push', async () => {
  const f = fixture({ associated: [pr, { ...pr, number: 124 }] });
  const sent = [];
  await assert.rejects(dispatchBadgePrs({
    event, eventName: 'push', ref: event.ref,
    request: path => f.request(path.replace('/pulls/124', '/pulls/123')),
    send: async number => { sent.push(number); if (number === 123) throw new Error('Dispatch unconfirmed'); },
  }), error => error.results[0].status === 'failed' && error.results[1].status === 'dispatched');
  assert.deepEqual(sent, [123, 124]);
});

test('fails closed for missing/wrong-origin webhooks and never prints the secret URL on failure', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error('https://lgr.tensorblock.co/hooks/secret'); };
  await assert.rejects(sendBadgeTask(123, undefined, fetcher), /missing or invalid/);
  await assert.rejects(sendBadgeTask(123, 'https://other.example/secret', fetcher), /origin/);
  assert.equal(calls, 0);
  await assert.rejects(sendBadgeTask(123, 'https://lgr.tensorblock.co/hooks/secret', fetcher), error => !error.message.includes('secret') && /not confirmed/.test(error.message));
  assert.equal(calls, 1);
});
