#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { slugFromUrl } from "./comment-merged-pr.mjs";
import { extractField } from "./triage-issue.mjs";

const API_BASE = "https://api.github.com";
const COMMENT_MARKER = "<!-- tensorblock-mcp-add-server-pr:v1 -->";
const DEFAULT_BASE_BRANCH = "main";

export const INTAKE_STATUS_LABELS = {
  "needs-metadata": {
    color: "F9D0C4",
    description: "Server submission needs required fields or category routing.",
  },
  duplicate: {
    color: "CFD3D7",
    description: "Server submission appears to duplicate an existing catalog entry.",
  },
  "ready-for-pr": {
    color: "0E8A16",
    description: "Server submission has a generated PR ready for maintainer review.",
  },
  "automation-blocked": {
    color: "D93F0B",
    description: "Automation generated a branch but could not complete the next GitHub action.",
  },
};

const INTAKE_STATUS_LABEL_NAMES = Object.keys(INTAKE_STATUS_LABELS);

export const CATEGORY_TO_DOCS_PATH = {
  "AI & LLM Integration": "docs/ai--llm-integration.md",
  "Art, Culture & Media": "docs/art-culture--media.md",
  "Browser Automation & Web Scraping": "docs/browser-automation--web-scraping.md",
  "Build & Deployment Tools": "docs/build--deployment-tools.md",
  "Cloud Platforms & Services": "docs/cloud-platforms--services.md",
  "Code Analysis & Quality": "docs/code-analysis--quality.md",
  "Code Execution": "docs/code-execution.md",
  "Communication & Messaging": "docs/communication--messaging.md",
  "Content Management Systems": "docs/content-management-systems-cms.md",
  "Data Analysis & Business Intelligence": "docs/data-analysis--business-intelligence.md",
  Databases: "docs/databases.md",
  "Developer Productivity & Utilities": "docs/developer-productivity--utilities.md",
  Filesystems: "docs/filesystems.md",
  "Finance & Crypto": "docs/finance--crypto.md",
  Frameworks: "docs/frameworks.md",
  Gaming: "docs/gaming.md",
  "Hardware & IoT": "docs/hardware--iot.md",
  "Healthcare & Life Sciences": "docs/healthcare--life-sciences.md",
  Infrastructure: "docs/infrastructure.md",
  "Knowledge Management & Memory": "docs/knowledge-management--memory.md",
  "Location & Maps": "docs/location--maps.md",
  "Marketing, Sales & CRM": "docs/marketing-sales--crm.md",
  "Monitoring & Observability": "docs/monitoring--observability.md",
  "Multimedia Processing": "docs/multimedia-processing.md",
  "Operating System & Command Line": "docs/operating-system--command-line.md",
  "Project & Task Management": "docs/project--task-management.md",
  "Real Estate & Home Services": "docs/real-estate--home-services.md",
  "Science & Research": "docs/science--research.md",
  Search: "docs/search.md",
  Security: "docs/security.md",
  "Social Media & Content Platforms": "docs/social-media--content-platforms.md",
  Sports: "docs/sport.md",
  "Travel & Transportation": "docs/travel--transportation.md",
  "Utilities & Helpers": "docs/utilities--helpers.md",
  "Version Control": "docs/version-control.md",
};

const DOCS_PATH_TO_CATEGORY = Object.fromEntries(
  Object.entries(CATEGORY_TO_DOCS_PATH).map(([category, docsPath]) => [docsPath, category]),
);

const ISSUE_FORM_FIELD_LABELS = [
  "Server name",
  "Project URL",
  "Best category",
  "What can an agent do with this server?",
  "Install or connection instructions",
  "Transport",
  "Auth requirements",
  "Known supported clients",
  "License",
].map(canonicalLabel);

