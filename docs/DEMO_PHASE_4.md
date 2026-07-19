# Demo Phase 4: owner review and GitHub issue publishing

Issue #112 adds a private, server-rendered owner workflow at `/__owner/feedback`.
It does not add a tester-to-GitHub path, place GitHub code in the Vite bundle, or
change browser-local operational storage.

## Security and operating model

Cloudflare Access must apply a separate, deny-by-default owner policy to
`demo.havencreekfamilyfarm.com/__owner/*`. The gateway then applies a second
authorization check against SHA-256 digests in the mounted owner allowlist. Owner
sessions expire after 30 minutes, use Secure/HttpOnly/SameSite=Strict cookies, and
require a per-session CSRF token for every mutation. Audit entries contain only a
stable `OWNER-…` actor ID, action, result, feedback/source IDs, issue number, and
timestamp—never the owner email or GitHub token.

Create an allowlist digest without writing the email into the repository:

```sh
printf '%s' 'owner@example.com' | tr '[:upper:]' '[:lower:]' | sha256sum
```

Put one 64-character digest (optionally prefixed with `sha256:`) per line in the
file named by `DEMO_OWNER_ALLOWLIST_FILE`. Put a fine-grained GitHub token in the
file named by `DEMO_GITHUB_TOKEN_FILE`. Restrict it to
`mna42603/Homestead_OS` with **Issues: read and write** and **Metadata: read** only.
The browser never receives either secret. Approved labels are an environment
allowlist; unapproved proposed labels are discarded.

The owner queue can filter, review, redact, reject, defer, merge duplicates, preview
the exact issue, and publish. Screenshots are viewable only in the private owner
surface and are never attached automatically. Contact details, raw browser storage,
credentials, headers, and screenshots are excluded from generated issue Markdown.
Every issue keeps source feedback IDs and a hidden provenance marker. Publication
searches for that marker before creating; a retry updates the existing issue.
Optimistic revisions prevent stale or double review mutations.

## Rotation, revocation, retention, and incident response

- Remove an owner digest and revoke their Cloudflare Access session to revoke access.
- Rotate the GitHub token at least every 90 days and immediately on suspected
  exposure; replace the secret file and restart only the gateway container.
- Review `/data/owner-audit.log` and the feedback inbox after each test round.
- Keep inbox/audit/export retention owner-defined and permission-restricted; use the
  Phase 3 delete/purge commands. Incompatible records remain on disk for recovery.
- On suspected compromise: stop the gateway, revoke the GitHub token and Access
  sessions, preserve logs/inbox read-only, inspect GitHub issue history, rotate
  secrets, then redeploy a reviewed image.
- Restrict NAS/firewall egress for the `github_egress` network to HTTPS DNS/IPs
  needed for `api.github.com`; no production Homestead, SQLite, NAS shares, backup,
  synchronization, communications, licensing, updates, or equipment endpoint is
  configured.

## Architecture report

| Boundary | Phase 4 behavior |
| --- | --- |
| Browser | Existing React app, browser-local demo adapter, same synthetic seed/reset/export |
| Tester network | Existing same-origin Access session and explicit feedback intake only |
| Owner UI | Server-rendered `/__owner/*`; separate Access policy plus hashed allowlist |
| Repositories | Versioned feedback JSON plus lazy review metadata; production repositories unchanged |
| Services/adapters | Owner review handler and fixed-repository GitHub Issues adapter |
| Mutations | CSRF-protected, revision-checked, audited; publish requires reviewed status |
| Idempotency | Source IDs deduplicated; provenance preflight updates instead of duplicates |
| Data ownership | Browser records remain tester-local; inbox/audit/secrets remain owner-controlled |
| External provider | GitHub receives only owner-approved sanitized issue title/body/labels |
| Background work | None; no polling, synchronization, or automatic publication |
| #113 compatibility | Source IDs and versioned review metadata remain exportable; conversion is still unsupported |

## Demo Parity Check

- Production components and domain behavior remain authoritative; there is no
  parallel application or new production `localStorage` authority.
- Demo schema, synthetic seed, reset, export, page IDs, feedback targets, and
  capability registry remain intact. The build and acknowledgement disclosure are
  version-bumped because feedback may now become a public issue after owner review.
- Warning, acknowledgement, browser-local storage isolation, no-silent-delete rule,
  and unsupported conversion messaging remain active on desktop and mobile.
- Tester feedback remains explicit preview/confirm. No automatic GitHub publication
  and no contact/screenshot publication was added.
- GitHub is available only from the server owner action. The fixed repository,
  label allowlist, least-privilege token file, provenance lookup, rate limit,
  revision check, audit, Markdown sanitization, and generic error handling constrain it.
- Local demo network isolation is unchanged. Hosted tester browser allowlisting is
  unchanged. The gateway has a dedicated GitHub-only egress network for owner writes.
- No production API, SQLite, sync, backup, external weather, licensing, updates,
  communications, payment, or equipment service is connected.
- Focused tests cover owner allowlists/session expiry/CSRF, queue privacy, review
  transitions, malformed-record preservation, duplicate merge/source retention,
  Markdown sanitization, label/repository restrictions, idempotent publication,
  secret-safe errors, audit privacy, and tester gateway regression.

## Desktop and mobile acceptance

The owner UI uses semantic headings, labels, native forms, visible focus behavior,
fluid grids, and a 560px single-column breakpoint without requiring JavaScript.
Validate at 1440×900 and 390×844: authorize owner, filter queue, open a report,
review, view a private screenshot, merge duplicates, preview, publish, retry publish,
and verify tester/unauthorized identities receive no owner content.

Known limitation: GitHub availability and owner Access policy must be validated on
the deployed origin with real credentials. Automated tests use an injected GitHub
transport and never contact GitHub.
