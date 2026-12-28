# Claude Code, Windsurf, Cline, VS Code (Streamable HTTP remote MCP) client config support

Status: implemented. See [native client output](../index-api.md#native-client-output).
Source issue: https://github.com/TensorBlock/awesome-mcp-servers/issues/11485

## Client Or Install Target

Claude Code, Windsurf, Cline, VS Code (Streamable HTTP remote MCP)

## Official Docs Or Reference

https://github.com/aeuphoraex/jinxai-nexus-mcp/wiki/MCP-2.0-Gateway-and-x402

## Requested Config Shape

Original request only. For a copyable client-specific configuration, use `nativeConfig.content` from the install-config response.

```json
{
  "mcpServers": {
    "jinxai-nexus": {
      "type": "streamable-http",
      "url": "https://mcp.dubwarz.live/MCP"
    }
  }
}
```

## Notes

For remote Streamable HTTP MCP 2.0 (2025-06-18) servers like `io.github.aeuphoraex/jinxai-nexus-mcp` (`https://tensorblock.co/mcp/servers/aeuphoraex-github-io-jinxai-nexus-mcp-8522afc3`), generating ready-to-paste configs for Claude Code (`claude mcp add --transport http jinxai-nexus https://mcp.dubwarz.live/MCP`), Windsurf, Cline, and VS Code alongside Claude Desktop and Cursor avoids requiring a local stdio install command. No local environment variables are needed; discovery is unauthenticated and metered tools use HTTP 402 x402 v1 on Base USDC (`eip155:8453`).

## Implementation checklist

- Confirm the target's official MCP config file location or API endpoint.
- Map stdio server configs from generated command, args, and env values.
- Map remote server configs from generated URL values.
- Add config-generator tests for this client or install target.
- Expose the target through the HTTP API install-config endpoint after support lands.