export function parseAddServerIssue(body, issue = {}) {
  const suggestedEntry = parseSuggestedMarkdownEntry(body);
  const projectUrl = normalizeUrlField(
    firstIssueField(body, "Project URL", "Server URL", "Repository", "Repository URL", "Repository / Source URL", "Repo", "Homepage", "Homepage / Docs URL", "Website") ||
      suggestedEntry.projectUrl,
  );
  const serverName = normalizeField(
    firstIssueField(body, "Server name", "MCP Server Name", "Name") ||
      suggestedEntry.serverName ||
      serverNameFromTitle(issue.title ?? "", projectUrl) ||
      serverNameFromUrl(projectUrl),
  );
  const category = normalizeCategory(
    normalizeField(firstIssueField(body, "Best category", "Category", "Suggested category") || suggestedEntry.category),
    [issue.title, body].filter(Boolean).join("\n"),
  );
  const description = normalizeField(
    firstIssueField(body, "What can an agent do with this server?", "Description", "Description & Tools", "What it is") ||
      suggestedEntry.description ||
      (/^\[Add MCP Server\]/i.test(issue.title ?? "") &&
        body.match(/^(?:Hi maintainers!\s*)?Submitting (.+?\bMCP server\b[^\n]*?)(?=:\s*\n)/i)?.[1]) || "",
  );
  const install = normalizeField(
    firstIssueField(
      body,
      "Install or connection instructions",
      "Install",
      "Installation",
      "Connection instructions",
      "Remote MCP endpoint",
      "Remote Endpoint URL",
      "MCP endpoint",
      "Endpoint",
      "Hosted endpoint",
    ) || suggestedEntry.endpoint,
  );

  return {
    serverName,
    projectUrl,
    category,
    description,
    install,
    transport: normalizeField(extractIssueField(body, "Transport", "Transport protocol")),
    auth: normalizeField(extractIssueField(body, "Auth requirements", "Authentication requirements", "Auth", "Authentication")),
    clients: normalizeField(extractIssueField(body, "Known supported clients", "Clients", "Supported clients")),
    license: normalizeField(extractIssueField(body, "License")),
  };
}

export function validateSubmission(submission) {
  const errors = [];

  if (!submission.serverName) {
    errors.push("Server name is required.");
  }

  if (!submission.projectUrl) {
    errors.push("Project URL is required.");
  } else if (!isValidHttpUrl(submission.projectUrl)) {
    errors.push("Project URL must be a valid HTTP or HTTPS URL.");
  }

  if (!submission.description) {
    errors.push("A short description is required.");
  }

  if (!submission.category) {
    errors.push("Category is required.");
  } else if (!CATEGORY_TO_DOCS_PATH[submission.category]) {
    errors.push(`Category "${submission.category}" needs maintainer routing before a draft PR can be generated.`);
  }

  return errors;
}

export function buildIntakeLabelPlan({ issue = {}, errors = [], duplicate = null, pullRequest = null } = {}) {
  const existingLabels = new Set(labelNames(issue));
  let targetLabel = null;

  if (errors.length > 0) {
    targetLabel = "needs-metadata";
  } else if (duplicate) {
    targetLabel = "duplicate";
  } else if (pullRequest?.blocked) {
    targetLabel = "automation-blocked";
  } else if (pullRequest) {
    targetLabel = "ready-for-pr";
  }

  if (!targetLabel) {
    return {
      add: [],
      remove: [],
    };
  }

  return {
    add: existingLabels.has(targetLabel) ? [] : [targetLabel],
    remove: INTAKE_STATUS_LABEL_NAMES.filter((label) => label !== targetLabel && existingLabels.has(label)).sort(),
  };
}

export function buildMarkdownEntry(submission) {
  const description = sentence(compactText(submission.description, 360));
  return `- [${sanitizeLinkText(submission.serverName)}](${submission.projectUrl}): ${description}`;
}

export function docPathForCategory(category) {
  return CATEGORY_TO_DOCS_PATH[normalizeCategory(category)] ?? null;
}

export function appendEntryToDocs(docPath, entry) {
  const content = fs.readFileSync(docPath, "utf8");
  const nextContent = `${content.trimEnd()}\n${entry}\n`;
  fs.writeFileSync(docPath, nextContent);
}

