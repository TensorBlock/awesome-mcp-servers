# Broken entry report: github-outsmall-gpsr-mcp-03cbb2ad

Status: needs verification
Source issue: https://github.com/TensorBlock/awesome-mcp-servers/issues/13209

## Entry Reference

https://www.tensorblock.co/mcp/servers/github-outsmall-gpsr-mcp-03cbb2ad

## Normalized Server Id

github-outsmall-gpsr-mcp-03cbb2ad

## Reported Issue Types

- Other

## Details

1. Open the profile and select **VS Code Copilot JSON** under **Install config**.
2. The generated configuration uses a top-level `mcpServers` key. Native VS Code uses `servers` in `.vscode/mcp.json`.

Expected VS Code output for this entry:

```json
{
  "servers": {
    "github-outsmall-gpsr-mcp-03cbb2ad": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "gpsr-mcp@0.3.6"]
    }
  }
}
```

Could you update the VS Code renderer to use `servers`? The profile already generates the correct command and package version. This is a frontend export issue for the VS Code target; the server metadata, its other client configurations, and the existing profile can stay as they are.

## Source Or Proof

https://code.visualstudio.com/docs/agent-customization/mcp-servers

## Maintainer checklist

- Verify the report against the indexed profile, source project, and generated API profile.
- Check whether the fix belongs in a category markdown entry, metadata sidecar, or removal PR.
- Search the repo for duplicate project URLs before changing category docs.
- For safety or security concerns, verify with source links before exposing the profile as healthy.
- Close the source issue after the fix, removal, or no-action decision is merged.
