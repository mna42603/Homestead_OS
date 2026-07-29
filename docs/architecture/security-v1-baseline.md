# Commercial V1 security baseline

Status: implementation baseline for #242.  This document turns ADR-0001 through ADR-0005 into the acceptance requirements for #243–#247; it does not claim that later controls are already complete.

## Assets and classification

| Class | Examples | Handling requirement | Owner |
| --- | --- | --- | --- |
| Restricted secret | passwords, bearer sessions, provider/API keys, recovery material, private keys | Hash or OS-protect; never log, export, demo, support bundle, or return after save | #243/#244 |
| Restricted private content | household identity, precise address/location, animal health/treatment, financial-adjacent records, attachment bytes | Authorize before read; minimize projections; exclude from generic diagnostics/demo | #243/#245/#246 |
| Confidential operational metadata | backup destinations, relative attachment metadata, provider health, audit facts | Context/role-scoped; redact paths and payloads from ordinary status/log surfaces | #245/#246 |
| Internal integrity data | schema versions, journal positions, operation/correlation IDs, migration/repair status | Stable and attributable; bounded, non-secret diagnostic payloads | #245/#246 |
| Public/releasable | application version, supported-platform matrix, synthetic demo data | No production record or secret may be inferred from it | #247 |

## Runtime threat model

| Boundary / abuse case | Required V1 control | Verification / owner | Residual risk |
| --- | --- | --- | --- |
| Local unauthorized Windows user reads or calls the host service | Loopback default, authenticated commands/queries, OS account/data-directory protections, no path disclosure | #243/#245/#247 | Host OS compromise remains outside application protection |
| Browser token theft or replay | Short-lived revocable sessions, rotation, expiry, logout/revocation, sensitive-action elevation; no long-lived provider secret in client | #243/#247 | Browser endpoint compromise requires owner response |
| LAN/tunnel client bypasses product authorization | Opt-in TLS/private listener only, origin/host policy, authenticated scoped session, no public port-forward claim | #245/#247 | Tunnel/proxy identity is additive, never authorization |
| Malicious/over-broad adapter response or outbound request | Consent/version, adapter destination allowlist, timeouts, bounded retry/rate limit, no secret diagnostics | ADR-0004; #244/#245 | Provider availability and accuracy remain external |
| Backup, restore, or support export leaks secrets/private content | age-encrypted archive, session/credential exclusion, redacted aggregate support bundle, restore reauthentication | #244/#246/#247 | User-selected destination security is owner responsibility |
| Demo/preview leaks production data or credentials | Demo runtime denies providers; synthetic data/gateway-only identity | ADR-0001/0005; #247 | Gateway deployment configuration remains operational boundary |
| Tampered installer/update/license artifact | Signed artifact/channel/compatibility verification and offline-safe data operations | #84/#88; #247 | Production signing identity is owner-only boundary |
| Audit/log injection or excessive telemetry | Structured non-secret event codes, input/body redaction, bounded diagnostics and correlation IDs | #246/#247 | Local operator with filesystem access can inspect local logs |

## Security requirements and verification matrix

| Story | Required control | Evidence needed |
| --- | --- | --- |
| #243 | Mounted local auth; Argon2 passwords; throttled login; session expiry/renewal/revocation; owner recovery and elevation | API/browser/replay/brute-force/restart tests; supported-session matrix |
| #244 | OS-protected credential service; opaque references only in records; replace/revoke/test/delete; backups/support/demo exclude values | keyring and redaction tests; recovery statement |
| #245 | Authenticated local API; explicit listener/origin/host/CORS policy; body limits/timeouts/concurrency; TLS-gated connected access | listener/CORS/negative-origin/API authorization tests |
| #246 | Attributable security events, correlation IDs, redacted diagnostics/support bundle, incident runbook | secret/path/payload redaction and event tests |
| #247 | Adversarial/recovery/Windows final verification and claim-to-evidence review | focused/full suite, restore/replay/permission/packaging evidence |

## Current claim audit and immediate action

- The local service is loopback-only by default. It must not be represented as LAN, tunnel, or public access until #245/#247 prove the opt-in path.
- Authentication routes are mounted in the current service, but the browser bearer-token transport, 30-day session duration, throttling, recovery, elevation, and revocation matrix are not yet V1-complete; #243 owns those controls.
- Weather keys remain in browser configuration pending #244. The product must not claim secure provider-key storage before that migration; demo/offline runtimes must continue to deny provider use.
- The API no longer exposes its data-directory path in `/api/storage`, and health/startup errors no longer log the path-bearing database error. This is the bounded immediate repair made by #242.
- Encrypted backup and secret-exclusion claims are limited to the verified backup contract; they do not imply whole-disk encryption or a completed provider-secret lifecycle.

## Scope exclusions

Offline multi-device mutation/sync, macOS packaging, public cloud collaboration, sensors, and consumer-grade public exposure are post-V1. They are not assumptions in the supported V1 threat model.