export function findDuplicateByUrl(projectUrl, docsDir = "docs") {
  const targetUrl = canonicalizeUrl(projectUrl);

  for (const file of fs.readdirSync(docsDir).filter((name) => name.endsWith(".md")).sort()) {
    const filePath = path.join(docsDir, file);
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);

    for (const [index, line] of lines.entries()) {
      const match = line.match(/^-\s+\[[^\]]+\]\(([^)]+)\)/);
      if (!match) {
        continue;
      }

      if (canonicalizeUrl(match[1]) === targetUrl) {
        return {
          path: filePath,
          line: index + 1,
          entry: line,
        };
      }
    }
  }

  return null;
}

export function buildPrBody({ issue, submission, docPath, entry, metadataSidecar }) {
  return [
    "## Summary",
    `- add \`${submission.serverName}\` to \`${docPath}\` from community issue #${issue.number}`,
    ...(metadataSidecar ? [`- add structured metadata sidecar \`${metadataSidecar.path}\``] : []),
    "- include submitted metadata below for maintainer verification",
    "",
    "## Generated entry",
    "",
    "```md",
    entry,
    "```",
    ...(metadataSidecar
      ? [
          "",
          "## Generated metadata sidecar",
          "",
          `\`${metadataSidecar.path}\``,
          "",
          "```json",
          metadataSidecar.content.trimEnd(),
          "```",
        ]
      : []),
    "",
    "## Submitted metadata",
    "",
    ...formatSubmittedMetadata(submission),
    "",
    "This is an automated draft PR. Maintainers should verify the project URL, category, metadata, and duplicate status before merging.",
  ].join("\n").replace(/\b(close[sd]?|fix(?:es|ed)?|resolve[sd]?):?(?=\s+(?:[\w.-]+\/[\w.-]+)?#\d+|\s+https:\/\/github\.com\/)/gi, "[$1]") +
    `\n\n## Source issue\nCloses #${issue.number}`;
}

export function buildMetadataSidecar({ issue, submission }) {
  const serverId = slugFromUrl(submission.projectUrl);
  const metadata = {
    "$schema": "../../schemas/server-metadata.schema.json",
    id: serverId,
    source: {
      issue: issue.number,
      projectUrl: submission.projectUrl,
    },
    ...definedObject({
      links: buildLinkMetadata(submission.install),
      install: buildInstallMetadata(submission.install),
      transport: parseTransportMetadata(`${submission.transport}\n${submission.install}`),
      auth: buildAuthMetadata(submission.auth || submission.install),
      clients: parseListMetadata(submission.clients),
      license: normalizeMetadataScalar(submission.license),
    }),
  };

  return {
    serverId,
    path: `data/server-metadata/${serverId}.json`,
    content: `${JSON.stringify(metadata, null, 2)}\n`,
  };
}

function firstIssueField(body, ...labels) {
  for (const label of labels) {
    const value = extractIssueField(body, label);
    if (value) {
      return value;
    }
  }

  return "";
}

function extractIssueField(body, ...labels) {
  for (const label of labels) {
    const markdownField = extractField(body, label);
    if (markdownField) {
      return markdownField;
    }

    const boldField = extractBoldField(body, label);
    if (boldField) {
      return boldField;
    }

    const plainField = extractPlainField(body, label);
    if (plainField) {
      return plainField;
    }
  }

  return "";
}

function extractBoldField(body, label) {
  body = body.replace(/^\s*[-*]\s+(?=\*\*)/gm, "");
  const pattern = new RegExp(
    `(?:^|\\n)\\s*\\*\\*${escapeRegex(label)}\\s*:?\\*\\*[ \\t]*:?[ \\t]*([\\s\\S]*?)(?=\\n\\s*(?:\\*\\*[^\\n*]+\\s*:?\\*\\*\\s*:?|#{2,3}\\s+)|$)`,
    "i",
  );
  const match = body.match(pattern);
  if (!match) {
    return "";
  }

  return match[1].trim().replace(/\n\s*\n(?=```)/, "\n");
}

function extractPlainField(body, label) {
  const pattern = new RegExp(
    `(^|\\n)\\s*${escapeRegex(label)}\\s*:\\s*([^\\n]*)\\n?([\\s\\S]*?)(?=\\n\\s*(?:#{2,3}\\s+|\\*\\*[^\\n*]+\\s*:?\\*\\*\\s*:?|[A-Za-z][A-Za-z0-9 /&()._-]{1,80}:\\s*)|$)`,
    "gi",
  );

  for (const match of body.matchAll(pattern)) {
    const fieldStart = match.index + match[1].length;
    if (isInsideDifferentIssueFormField(body, fieldStart, label)) {
      continue;
    }

    return [match[2], match[3]]
      .map((value) => value.trim())
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  return "";
}

function isInsideDifferentIssueFormField(body, index, label) {
  const headings = Array.from(body.slice(0, index).matchAll(/(?:^|\n)#{2,3}\s+([^\n]+)\s*\n/g));
  const heading = headings.at(-1)?.[1];
  if (!heading) {
    return false;
  }

  const headingLabel = canonicalLabel(heading);
  return ISSUE_FORM_FIELD_LABELS.includes(headingLabel) && headingLabel !== canonicalLabel(label);
}

function parseSuggestedMarkdownEntry(body) {
  const candidates = [];
  const fencedBlocks = Array.from(body.matchAll(/```(?:md|markdown)?\s*\n([\s\S]*?)```/gi)).map((match) => match[1]);
  candidates.push(...fencedBlocks, body);

  for (const candidate of candidates) {
    const match = candidate.match(/^\s*[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*:\s*([\s\S]*?)(?=\n\s*[-*]\s+\[[^\]]+\]\(https?:\/\/|$)/m);
    if (!match) {
      continue;
    }

    const description = normalizeSuggestedDescription(match[3]);

    return {
      serverName: match[1].trim(),
      projectUrl: stripUrlPunctuation(match[2]),
      description,
      endpoint: extractMcpEndpointText(description),
    };
  }

  return {};
}

function normalizeSuggestedDescription(value) {
  return value
    .replace(/```/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMcpEndpointText(value) {
  const match = value.match(/\b(?:remote\s+)?mcp endpoint\s*:\s*(`https?:\/\/[^`]+`|https?:\/\/[^\s,.)]+)/i);
  return match ? match[1].replace(/[.;]+$/g, "").trim() : "";
}

function normalizeCategory(value, context = "") {
  return categoryFromText(value) ?? categoryFromText(context) ?? value;
}

function categoryFromText(value = "") {
  const lookupText = String(value).trim();
  if (!lookupText) {
    return null;
  }

  const docsPath = lookupText.match(/docs\/[a-z0-9-]+\.md/i)?.[0];
  if (docsPath && DOCS_PATH_TO_CATEGORY[docsPath]) {
    return DOCS_PATH_TO_CATEGORY[docsPath];
  }

  const normalizedValue = lookupText.toLowerCase();
  for (const category of Object.keys(CATEGORY_TO_DOCS_PATH)) {
    if (normalizedValue.includes(category.toLowerCase())) {
      return category;
    }
  }

  const aliasRules = [
    {
      category: "Communication & Messaging",
      patterns: [/^communication$/i],
    },
    {
      category: "Multimedia Processing",
      patterns: [/\bmultimedia\b/i, /\bimage(?:\/video)? generation\b/i],
    },
    {
      category: "Finance & Crypto",
      patterns: [
        /\bfinance\b/i,
        /\bfinancial\b/i,
        /\bdefi\b/i,
        /\bcrypto\b/i,
        /\bkyb\b/i,
        /\bofac\b/i,
        /\bsanctions?\b/i,
        /\bvat\b/i,
        /\bbank(?:ing)?\b/i,
      ],
    },
    {
      category: "Travel & Transportation",
      patterns: [/\btravel\b/i, /\btransportation\b/i, /\bflight\b/i, /\bhotel\b/i, /\bbooking\b/i],
    },
    {
      category: "Build & Deployment Tools",
      patterns: [/\bdeploy(?:ment)?\b/i, /\bbuild\b/i, /\bdocker\b/i, /\bcontainer\b/i],
    },
    {
      category: "Security",
      patterns: [/\bsecurity\b/i, /\bvulnerabilit(?:y|ies)\b/i, /\bscanner\b/i, /\bcompliance\b/i],
    },
  ];

  for (const rule of aliasRules) {
    if (rule.patterns.some((pattern) => pattern.test(lookupText))) {
      return rule.category;
    }
  }

  return null;
}

export function buildIssueComment({ issue, submission, pullRequest, duplicate, errors }) {
  if (errors?.length) {
    return [
      COMMENT_MARKER,
      "This submission needs a review before indexing:",
      ...errors.map((error) => `- ${error}`),
      "",
      "You can add details here. No separate PR is needed.",
    ].join("\n");
  }

  if (duplicate) {
    return [
      COMMENT_MARKER,
      "I found an existing entry with the same project URL, so I did not create another docs PR.",
      "",
      `Existing entry: \`${duplicate.path}:${duplicate.line}\``,
      "",
      "```md",
      duplicate.entry,
      "```",
      "",
      "If this is a different MCP server, please update the Project URL or add details that distinguish it.",
    ].join("\n");
  }

  if (pullRequest?.blocked) {
    return [
      COMMENT_MARKER,
      `I generated a docs branch for \`${submission.serverName}\`, but could not open the draft PR automatically.`,
      "",
      `We'll review the [generated changes](${pullRequest.compareUrl}). No separate PR is needed.`,
    ].join("\n");
  }

  return [
    COMMENT_MARKER,
    `Thanks! Your listing is ready for review: ${pullRequest.html_url}. No separate PR is needed.`,
  ].join("\n");
}

function normalizeField(value = "") {
  const normalized = String(value)
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();

  if (!normalized || normalized === "_No response_") {
    return "";
  }

  return normalized;
}

function normalizeUrlField(value) {
  const normalized = normalizeField(value)
    .replace(/^`+|`+$/g, "")
    .replace(/^<|>$/g, "")
    .trim();
  const url = normalized.match(/https?:\/\/[^\s`<>)]+/i)?.[0] ?? normalized;
  return stripUrlPunctuation(url);
}

function serverNameFromTitle(title, projectUrl) {
  const cleaned = title
    .replace(/^\[add mcp server\]\s*:?\s*(.+?)\s+\u2014\s+.*$/i, "$1")
    .replace(/^\[add mcp server\]\s*:?\s*/i, "")
    .replace(/^add\s+(?:mcp\s+)?server\s*:\s*/i, "")
    .replace(/^add\s+/i, "")
    .replace(/\s+(?:to|for|under)\s+.+$/i, "")
    .replace(/\s+mcp\s+server$/i, "")
    .trim();

  if (!cleaned || cleaned.toLowerCase() === title.toLowerCase()) {
    return serverNameFromUrl(projectUrl);
  }

  return cleaned;
}

function serverNameFromUrl(projectUrl) {
  if (!projectUrl) {
    return "";
  }

  try {
    const parsed = new URL(projectUrl);
    const segments = parsed.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment).replace(/\.git$/i, ""));

    if (parsed.hostname.toLowerCase().replace(/^www\./, "") === "github.com" && segments.length >= 2) {
      return `${segments[0]}/${segments[1]}`;
    }

    return segments.at(-1) || parsed.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function canonicalLabel(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function compactText(value, maxLength = 240) {
  const compacted = value
    .replace(/\s+/g, " ")
    .trim();

  if (compacted.length <= maxLength) {
    return compacted;
  }

  const slice = compacted.slice(0, Math.max(0, maxLength - 3)).trimEnd();
  const lastSpace = slice.lastIndexOf(" ");
  const wordBoundary = lastSpace > maxLength * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${wordBoundary.trimEnd()}...`;
}

function sentence(value) {
  const compacted = value.trim();
  if (!compacted) {
    return "";
  }

  return /[.!?)]$/.test(compacted) ? compacted : `${compacted}.`;
}

function formatSubmittedMetadata(submission) {
  const rows = [
    ["Install", submission.install],
    ["Transport", submission.transport],
    ["Auth", submission.auth],
    ["Clients", submission.clients],
    ["License", submission.license],
  ]
    .map(([label, value]) => [label, formatMetadataValue(label, value)])
    .filter(([, value]) => value && value !== "unknown");

  if (!rows.length) {
    return ["_No additional metadata submitted._"];
  }

  return rows.map(([label, value]) => `- **${label}:** ${value}`);
}

function formatMetadataValue(label, value) {
  return compactText(value, 500).replace(new RegExp(`^${label}:\\s*`, "i"), "");
}

function buildLinkMetadata(value) {
  const endpoint = extractEndpoint(value);
  return endpoint ? { endpoint } : null;
}

function buildInstallMetadata(value) {
  const commands = parseInstallCommands(value);
  const env = extractEnvVars(value);

  if (commands.length === 0 && env.length === 0) {
    return null;
  }

  return {
    commands,
    env,
    confidence: commands.length > 0 ? "medium" : "low",
  };
}

function parseInstallCommands(value) {
  const backtickCommands = Array.from(value.matchAll(/(?<!`)`([^`\r\n]+)`(?!`)/g))
    .map((match) => cleanMetadataLine(match[1]))
    .filter(isLikelyLaunchCommand);

  if (backtickCommands.length > 0) {
    return unique(backtickCommands);
  }

  return unique(
    value
      .split(/\r?\n/)
      .map(cleanMetadataLine)
      .filter(isLikelyLaunchCommand),
  );
}

function parseTransportMetadata(value) {
  const lower = value.toLowerCase();
  const transports = [];

  if (/\bstdio\b/.test(lower)) transports.push("stdio");
  if (/\bsse\b/.test(lower)) transports.push("sse");
  if (/\bhttp\b/.test(lower) || lower.includes("streamable")) transports.push("streamable-http");

  return transports.length > 0 ? unique(transports) : null;
}

function buildAuthMetadata(value) {
  if (!value) {
    return null;
  }

  const lower = value.toLowerCase();
  let type = "unknown";

  if (/\b(no auth|none|not required|no authentication)\b/.test(lower)) type = "none";
  else if (lower.includes("oauth")) type = "oauth";
  else if (lower.includes("api key") || lower.includes("api-key") || /\b[A-Z][A-Z0-9_]*API_KEY\b/.test(value)) {
    type = "api-key";
  }
  else if (lower.includes("bearer")) type = "bearer";

  return {
    type,
    notes: type === "none" ? [] : [compactText(value, 240)],
  };
}

function parseListMetadata(value) {
  const values = value
    .split(/[,;\n]/)
    .map(cleanMetadataLine)
    .filter(Boolean);

  return values.length > 0 ? unique(values) : null;
}

function normalizeMetadataScalar(value) {
  const normalized = compactText(value, 120);
  return normalized || null;
}

function extractEnvVars(value) {
  const matches = value.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) ?? [];
  return unique(matches.filter((match) => /^.+(?:KEY|TOKEN|SECRET|PASSWORD|ENDPOINT|URL)$/.test(match)));
}

function extractEndpoint(value) {
  const urls = value.match(/https?:\/\/[^\s`,)\]]+/gi) ?? [];
  return urls.map(stripUrlPunctuation).find(looksLikeMcpEndpoint) ?? null;
}

function cleanMetadataLine(value) {
  return value
    .trim()
    .replace(/^[-*]\s+/, "")
    .replace(/^```[a-z]*|```$/gi, "")
    .replace(/^`+|`+$/g, "")
    .replace(/^Install:\s*/i, "")
    .trim();
}

function isLikelyLaunchCommand(value) {
  return !/^MCP\s+config\s*:/i.test(value) &&
    /^(?:npx|uvx|npm|docker|node|python3?|[a-z0-9._-]*mcp)(?:\s|$)/i.test(value);
}

function stripUrlPunctuation(url) {
  return url.replace(/[.;:!?"']+$/, "");
}

function looksLikeMcpEndpoint(url) {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase().replace(/\/+$/, "");

    return hostname.startsWith("mcp.") || pathname === "/mcp" || pathname.endsWith("/mcp");
  } catch {
    return false;
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function definedObject(entries) {
  return Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== null && value !== ""));
}

function unique(values) {
  return Array.from(new Set(values));
}

function sanitizeLinkText(value) {
  return compactText(value, 120).replace(/[[\]]/g, "");
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function canonicalizeUrl(value) {
  try {
    const parsed = new URL(value.trim());
    parsed.hash = "";
    parsed.protocol = parsed.protocol.toLowerCase();
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");

    if ((parsed.protocol === "https:" && parsed.port === "443") || (parsed.protocol === "http:" && parsed.port === "80")) {
      parsed.port = "";
    }

    parsed.pathname = parsed.pathname.replace(/\.git$/i, "").replace(/\/+$/g, "");
    return parsed.toString().replace(/\/$/g, "");
  } catch {
    return value.trim();
  }
}

function writeMetadataSidecar(sidecar) {
  fs.mkdirSync(path.dirname(sidecar.path), { recursive: true });
  fs.writeFileSync(sidecar.path, sidecar.content);
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const repository = process.env.GITHUB_REPOSITORY;

  if (!token || !eventPath || !repository) {
    throw new Error("GITHUB_TOKEN, GITHUB_EVENT_PATH, and GITHUB_REPOSITORY are required.");
  }

  const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
  if (!event.issue) {
    console.log("No issue payload found; skipping.");
    return;
  }

  const [owner, repo] = repository.split("/");
  const request = createGitHubRequest({ token, owner, repo });
  const issue = await request(`/issues/${event.issue.number}`);
  if (issue.state !== "open" || issue.pull_request) return;
  const branch = `mcp/add-server-issue-${issue.number}`;
  const prior = await request(`/pulls?head=${owner}:${branch}&state=all&per_page=1`);
  if (prior.length && prior[0].state !== "open") return;
  if (prior.length) {
    const head = await request(`/commits/${prior[0].head.sha}`);
    // Preserve maintainer corrections; the reviewer will reconcile edits.
    if (!prior[0].draft || head.author?.login !== "github-actions[bot]") return;
  }
  const submission = parseAddServerIssue(issue.body ?? "", issue);
  const errors = validateSubmission(submission);

  if (errors.length > 0) {
    await applyIntakeLabelPlan(request, issue.number, buildIntakeLabelPlan({ issue, errors }));
    await upsertIssueComment(request, issue.number, buildIssueComment({ issue, submission, errors }));
    console.log(`Issue #${issue.number} cannot be converted to a draft PR: ${errors.join(" ")}`);
    return;
  }

  const duplicate = findDuplicateByUrl(submission.projectUrl);
  if (duplicate) {
    await applyIntakeLabelPlan(request, issue.number, buildIntakeLabelPlan({ issue, duplicate }));
    await upsertIssueComment(request, issue.number, buildIssueComment({ issue, submission, duplicate }));
    console.log(`Issue #${issue.number} matches an existing entry at ${duplicate.path}:${duplicate.line}.`);
    return;
  }

  const docPath = docPathForCategory(submission.category);
  const entry = buildMarkdownEntry(submission);
  const metadataSidecar = buildMetadataSidecar({ issue, submission });
  const title = `Add ${submission.serverName} MCP server`;
  const body = buildPrBody({ issue, submission, docPath, entry, metadataSidecar });

  run("git", ["config", "user.name", "github-actions[bot]"]);
  run("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  run("git", ["fetch", "origin", DEFAULT_BASE_BRANCH]);
  run("git", ["checkout", "-B", branch, `origin/${DEFAULT_BASE_BRANCH}`]);

  appendEntryToDocs(docPath, entry);
  writeMetadataSidecar(metadataSidecar);
  run("git", ["add", docPath, metadataSidecar.path]);

  if (!hasStagedChanges()) {
    console.log(`No docs changes generated for issue #${issue.number}.`);
    return;
  }

  run("git", ["commit", "-m", title]);
  run("git", ["push", "--force-with-lease", "origin", `HEAD:${branch}`]);

  let pullRequest;
  try {
    pullRequest = await createOrUpdatePullRequest(request, {
      owner,
      branch,
      title,
      body,
    });
  } catch (error) {
    if (!isPullRequestCreationBlocked(error)) {
      throw error;
    }

    const compareUrl = `https://github.com/${owner}/${repo}/compare/${DEFAULT_BASE_BRANCH}...${branch}?expand=1`;
    const blockedPullRequest = {
      blocked: true,
      branch,
      compareUrl,
    };

    await applyIntakeLabelPlan(
      request,
      issue.number,
      buildIntakeLabelPlan({
        issue,
        pullRequest: blockedPullRequest,
      }),
    );
    await upsertIssueComment(
      request,
      issue.number,
      buildIssueComment({
        issue,
        submission,
        pullRequest: blockedPullRequest,
      }),
    );
    console.log(`Generated branch ${branch} for issue #${issue.number}, but Actions cannot create pull requests.`);
    console.log(formatGitHubError(error));
    return;
  }

  await applyIntakeLabelPlan(request, issue.number, buildIntakeLabelPlan({ issue, pullRequest }));
  await upsertIssueComment(request, issue.number, buildIssueComment({ issue, submission, pullRequest }));
  console.log(`Created or updated draft PR ${pullRequest.html_url} for issue #${issue.number}.`);
}

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit" });
}

function hasStagedChanges() {
  try {
    execFileSync("git", ["diff", "--cached", "--quiet"], { stdio: "ignore" });
    return false;
  } catch {
    return true;
  }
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

async function createOrUpdatePullRequest(request, { owner, branch, title, body }) {
  const query = new URLSearchParams({
    head: `${owner}:${branch}`,
    state: "open",
  });
  const existingPulls = await request(`/pulls?${query.toString()}`);
  const existingPull = existingPulls[0];

  if (existingPull) {
    return request(`/pulls/${existingPull.number}`, {
      method: "PATCH",
      body: { title, body },
    });
  }

  return request("/pulls", {
    method: "POST",
    body: {
      title,
      body,
      head: branch,
      base: DEFAULT_BASE_BRANCH,
      draft: true,
      maintainer_can_modify: true,
    },
  });
}

function labelNames(issue) {
  return (issue.labels ?? []).map((label) => (typeof label === "string" ? label : label.name)).filter(Boolean);
}

async function applyIntakeLabelPlan(request, issueNumber, plan) {
  await ensureIntakeLabels(request, plan.add);

  for (const label of plan.remove) {
    try {
      await request(`/issues/${issueNumber}/labels/${encodeURIComponent(label)}`, {
        method: "DELETE",
      });
    } catch (error) {
      if (error.status !== 404) {
        throw error;
      }
    }
  }

  if (plan.add.length > 0) {
    await request(`/issues/${issueNumber}/labels`, {
      method: "POST",
      body: {
        labels: plan.add,
      },
    });
  }
}

async function ensureIntakeLabels(request, labels) {
  for (const label of labels) {
    const definition = INTAKE_STATUS_LABELS[label];
    if (!definition) {
      continue;
    }

    try {
      await request(`/labels/${encodeURIComponent(label)}`);
    } catch (error) {
      if (error.status !== 404) {
        throw error;
      }

      await request("/labels", {
        method: "POST",
        body: {
          name: label,
          color: definition.color,
          description: definition.description,
        },
      });
    }
  }
}

function isPullRequestCreationBlocked(error) {
  if (error?.status !== 403) {
    return false;
  }

  const message = `${error.data?.message ?? ""} ${JSON.stringify(error.data?.errors ?? [])}`;
  return /not permitted to create|Resource not accessible by integration|pull request/i.test(message);
}

function formatGitHubError(error) {
  if (!error?.data) {
    return error?.message ?? String(error);
  }

  return `${error.message}: ${JSON.stringify(error.data)}`;
}

async function upsertIssueComment(request, issueNumber, body) {
  const comments = await request(`/issues/${issueNumber}/comments?per_page=100`);
  const existing = comments.find((comment) => comment.user?.type === "Bot" && comment.body?.startsWith(COMMENT_MARKER));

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
