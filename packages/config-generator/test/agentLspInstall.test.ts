import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalogFromMarkdown } from "../../catalog-builder/src/buildCatalog.js";
import { readMetadataSidecars } from "../../catalog-builder/src/metadata.js";
import { generateClientConfig } from "../src/generateConfig.js";

describe("agent-lsp install configuration", () => {
  it("launches the published npm executable instead of a setup command", () => {
    const path = "docs/code-analysis--quality.md";
    const catalog = buildCatalogFromMarkdown("", new Map([[path, readFileSync(path, "utf8")]]), readMetadataSidecars());
    const entry = catalog.entries.find(item => item.id === "github-blackwell-systems-agent-lsp-8d30424b")!;

    for (const client of ["claude", "cursor", "codex", "vscode"] as const) {
      const generated = generateClientConfig(entry, client);
      expect(generated.config.mcpServers[entry.id]).toEqual({
        command: "npx",
        args: ["-y", "@blackwell-systems/agent-lsp"],
      });
      expect(generated.confidence).toBe("high");
    }
    expect(entry.transport).toEqual(["stdio"]);
    expect(entry.auth.type).toBe("none");
  });
});
