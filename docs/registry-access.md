# Registry access rollout

This gates the hosted data API, not the public GitHub catalog or public HTML.
It adds no billing, ownership permissions, invitations or GitHub workflow changes.

## Settings

- `REGISTRY_REQUIRE_API_KEY=true` requires credentials on the five data route
  families listed in `index-api.md`. Default off. Startup refuses enforcement
  without the existing usage validator configuration. Use exactly `true` or
  `false`, or leave it unset; empty strings and other values fail startup.
- Existing `REGISTRY_USAGE_ENABLED`, `REGISTRY_USAGE_URL` and
  `REGISTRY_USAGE_SECRET` retain their meaning. Valid personal `tbr_` keys are
  checked and counted by Forge; revoked/unknown keys return 401 and validator
  failures return 503. Keys are accepted only in the Authorization header.
- `REGISTRY_WEBSITE_SECRET` is a separate `tbw_` credential followed by 43
  base64url characters (32 random bytes). Set the same value in the website's
  **server-only** `MCP_REGISTRY_WEBSITE_SECRET` environment variable. Never reuse
  the usage service credential or a personal key. No browser bundle receives it.

The website proxy has a fixed upstream hostname and allowlisted GET paths and
parameters. It cannot proxy arbitrary URLs, return bulk files, forward browser
credentials or follow redirects. Search keeps the existing 100-result ceiling;
there is no pagination/export parameter. Responses are private/no-store so CDN
cache hits cannot bypass the origin's website limiter.

Vercel's overwritten `x-vercel-forwarded-for` supplies the visitor IP. The
website normalizes IPv4/mapped IPv4 and groups IPv6 by /64, HMACs that value with
its service credential, and sends only the marker to Registry. Registry trusts
the marker only after constant-time service authentication. Missing/malformed
markers fail closed. Do not deploy this proxy behind an untrusted IP-header
source. See [Vercel's header contract](https://vercel.com/docs/headers/request-headers).

Website requests are locally validated, so browsing does not depend on Forge.
They do not increment any person's usage. The single Registry process enforces
fixed one-minute windows: 120 website reads per visitor, at most 30 combined
profile/install-config reads per visitor, and 3,000 website reads overall. A 429
includes Retry-After. State is bounded by the global ceiling and clears each
minute. It resets on deploy and is **per replica**, so keep the current one-replica
deployment; a distributed limiter is required before scaling it. Shared-IP users
share limits, rotating networks can evade per-client limits, and the global
ceiling can throttle real visitors. This is load control, not proof of a human.

## Release order

1. Deploy Registry code with enforcement off. Keep existing optional key checks
   on. Configure the independent website credential on Registry and Vercel.
2. Deploy website proxy, caller migration and examples to preview. Verify real
   Vercel client headers (including forged-header attempts), filtering, profile
   links and all client config tabs. Preview needs server-side credentials too;
   missing configuration returns 503, never an anonymous fallback.
3. Promote the website and repeat the workflow on www.tensorblock.co/mcp. Keep
   the public API hostname in developer examples and badge URLs unchanged.
4. Communicate the external-client transition and confirm self-service GitHub
   sign-in/create/revoke still works. Open tabs with old JavaScript must reload.
   Observe anonymous data traffic before flipping the Registry flag.
5. Enable enforcement; verify missing/invalid/revoked keys get 401, valid keys
   work and count once, the website works without a browser key, public
   badge/health/category/HTML routes work, and 429 limits apply to the proxy.
   Allow previously cached anonymous responses their existing 60-second TTL.

Rollback: set `REGISTRY_REQUIRE_API_KEY=false` first. Optional validation and
website proxy continue working. Keep website credentials configured until the
website no longer uses them. No database migration or destructive rollback.

Usage logs include anonymous 401s, website 401/429s and a `website` boolean for
authenticated website requests. They contain neither credentials nor visitor
identifiers. Watch these statuses and validator failures during rollout.

The existing personal-key validator has no concurrency or rate ceiling:
well-formed random `tbr_` keys still trigger Forge validation and catalog work.
This change does not add that path, and missing/malformed keys never invoke it.
If validator abuse forces disabling usage validation, disable enforcement first
or in the same deployment; turning off enforcement alone does not stop keyed
validation calls. Disabling both restores anonymous API access as an emergency
availability rollback, not an access-control solution.

The aggregate `data/catalog.json` is a build output, not a published download.
Source entries, individual profiles and older Git revisions remain public.
API authentication does not prevent rebuilding the catalog from those sources.
