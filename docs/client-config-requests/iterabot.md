# IteraBot

## Client / Install Target Name

- **Client**: IteraBot (local-first desktop AI assistant and multi-agent harness by IteraCompute)
- **Target ID suggestion**: `iterabot`
- **Supported Transports**: `stdio`, Streamable HTTP (`http`), and legacy SSE (`sse`)

## Official Links

- Product page and downloads: https://iteracompute.com/harness/
- Windows Microsoft Store: https://apps.microsoft.com/detail/9MT45W3LQC6N
- Desktop releases (Windows, macOS, Linux): https://github.com/IteraCompute/IteraBot-Releases
- Contact: partnerships@iteracompute.com

## Expected Config Shape

IteraBot mounts custom user MCP servers per agent using standard `mcpServers` definitions for both local `stdio` commands and remote HTTP/SSE endpoints.

### Stdio Server Example

```json
{
  "mcpServers": {
    "example-server": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/allowed/dir"],
      "env": {
        "EXAMPLE_API_KEY": "your-api-key"
      }
    }
  }
}
```

### Remote HTTP / SSE Server Example

```json
{
  "mcpServers": {
    "remote-example": {
      "type": "http",
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer your-token"
      }
    }
  }
}
```

For legacy SSE endpoints, set `"type": "sse"` with the server's SSE URL and optional `headers`.

## Notes on Environment Variables, Auth, Scope, and Platforms

- **Environment variables (`env`)**: Passed directly into the spawned `stdio` child process environment without shell expansion.
- **Auth and credential handling**: Remote server credentials are supplied via `headers` (never passed on process `argv`). IteraBot supports explicit per-action approval policies and keeps server credentials managed locally.
- **Workspace / agent scope**: Custom MCP servers can be scoped per bot/workspace, and IteraBot can optionally inherit user-level CLI MCP configurations when enabled in settings.
- **Platform notes**: Available on Windows 10/11 (Microsoft Store MSIX and NSIS installer; `npx` may resolve to `npx.cmd` on Windows), macOS (Apple Silicon and Intel DMG), and Linux (AppImage / `.deb`).
