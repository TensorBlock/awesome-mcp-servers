# Broken entry report: https://docs.0xarchive.io/mcp-server

Status: needs verification
Source issue: https://github.com/TensorBlock/awesome-mcp-servers/issues/12877

## Entry Reference

https://docs.0xarchive.io/mcp-server

## Normalized Server Id

Not available

## Reported Issue Types

- Other

## Details

The 0xArchive description in docs/finance--crypto.md is out of date. It starts with "Hosted read-only market-data MCP". The server now also has tools that can change a user's webhooks and Terminal setup once the user approves them, so please remove the word "read-only".

Corrected start of the line: "Hosted market-data MCP for Hyperliquid and Lighter". The rest of the line is still right.

This is a wording correction only. The server and its link work normally.

Disclosure: 0xArchive is our product.

## Source Or Proof

https://docs.0xarchive.io/mcp-server

## Maintainer checklist

- Verify the report against the indexed profile, source project, and generated API profile.
- Check whether the fix belongs in a category markdown entry, metadata sidecar, or removal PR.
- Search the repo for duplicate project URLs before changing category docs.
- For safety or security concerns, verify with source links before exposing the profile as healthy.
- Close the source issue after the fix, removal, or no-action decision is merged.
