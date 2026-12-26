#!/usr/bin/env node

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractAddedCatalogEntries, mergedFiles, parseAddedMarkdownEntry } from './comment-merged-pr.mjs';

export const REPOSITORY = 'TensorBlock/awesome-mcp-servers';
const API = `https://api.github.com/repos/${REPOSITORY}`;

export function newCatalogEntries(files) {
  const removed = new Set();
  for (const file of files) {
    if (!/^docs\/[^/]+\.md$/.test(file.filename ?? '')) continue;
    if (typeof file.patch !== 'string') throw new Error('Missing catalog diff; inspect the PR manually.');
    for (const line of file.patch.split(/\r?\n/)) {
      if (!line.startsWith('-')) continue;
      const entry = parseAddedMarkdownEntry(`+${line.slice(1)}`);
      if (entry) removed.add(entry.id);
    }
  }
  return extractAddedCatalogEntries(files.filter(file => /^docs\/[^/]+\.md$/.test(file.filename ?? '')))
    .filter(entry => !removed.has(entry.id));
}

async function list(request, path) {
  const result = [];
  for (let page = 1; ; page++) {
    const rows = await request(`${path}?per_page=100&page=${page}`);
    result.push(...rows);
    if (rows.length < 100) return result;
  }
}

export async function dispatchBadgePrs({ event, eventName, ref, request, send }) {
  if (event.repository?.full_name !== REPOSITORY || ref !== 'refs/heads/main') {
    throw new Error('Badge dispatch only accepts events from the catalog main branch.');
  }
  const numbers = new Set();
  if (eventName === 'push') {
    if (event.deleted || event.forced || event.ref !== ref ||
        !/^[a-f0-9]{40}$/.test(event.before ?? '') || !/^[a-f0-9]{40}$/.test(event.after ?? '') ||
        /^0+$/.test(event.before)) throw new Error('Expected a normal main push.');
    const commits = [];
    for (let page = 1; ; page++) {
      const comparison = await request(`/compare/${event.before}...${event.after}?per_page=100&page=${page}`);
      commits.push(...comparison.commits);
      if (commits.length >= comparison.total_commits) break;
      if (!comparison.commits.length) throw new Error('Incomplete push commit list.');
    }
    for (const { sha } of commits) {
      for (const pr of await list(request, `/commits/${sha}/pulls`)) {
        if (pr.merged_at && pr.base?.ref === 'main' && pr.base?.repo?.full_name === REPOSITORY && pr.merge_commit_sha === sha) {
          numbers.add(pr.number);
        }
      }
    }
  } else if (eventName === 'workflow_dispatch') {
    const input = String(event.inputs?.pull_request ?? '');
    if (!/^[1-9][0-9]*$/.test(input) || !Number.isSafeInteger(Number(input))) throw new Error('Expected one catalog PR number.');
    numbers.add(Number(input));
  } else {
    throw new Error('Unsupported dispatch event.');
  }

  const results = [];
  for (const number of numbers) {
    try {
      if (!Number.isSafeInteger(number) || number <= 0) throw new Error('Invalid catalog PR number.');
      const pr = await request(`/pulls/${number}`);
      if (!pr.merged || pr.base?.ref !== 'main' || pr.base?.repo?.full_name !== REPOSITORY) {
        throw new Error(`PR #${number} is not merged into catalog main.`);
      }
      const entries = newCatalogEntries(await mergedFiles(request, pr));
      if (!entries.length) {
        results.push({ pull_request: number, status: 'skipped_no_new_entries' });
        continue;
      }
      if (!entries.some(entry => /^https:\/\/github\.com\//i.test(entry.url) ||
        /(?:\[(?:GitHub|Repository)\]\(|\bRepository:\s+)https:\/\/github\.com\//i.test(entry.description))) {
        results.push({ pull_request: number, status: 'skipped_no_github_source' });
        continue;
      }
      await send(number);
      results.push({ pull_request: number, status: 'dispatched' });
    } catch (error) {
      results.push({ pull_request: number, status: 'failed', reason: error.message });
    }
  }
  if (results.some(result => result.status === 'failed')) {
    const error = new Error('One or more Badge tasks could not be dispatched.');
    error.results = results;
    throw error;
  }
  return results;
}

export async function sendBadgeTask(number, webhook, fetcher = fetch) {
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error('Invalid catalog PR number.');
  let url;
  try { url = new URL(webhook); } catch { throw new Error('MCP_BADGE_PR_WEBHOOK_URL is missing or invalid.'); }
  if (url.origin !== 'https://lgr.tensorblock.co' || url.username || url.password || url.hash) {
    throw new Error('Unexpected Badge agent webhook origin.');
  }
  let response;
  try {
    response = await fetcher(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ catalog_pr: number }),
    });
  } catch {
    // The URL contains a credential; do not print fetch errors or response bodies.
    throw new Error('Badge agent dispatch was not confirmed. Check Lagrange before rerunning.');
  }
  if (!response.ok) throw new Error(`Badge agent dispatch failed (HTTP ${response.status}). Check Lagrange for catalog PR #${number} before rerunning.`);
}

async function main() {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is required.');
  const request = async path => {
    const response = await fetch(`${API}${path}`, {
      redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!response.ok) throw new Error(`Catalog API read failed (HTTP ${response.status}).`);
    return response.json();
  };
  const results = await dispatchBadgePrs({
    event, eventName: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF, request,
    send: number => sendBadgeTask(number, process.env.MCP_BADGE_PR_WEBHOOK_URL),
  });
  console.log(JSON.stringify(results));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    if (error.results) console.log(JSON.stringify(error.results));
    console.error(error.message);
    process.exitCode = 1;
  });
}
