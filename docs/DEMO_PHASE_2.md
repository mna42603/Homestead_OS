# Demo Phase 2: protected invited-tester hosting

Issue #110 deploys the existing browser-local demo at the dedicated origin
`https://demo.havencreekfamilyfarm.com`. It does not create production accounts,
a shared demo database, or remote access to the owner's Homestead installation.

## Trust and data flow

```text
Tester browser
  | HTTPS + Cloudflare Access individual identity
  v
Cloudflare Access policy
  | outbound-established Cloudflare Tunnel
  v
cloudflared container ---- internal demo-only network ---- static/access gateway
                                                        | access records/log
                                                        | explicit feedback inbox
                                                        v
                                                   NAS demo volume

Tester operational records remain only in that tester's browser storage.
Only feedback fields and evidence explicitly previewed and confirmed by the tester
are written to the isolated NAS feedback inbox added by Phase 3.
```

The gateway has no NAS host port. The tunnel container is the only network peer that
can reach it. The gateway accepts the Cloudflare authenticated-email and signed-
assertion headers only inside that isolated origin network. It returns the browser
only a stable tester-access ID, safe alias, access-round ID, state, and expiry.

## Supported topology

| Role | Authority | Network |
| --- | --- | --- |
| Tester browser | Its own synthetic demo records | Protected dedicated HTTPS origin |
| Cloudflare Access | Authentication and edge session policy | Receives identity/network/access metadata only |
| Demo gateway | Invitation/access state, security log, explicit feedback inbox, static release | Tunnel-only internal network |
| NAS | Versioned deployment files and encrypted/permissioned demo volume | Outbound tunnel only |
| Production Homestead OS | No role in this deployment | Unreachable from demo |

Unsupported: public Vite servers, router forwarding, public NAS ports, shared group
passwords, production API/database access, shared tester operational data, offline
PWA installation, and broad parent-domain cookies.

## Demo Parity Check

- Existing production pages/components/repositories remain the same as Phase 1.
- Hosted mode adds only the same-origin `/__demo/access/session` and explicitly
  confirmed `/__demo/feedback` capabilities.
- Local preview retains `connect-src 'none'`; hosted preview uses
  `connect-src 'self'` and the runtime allowlist still blocks every other path.
- Disclosure version `2026.07.19.2` requires acknowledgement of personal access,
  sharing restrictions, unfinished software, local-data instability, and revocation.
- The persistent marker contains Demo / Not Production, build version, and safe alias.
- Revoked, expired, disabled, unauthenticated, or unreachable sessions remove the
  editable app and retain only the allowed local-export path.
- Reset/export/schema/seed behavior remains Phase 1 behavior.
- Conversion remains unsupported.
- Tester email and provider metadata are not returned to the browser context provider.
- Deployment tests cover dedicated origin, port isolation, secret exclusion, static
  build, provider disclosure, and network policy. Gateway/store tests cover URL denial,
  invitation reuse, identity binding, expiry, revocation, concurrent devices, caching,
  noindex, emergency disable, privacy-safe session output, explicit feedback intake,
  rate/size limits, retention isolation, and operational-record exclusion.
- Real CGNAT, Cloudflare policy, tunnel reconnect, external mobile, and rollback tests
  are deployment acceptance steps and require owner Cloudflare/NAS configuration.
