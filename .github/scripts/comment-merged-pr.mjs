#!/usr/bin/env node

import { createHash } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const API_BASE = "https://api.github.com";
const WEB_PROFILE_BASE_URL = "https://tensorblock.co/mcp/servers";
const REPO_URL = "https://github.com/TensorBlock/awesome-mcp-servers";
const COMMENT_MARKER = "<!-- tensorblock-mcp-merge-follow-up:v1 -->";
const MAX_ENTRIES_IN_COMMENT = 10;

export function extractAddedCatalogEntries(files) {
  const entriesById = new Map();

  for (const file of files) {
    const sourcePath = file.filename ?? file.path;
    if (!sourcePath?.startsWith("docs/") || !sourcePath.endsWith(".md") || !file.patch) {
      continue;
    }

    for (const line of file.patch.split(/\r?\n/)) {
      const entry = parseAddedMarkdownEntry(line);
      if (!entry) {
        continue;
      }

      entriesById.set(entry.id, {
        ...entry,
        sourcePath,
      });
    }
  }

  return Array.from(entriesById.values()).sort((left, right) => left.name.localeCompare(right.name));
}

export function parseAddedMarkdownEntry(line) {
  const match = line.match(/^\+-\s+\[([^\]]+)\]\(([^)]+)\)(.*)$/);
  if (!match) {
    return null;
  }

  const [, rawName, rawUrl, rawRemainder] = match;
  const name = rawName.trim();
  const url = rawUrl.trim();
  const description = parseDescriptionRemainder(rawRemainder);

  if (!name || !url || !description) {
    return null;
  }

  try {
    return {
      id: slugFromUrl(url),
      name,
      url,
      description,
    };
  } catch {
    return null;
  }
}

export function sourceIssue(pr, repository) {
  if (!pr.merged || pr.base.ref !== "main" || pr.head.repo?.full_name !== repository) return null;
  const match = /^mcp\/add-server-issue-([1-9]\d*)$/.exec(pr.head.ref);
  if (!match || pr.user.id !== 295316864 || pr.user.login !== "tensorblock-mcp-automation[bot]") return null;
  const source = match[1];
  return pr.body?.split(/\r?\n/).some(line =>
    line === `Closes #${source}` || line === `https://github.com/${repository}/issues/${source}`
  ) ? Number(source) : null;
}

export function buildMergedPrComment({ pullRequest, entries }) {
  const visibleEntries = entries.slice(0, MAX_ENTRIES_IN_COMMENT);
  const omittedCount = Math.max(0, entries.length - visibleEntries.length);

  return [
    COMMENT_MARKER,
    `Thanks! #${pullRequest.number} is merged. Your MCP profile will be available after deployment:`,
    "",
    ...visibleEntries.map((entry) => `- [${entry.name}](${webProfileUrl(entry.id)})`),
    ...(omittedCount > 0 ? [`- _${omittedCount} additional profile${omittedCount === 1 ? "" : "s"} omitted_`, ""] : []),
    `TensorBlock provides free indexing, install configs, a hosted registry API and public profiles. Please [star the repo](${REPO_URL}) if helpful.`,
  ].join("\n");
}

function parseDescriptionRemainder(raw) {
  const remainder = raw.trim();
  const explicitSeparator = remainder.match(/^.*?(?::\s*|(?:^|\s)[-\u2014\u2013]\s+)(.+)$/u);
  const description = explicitSeparator ? explicitSeparator[1].trim() : remainder.trim();

  return /[\p{L}\p{N}]/u.test(description) ? description : "";
}

export function slugFromUrl(url) {
  const canonicalUrl = canonicalizeUrl(url);
  const parsed = new URL(canonicalUrl);
  const hostname = parsed.hostname;
  const githubMatch = hostname.toLowerCase() === "github.com"
    ? parsed.pathname.match(/^\/([^/]+)\/([^/]+)/)
    : null;
  const readableSlug = githubMatch ? githubSlug(githubMatch) : domainSlug(hostname, parsed.pathname);
  const hash = createHash("sha256").update(canonicalUrl).digest("hex").slice(0, 8);

  return `${readableSlug}-${hash}`;
}

function canonicalizeUrl(url) {
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.protocol = parsed.protocol.toLowerCase();
  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");

  if ((parsed.protocol === "https:" && parsed.port === "443") || (parsed.protocol === "http:" && parsed.port === "80")) {
    parsed.port = "";
  }

  return parsed.toString();
}

function githubSlug(githubMatch) {
  const [, owner, repo] = githubMatch;
  return `github-${owner}-${repo.replace(/\.git$/i, "")}`
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function domainSlug(hostname, pathname) {
  const parts = [hostname, pathname]
    .join("/")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  return parts || "unknown-server";
}

function webProfileUrl(serverId) {
  return `${WEB_PROFILE_BASE_URL}/${encodeURIComponent(serverId)}`;
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const repository = process.env.GITHUB_REPOSITORY;

  if (!token || !eventPath || !repository) {
    throw new Error("GITHUB_TOKEN, GITHUB_EVENT_PATH, and GITHUB_REPOSITORY are required.");
  }

  const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
  const pullRequest = event.pull_request;

  if (!pullRequest?.merged) {
    console.log("Pull request is not merged; skipping follow-up comment.");
    return;
  }

  const [owner, repo] = repository.split("/");
  const request = createGitHubRequest({ token, owner, repo });
  const files = await request(`/pulls/${pullRequest.number}/files?per_page=100`);
  const entries = extractAddedCatalogEntries(files);

  if (!entries.length) {
    console.log(`No added docs catalog entries found for PR #${pullRequest.number}; skipping.`);
    return;
  }

  const body = buildMergedPrComment({
    pullRequest: {
      number: pullRequest.number,
      title: pullRequest.title,
      html_url: pullRequest.html_url,
    },
    entries,
  });

  const target = sourceIssue(pullRequest, repository) ?? pullRequest.number;
  await upsertIssueComment(request, target, body);
  console.log(`Posted TensorBlock MCP Index follow-up for PR #${pullRequest.number}.`);
}

function createGitHubRequest({ token, owner, repo }) {
  return async function request(pathname, options = {}) {
    const response = await fetch(`${API_BASE}/repos/${owner}/${repo}${pathname}`, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const text = await response.text();
    const data = text ? JSON.parse(text) : null;

    if (!response.ok) {
      const error = new Error(`GitHub API ${options.method ?? "GET"} ${pathname} failed: ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  };
}

async function upsertIssueComment(request, issueNumber, body) {
  let existing;
  for (let page = 1; ; page++) {
    const comments = await request(`/issues/${issueNumber}/comments?per_page=100&page=${page}`);
    existing = comments.find(c => c.user?.type === "Bot" && c.body?.startsWith(COMMENT_MARKER));
    if (existing || comments.length < 100) break;
  }

  if (existing) {
    if (existing.body === body) return;
    await request(`/issues/comments/${existing.id}`, {
      method: "PATCH",
      body: { body },
    });
    return;
  }

  await request(`/issues/${issueNumber}/comments`, {
    method: "POST",
    body: { body },
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
