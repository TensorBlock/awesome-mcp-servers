import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalogFromMarkdown } from "../../catalog-builder/src/buildCatalog.js";
import { readMetadataSidecars } from "../../catalog-builder/src/metadata.js";
import { generateClientConfig } from "../src/generateConfig.js";

describe("dbprint install configuration", () => {
  it("launches the MCP extra with an explicit project directory", () => {
    const path = "docs/databases.md";
    const catalog = buildCatalogFromMarkdown("", new Map([[path, readFileSync(path, "utf8")]]), readMetadataSidecars());
    const entry = catalog.entries.find(item => item.id === "github-jakubro-dbprint-19e3411e")!;

    for (const client of ["claude", "cursor", "codex", "vscode"] as const) {
      const generated = generateClientConfig(entry, client);
      expect(generated.config.mcpServers[entry.id]).toEqual({
        command: "uvx",
        args: ["--from", "dbprint[mcp]", "dbprint", "serve", "--project", "/absolute/path/to/project"],
      });
      expect(generated.confidence).toBe("high");
    }
    expect(entry.auth.type).toBe("none");
  });
});
