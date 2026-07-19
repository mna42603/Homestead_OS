# Protected demo deployment

Dedicated origin: `https://demo.havencreekfamilyfarm.com`.

The gateway is not published on a NAS host port. Only the `cloudflared` container can
reach it over the internal `demo_origin` network, and `cloudflared` creates the
outbound CGNAT-safe connection. Never expose gateway port 8080, Vite, the Rust API,
NAS administration, SSH, or file shares.

## Cloudflare configuration

1. Add `havencreekfamilyfarm.com` to Cloudflare without changing the existing
   `www` behavior.
2. Create a named Tunnel and publish only
   `demo.havencreekfamilyfarm.com -> http://gateway:8080`.
3. Create a Cloudflare Access self-hosted application for exactly
   `demo.havencreekfamilyfarm.com`; do not use a wildcard or Bypass policy.
4. Enable email one-time PIN and an Allow policy containing only invited tester
   email addresses. Access remains deny-by-default.
5. Set the application session to 60 minutes. Revoke Access sessions when a tester
   is revoked locally.
6. Copy `.env.example` to `.env` on the NAS and pin a reviewed cloudflared image.
   Store the Tunnel token in a permission-restricted NAS-managed secret file outside
   the repository, then set only its absolute path in `CLOUDFLARE_TUNNEL_TOKEN_FILE`.
   The container reads the mounted secret through `--token-file`; never commit it.

The origin trusts Cloudflare's authenticated email and signed-assertion headers
because the gateway has no host port and is reachable only from the tunnel container.
The browser never receives the Tunnel token, assertion secret, provider credential,
or tester email from the gateway.

## Owner workflow

Run administrative commands inside the gateway container so the same `/data` volume
is used:

```sh
docker compose run --rm gateway node access-admin.mjs invite --alias TESTER-01 --email tester@example.com --expires 2026-08-31T23:59:59Z
docker compose run --rm gateway node access-admin.mjs list
docker compose run --rm gateway node access-admin.mjs revoke --id T-XXXXXXXX
docker compose run --rm gateway node access-admin.mjs reset-invite --id T-XXXXXXXX
docker compose run --rm gateway node access-admin.mjs expire-round
docker compose run --rm gateway node access-admin.mjs disable
docker compose run --rm gateway node access-admin.mjs delete --id T-XXXXXXXX
docker compose run --rm gateway node access-admin.mjs purge-logs
```

Feedback is a separate owner-controlled inbox. These commands never read tester
browser-local operational records or production Homestead OS data:

```sh
docker compose run --rm gateway node feedback-admin.mjs list
docker compose run --rm gateway node feedback-admin.mjs export --to /data/feedback-export
docker compose run --rm gateway node feedback-admin.mjs delete --id FB-YYYYMMDD-XXXXXXXXXX
docker compose run --rm gateway node feedback-admin.mjs purge-before --date 2026-10-01T00:00:00Z
```

Before enabling owner review, create a separate Cloudflare Access policy for
`/__owner/*`, deny by default, and allow only owner identities. Mount only SHA-256
owner identity digests and a fine-grained, fixed-repository GitHub token through the
secret-file paths in `.env`. Open `https://demo.havencreekfamilyfarm.com/__owner/feedback`
to review, redact, merge, reject, defer, preview, and explicitly publish. No tester
submission publishes automatically; contact details and screenshots stay private by
default. See `docs/DEMO_PHASE_4.md` for least privilege, rotation, audit, retention,
incident response, egress restriction, and acceptance checks.

Export and review during each test round. Keep exports permission-restricted, delete
resolved reports when no longer needed, and purge before the agreed retention cutoff.
Each report and its optional embedded screenshot are removed together. Do not copy
the inbox into production data, shared tester storage, or a public location.

Add an invited email to the exact-email Cloudflare Access policy before sending the
single-use local invitation URL. On revoke, remove the email from Access, revoke the
Access user session, and run the local revoke command.

## Deploy, rollback, and emergency stop

Build and deploy with `docker compose up -d --build`. Tag every deployed commit and
retain the previous image. Roll back by checking out the previous reviewed tag and
rebuilding; browser-local records remain in each tester's browser. Disable immediately
with the admin command, then stop the tunnel container. Rotating the tunnel token and
demo hostname invalidates an exposed access path.

Cloudflare cannot erase files or screenshots already viewed. Revocation prevents
continued authorized access and future application loads.

## External verification

From a network outside the farm:

- unapproved email and forwarded URL are denied;
- each invitation is single-use, identity-bound, and expires;
- approved tester can load every route and sees alias plus Demo / Not Production;
- revoke/expiry locks the next session check without uploading or deleting records;
- second allowed device works and a third is denied by default;
- page source contains no token, email, provider credential, or production endpoint;
- `www.havencreekfamilyfarm.com` and NAS services are unchanged;
- index is no-store, hashed assets are immutable, and robots directives are noindex;
- tunnel reconnect, outage, rollback, mobile browser, and emergency disable pass.
- tester can select a target by pointer/touch and by keyboard target list without
  activating the underlying control;
- the complete feedback preview requires explicit confirmation before upload;
- accepted feedback returns an `FB-...` receipt visible in the owner `list` command;
- tunnel outage, invalid input, and rate limit retain the enriched JSON download path;
- owner export, single-record delete, and retention purge operate only on `/data/feedback`.
