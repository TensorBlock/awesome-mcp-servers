import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalogFromMarkdown } from "../../catalog-builder/src/buildCatalog.js";
import { readMetadataSidecars } from "../../catalog-builder/src/metadata.js";
import { generateClientConfig } from "../src/generateConfig.js";

describe("Whoosh install configuration", () => {
  it("launches the MCP extra with an explicit document directory", () => {
    const path = "docs/search.md";
    const catalog = buildCatalogFromMarkdown("", new Map([[path, readFileSync(path, "utf8")]]), readMetadataSidecars());
    const entry = catalog.entries.find(item => item.id === "github-priya-sundaram-dev-whoosh-01e64319")!;

    for (const client of ["claude", "cursor", "codex", "vscode"] as const) {
      const generated = generateClientConfig(entry, client);
      expect(generated.config.mcpServers[entry.id]).toEqual({
        command: "uvx",
        args: ["--from", "whoosh3[mcp]", "whoosh-mcp", "/absolute/path/to/documents"],
      });
      expect(generated.confidence).toBe("high");
    }
    expect(entry.auth.type).toBe("none");
  });
});
