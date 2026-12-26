# Optional Registry keys: observation rollout

This slice does not require a key. Existing anonymous search, profiles and install
configs continue working. It does not introduce billing, quotas, contributor
invitations, ownership changes or any change to GitHub contributions.

## Service configuration (default off)

- `REGISTRY_USAGE_ENABLED=true`: enable optional key validation and usage events.
- `REGISTRY_USAGE_URL`: the deployed full Forge API's HTTPS
  `/v1/webhooks/registry-usage` endpoint. Required when enabled. Confirm the actual
  staging/production origin; do not point this at the private account service.
- `REGISTRY_USAGE_SECRET`: an independent, printable ASCII service credential,
  at least 32 characters, matching Forge. Never use a provider key or the
  contributor-account provisioning secret. Never expose it to browsers.

Forge needs its additive `0056_create_registry_keys.sql` migration,
`REGISTRY_KEYS_ENABLED=true`, and the same service secret. Its console route
`/registry_keys` is separately gated by the build-time
`VITE_REGISTRY_KEYS_ENABLED=true` flag. Keys belong to existing ordinary users;
the existing Clerk sign-in is reused. No new user type is introduced.

## Optional credential behavior

Send `Authorization: Bearer <tbr_...>` on these API routes:

| Route | Records counted on success |
| --- | --- |
| `/v1/servers` | Actual returned summaries, including zero |
| `/v1/servers/recent`, `/v1/servers/updated` | Actual returned summaries |
| `/v1/servers/{id}` | One |
| `/v1/servers/{id}/install-config` | One (JSON or TOML) |

Keys are accepted only in the Authorization header, not query parameters.
Malformed/unknown/revoked keys return 401. Service authentication errors,
timeouts or outages return a sanitized 503 for keyed requests. They never fall
back to anonymous access. Keyed responses are `private, no-store`; observed
data routes vary on `Authorization`, including anonymous responses. Configure any
edge cache to bypass Authorization requests if it does not honor `Vary`.
Validation of a well-formed key happens before serving successful data; malformed
queries and missing entries can still return their normal 400/404 before validation.
Requests without the header remain anonymous and do not call Forge.
Discovery, health, categories, HTML profiles and badges stay public and do not
depend on the key service.

Only the SHA-256 key hash is forwarded to Forge, along with a fixed route name,
status and record count. Forge atomically validates the key and increments UTC
daily totals per user/route. Keys do not authorize provider/model calls, wallet
operations or profile ownership. Creating another key does not create another
usage allowance.

Registry stdout emits `registry_usage` events containing only route, status,
records and whether an Authorization header was supplied. No key/hash, account
ID, IP, user agent, query or profile ID is logged. Anonymous observations are
logs only, not per-user database records. Edge-cache hits do not reach the
process. These measurements are not a complete traffic ledger or billing-grade:
an authenticated response counted before send may be disconnected in transit.
There is no retry or durable event queue in this slice.

## Rollout and rollback

1. Merge reviewed changes with all flags off. Apply the additive migration to
   an isolated staging database and deploy Forge first.
2. In staging, enable Forge, verify signed-in create/list/revoke (secret shown
   once), and confirm another user cannot revoke or list someone else's keys.
3. Verify Railway can reach the full Forge HTTPS endpoint through its WAF. Enable
   Registry observation in staging. Check anonymous compatibility, keyed usage,
   revocation, 401/503, JSON/TOML cache headers and public badge/health routes.
4. The standalone screen has its own `/registry_login` entry, TensorBlock MCP
   branding, `signup_product=mcp`, and fixed sign-in/sign-up redirects to
   `/registry_keys`. It still uses the existing Forge host and shared Clerk
   instance; authorized browser origins are unchanged. Verify a real GitHub OAuth
   round trip and a new test signup in staging before enabling the console build
   flag for external users. Local mocked browser tests do not prove OAuth works.
   Production migration, deployment and flag activation are separate actions.
5. Observe traffic before deciding limits. This is **not yet scraping prevention**:
   anonymous reads intentionally remain available. Mandatory keys need a separate
   website migration and communicated client transition first.

Rollback: disable Registry observation first, then hide the console entry and
disable Forge key routes. Leave the additive tables/data intact. Existing
Registry clients and GitHub workflows continue functioning. No destructive
migration or account rollback is needed.

Key lifecycle currently follows the ordinary backend user's active/deleted
state and explicit key revocation. Deleting only a Clerk identity does not
currently deactivate that backend user automatically; operators must revoke
its keys or deactivate the user. Do not describe this slice as complete identity
lifecycle synchronization.
