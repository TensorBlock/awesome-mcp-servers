#!/usr/bin/env node

import fs from "node:fs";
import { fileURLToPath } from "node:url";

const API_BASE = "https://api.github.com";
const LABEL_DEFINITIONS = {
  "needs-recheck": {
    color: "FBCA04",
    description: "Author replied; review the latest issue and linked PR together.",
  },
  "community-intake": {
    color: "C5DEF5",
    description: "Community-submitted MCP Index issue.",
  },
  "needs-triage": {
    color: "FBCA04",
    description: "Needs maintainer routing or verification.",
  },
  "priority-high": {
    color: "D73A4A",
    description: "High priority security, safety, or broken core-flow issue.",
  },
  "good-first-metadata": {
    color: "7057FF",
    description: "Good first contribution for MCP metadata cleanup.",
  },
  verification: {
    color: "0E8A16",
    description: "Needs maintainer or source verification.",
  },
};

const ROUTES = [
  {
    id: "server-submission",
    label: "server-submission",
    titlePrefixes: ["Add MCP server:", "Add server:"],
    matches: looksLikeFreeformServerSubmission,
    name: "server submission",
  },
  {
    id: "metadata",
    label: "metadata",
    titlePrefix: "Improve metadata:",
    name: "metadata improvement",
  },
  {
    id: "claim-profile",
    label: "claim-profile",
    titlePrefix: "Claim MCP profile:",
    name: "profile claim",
  },
  {
    id: "client-config",
    label: "client-config",
    titlePrefix: "Request client config support:",
    name: "client config request",
  },
  {
    id: "broken-entry",
    label: "broken-entry",
    titlePrefix: "Report broken MCP entry:",
    name: "broken entry report",
  },
];

export function routeIssue(issue) {
  const labels = new Set(labelNames(issue));
  const title = issue.title ?? "";

  return (
    ROUTES.find((route) => labels.has(route.label)) ??
    ROUTES.find((route) => routeTitlePrefixes(route).some((prefix) => title.startsWith(prefix))) ??
    ROUTES.find((route) => route.matches?.(issue)) ??
    null
  );
}

function routeTitlePrefixes(route) {
  return route.titlePrefixes ?? (route.titlePrefix ? [route.titlePrefix] : []);
}

function looksLikeFreeformServerSubmission(issue) {
  const title = issue.title ?? "";
  const body = issue.body ?? "";

  if (/^\[Add MCP Server\]/i.test(title)) return true;
  if (!/^Add\b/i.test(title)) {
    return false;
  }

  return /(?:Project URL|Server URL|Repository|Repo|Homepage|Website|Remote MCP endpoint|MCP endpoint)\s*:/i.test(body) ||
    /^\s*[-*]\s+\[[^\]]+\]\(https?:\/\/[^)]+\)\s*:/m.test(body);
}

export function labelsForIssue(issue, action = "opened", comment) {
  if (issue.pull_request || issue.state === "closed") return [];
  if (comment) {
    return comment.user?.type === "User" && comment.user.id && comment.user.id === issue.user?.id &&
      !labelNames(issue).includes("needs-recheck") ? ["needs-recheck"] : [];
  }
  const route = routeIssue(issue);
  if (!route) {
    return [];
  }

  const labels = new Set(["community-intake"]);

  if (action === "opened" || action === "reopened") {
    labels.add("needs-triage");
  }

  if (route.id === "metadata") {
    labels.add("good-first-metadata");
  }

  if (route.id === "claim-profile") {
    labels.add("verification");
  }

  if (route.id === "broken-entry" && isSafetyReport(issue.body ?? "")) {
    labels.add("priority-high");
    labels.add("verification");
  }

  return Array.from(labels).filter((label) => !labelNames(issue).includes(label));
}

