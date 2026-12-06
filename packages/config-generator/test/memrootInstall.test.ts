import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalogFromMarkdown } from "../../catalog-builder/src/buildCatalog.js";
import { readMetadataSidecars } from "../../catalog-builder/src/metadata.js";
import { generateClientConfig } from "../src/generateConfig.js";

describe("Memroot install configuration", () => {
  it("connects to the hosted endpoint instead of running plugin setup", () => {
    const path = "docs/knowledge-management--memory.md";
    const catalog = buildCatalogFromMarkdown("", new Map([[path, readFileSync(path, "utf8")]]), readMetadataSidecars());
    const entry = catalog.entries.find(item => item.id === "memroot-dev-a3daa544")!;

    for (const client of ["claude", "cursor", "codex", "vscode"] as const) {
      const generated = generateClientConfig(entry, client);
      expect(generated.config.mcpServers[entry.id]).toEqual({ url: "https://api.memroot.dev/mcp" });
    }
    expect(entry.transport).toEqual(["streamable-http"]);
    expect(entry.auth.type).toBe("oauth");
    expect(entry.install.env).toEqual([]);
  });
});
