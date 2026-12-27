import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalogFromMarkdown } from "../../catalog-builder/src/buildCatalog.js";
import { readMetadataSidecars } from "../../catalog-builder/src/metadata.js";
import { generateClientConfig } from "../src/generateConfig.js";

describe("Oraclebone install configuration", () => {
  it("keeps the existing entry ID and launches the maintained package's MCP executable", () => {
    const path = "docs/art-culture--media.md";
    const catalog = buildCatalogFromMarkdown("", new Map([[path, readFileSync(path, "utf8")]]), readMetadataSidecars());
    const entry = catalog.entries.find(item => item.id === "github-sapuyou45-bit-ai-divination-skills-14c07c94")!;

    for (const client of ["claude", "cursor", "codex", "vscode"] as const) {
      const generated = generateClientConfig(entry, client);
      expect(generated.config.mcpServers[entry.id]).toEqual({
        command: "uvx",
        args: ["--from", "oraclebone", "oraclebone-mcp"],
      });
      expect(generated.confidence).toBe("high");
    }
    expect(entry.links.repo).toBe("https://github.com/sapuyou45-bit/oraclebone");
    expect(entry.transport).toEqual(["stdio"]);
    expect(entry.auth.type).toBe("none");
  });
});
