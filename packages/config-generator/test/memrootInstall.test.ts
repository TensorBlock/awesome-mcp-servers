import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalogFromMarkdown } from "../../catalog-builder/src/buildCatalog.js";
import { readMetadataSidecars } from "../../catalog-builder/src/metadata.js";
import { generateClientConfig } from "../src/generateConfig.js";

describe("Remote endpoint install configuration", () => {
  it.each([
    ["memroot-dev-a3daa544", "https://api.memroot.dev/mcp", "oauth"],
    ["lorebo-com-get-started-5427b09c", "http://127.0.0.1:8758/mcp", "none"],
  ])("connects %s to its endpoint without rerunning setup", (id, endpoint, auth) => {
    const path = "docs/knowledge-management--memory.md";
    const catalog = buildCatalogFromMarkdown("", new Map([[path, readFileSync(path, "utf8")]]), readMetadataSidecars());
    const entry = catalog.entries.find(item => item.id === id)!;

    for (const client of ["claude", "cursor", "codex", "vscode"] as const) {
      const generated = generateClientConfig(entry, client);
      expect(generated.config.mcpServers[entry.id]).toEqual({ url: endpoint });
    }
    expect(entry.transport).toEqual(["streamable-http"]);
    expect(entry.auth.type).toBe(auth);
    expect(entry.install.env).toEqual([]);
  });
});