export function serverIdFromProfileReference(value) {
  const reference = firstProfileReference(value);
  if (!reference) {
    return "";
  }

  try {
    const url = new URL(reference);
    const segments = url.pathname.split("/").filter(Boolean);
    const serverIndex = segments.findIndex((segment, index) => {
      return segment === "servers" && (segments[index - 1] === "mcp" || segments[index - 1] === "v1");
    });

    if (serverIndex >= 0 && segments[serverIndex + 1]) {
      return cleanServerId(segments[serverIndex + 1]);
    }

    if (url.hostname === "mcp-index.tensorblock.co" && segments[0] === "servers" && segments[1]) {
      return cleanServerId(segments[1]);
    }
  } catch {
    // Fall through to raw server id handling.
  }

  return cleanServerId(reference);
}

function firstProfileReference(value) {
  const text = value
    .trim()
    .replace(/^`+|`+$/g, "")
    .replace(/^<|>$/g, "");
  if (!text) {
    return "";
  }

  const urlMatch = text.match(/https?:\/\/\S+/i);
  const reference = urlMatch?.[0] ?? text.split(/\s+/)[0] ?? "";
  return reference.replace(/[),.;]+$/g, "");
}

function cleanServerId(value) {
  const serverId = decodeURIComponent(value)
    .trim()
    .replace(/^`+|`+$/g, "")
    .replace(/^<|>$/g, "")
    .replace(/\/+$/g, "");

  return /^[a-z0-9][a-z0-9._-]*$/i.test(serverId) ? serverId : "";
}

export function extractField(body, label) {
  const pattern = new RegExp(`(?:^|\\n)#{2,3}\\s+${escapeRegex(label)}\\s*\\n+([\\s\\S]*?)(?=\\n#{2,3}\\s+|$)`, "i");
  const match = body.match(pattern);
  if (!match) {
    return "";
  }

  return match[1]
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

function labelNames(issue) {
  return (issue.labels ?? []).map((label) => (typeof label === "string" ? label : label.name)).filter(Boolean);
}

function isSafetyReport(body) {
  return /security or safety concern/i.test(body);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const repository = process.env.GITHUB_REPOSITORY;

  if (!token || !eventPath || !repository) {
    throw new Error("GITHUB_TOKEN, GITHUB_EVENT_PATH, and GITHUB_REPOSITORY are required.");
  }

  const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
  const issue = event.issue;
  if (!issue) {
    console.log("No issue payload found; skipping.");
    return;
  }

  const route = routeIssue(issue);
  if (!route && !event.comment) {
    console.log(`Issue #${issue.number} does not match an MCP community issue form; skipping.`);
    return;
  }

  const [owner, repo] = repository.split("/");
  const request = createGitHubRequest({ token, owner, repo });
  const labelsToAdd = labelsForIssue(issue, event.action, event.comment);

  await ensureLabels(request, labelsToAdd);

  if (labelsToAdd.length > 0) {
    await request(`/issues/${issue.number}/labels`, {
      method: "POST",
      body: { labels: labelsToAdd },
    });
    console.log(`Added labels to #${issue.number}: ${labelsToAdd.join(", ")}`);
  } else {
    console.log(`No labels to add to #${issue.number}.`);
  }

}

function createGitHubRequest({ token, owner, repo }) {
  return async function request(path, options = {}) {
    const response = await fetch(`${API_BASE}/repos/${owner}/${repo}${path}`, {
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
      const error = new Error(`GitHub API ${options.method ?? "GET"} ${path} failed: ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  };
}

async function ensureLabels(request, labelNamesToEnsure) {
  for (const name of labelNamesToEnsure) {
    const definition = LABEL_DEFINITIONS[name];
    if (!definition) {
      continue;
    }

    try {
      await request(`/labels/${encodeURIComponent(name)}`);
    } catch (error) {
      if (error.status !== 404) {
        throw error;
      }

      await request("/labels", {
        method: "POST",
        body: {
          name,
          color: definition.color,
          description: definition.description,
        },
      });
      console.log(`Created missing label: ${name}`);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
