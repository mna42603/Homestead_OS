# Device connection onboarding

Status: host discovery, QR sign-in and saved device checks are implemented and validated in a focused candidate. Automatic creation of customer internet connections remains unfinished. Tracks the access portion of UI-09 and acceptance issue #341. The installed guide is manual and is not evidence that these capabilities exist.

## Owner direction

The host should discover supported VPN software, recommend a suitable option when needed, and allow the household to decline a VPN. The owner already has Tailscale. Adding a device must not require creating another account for the same person. Owner confirmed no-VPN access must work on home Wi-Fi and the internet. This is a customer onboarding product requirement, not a request to configure the owner's personal domain. Customers must be able to start without a domain or gateway.

## User journey

1. Select Add a device from Home or Users & access; choose an existing household member or create an account with explicit permissions.
2. The installed host checks its supported connection providers and offers Use detected VPN, Home Wi-Fi without VPN, or This computer only. Offer guided VPN setup if none is usable. Retain an Other/manual option when detection is unavailable.
3. Show separate facts: software found, connected, private app endpoint configured, and device connection verified. Never collapse these into one green status.
4. Configure the selected path and verify its HTTPS endpoint before presenting a phone QR code. For a VPN path, guide installation/connection on the phone first. An installed host VPN does not prove the phone has it.
5. QR contains only the reviewed app address. Sign in on the phone using its user's account. Do not embed passwords, admin sessions, or permanent bearer tokens. A future pairing token would require a separate short-lived, single-use authorization design.
6. Validate sign-in and permissions, then guide one permitted workflow through save, reload, and confirmation on the host. Read-only users receive a read-only check. Offer Add to Home Screen instructions.
7. For remote-enabled profiles, repeat on cellular or a hotspot. No-VPN home-only profiles explicitly show Away access not configured; they are not failures. Permit Test later and retain pending checks.
8. Save setup progress automatically using an owned authoritative settings document. Preserve separate per-device, per-network test timestamps and manual versus observed evidence. Never infer physical acceptance from browser emulation.

## Host discovery contract

- Implement as an authenticated, setup-authorized local-service capability. Do not add sensitive network information to the public health/runtime response.
- Start with Tailscale: inspect its installed provider and bounded local status command. Query Serve configuration separately. Use fixed trusted executable paths and argument arrays, with timeouts and output limits; no user-provided shell command execution.
- Return only provider identity and normalized states needed by setup. Do not persist/log peer inventories, user identities, raw status output, keys, or credentials. Expose an endpoint only to the authorized setup flow after validating it belongs to the selected local app forwarding configuration.
- Treat not installed, stopped, signed out, connected, unsupported, permission denied, and timed out separately. Unknown is not No VPN.
- Windows VPN profiles are additional evidence, not a complete inventory of third-party or router VPNs. Multiple providers require an explicit choice. Commercial exit-node VPNs do not automatically provide device-to-host access.
- A Recheck action refreshes facts without installing software, signing into accounts, changing firewall rules, or rewriting a provider's existing configuration.

## No-VPN modes

| Choice | Intended behavior | Delivery state |
| --- | --- | --- |
| This computer only | Existing loopback app, ordinary sign-in, no network setup required | Available |
| Home Wi-Fi without VPN | Authenticated private HTTPS gateway to the loopback service; reachable by approved devices on the home network | Guided automatic setup not implemented; existing owner-configured HTTPS proxy remains supported |
| Away access without VPN | Separate explicitly selected internet-access profile, with reviewed hosting, authentication, TLS, maintenance, and cost implications | Existing-address onboarding and review-only Caddy configuration implemented; automatic customer address/service provisioning still pending |

The LAN implementation must provide a browser-trusted certificate/hostname workflow, including iOS and Android, and handle guest Wi-Fi isolation, changing host addresses, firewall scope, and host sleep. Do not tell users to ignore certificate warnings. Keep the authoritative API bound to loopback; use a separate controlled gateway consistent with the current service boundary. Do not expose a development server or create router port forwarding as a shortcut. Any automated gateway/firewall configuration needs a reviewable summary, rollback, and tests before deployment.

## Acceptance before enabling the new paths

- Authorization denies network discovery and configuration to ordinary/restricted accounts.
- Discovery covers missing/stopped/signed-out/multiple/unknown providers and timeout; no raw sensitive data is returned or logged.
- Existing unrelated Serve/proxy configuration survives onboarding and rollback.
- QR opens the intended HTTPS application, contains no credentials, and never points a phone at 127.0.0.1.
- No-VPN home Wi-Fi works with normal sign-in and permissions; unintended interfaces/public exposure remain unavailable.
- Real Edge, Chrome, and Safari devices complete the applicable tests; no-VPN Wi-Fi and VPN cellular results are recorded separately.
- Interrupted onboarding resumes from saved progress; changing network mode invalidates only affected connection checks.

References: [current connection boundary](../architecture/connected-access-v1.md), [local-service boundary](../architecture/local-service-surface-v1.md), [device worksheet](DEVICE_ACCEPTANCE_2026-09-19.md), [Tailscale CLI](https://tailscale.com/kb/1080/cli), [Serve CLI](https://tailscale.com/docs/reference/tailscale-cli/serve), [Windows VPN profiles](https://learn.microsoft.com/en-us/powershell/module/vpnclient/get-vpnconnection).


## Implementation and evidence — September 20

- Added an authenticated owner/parent-only `/api/setup/network` endpoint. It checks the standard Windows Tailscale executable with a fixed argument list, four-second timeout, 64 KiB output limit, hidden process, and no raw network output in its response or logs. Detection currently covers Tailscale only; other VPNs are explicitly not ruled out. No connection is enabled by discovery.
- Added an owned `capability.device-onboarding` setting within `hearthland.settings.v1`; autosave uses the existing atomic-write/retry boundary. QR generation is bundled locally with `qrcode` and makes no external request. Only an HTTPS origin and the fixed device-check fragment are encoded. Passwords and session tokens are never encoded.
- Device selection supports existing users, device/browser details, timestamped manual checks, invalidation on connection/account/browser changes, and reload persistence. Home and Users link to Add a device. First sign-in preserves the device-check destination.
- Added a no-VPN existing-HTTPS-address path and review-gated Caddy configuration download. This is an advanced operator handoff, not automatic customer provisioning. No public listener, firewall, DNS, VPN or gateway has been configured.
- Product decision resolved: customer-owned connection-service accounts, guided by Homestead OS. Do not replace this requirement with asking every customer to bring a domain or configure a router. No paid vendor or hosted infrastructure has been selected.

Validation: source build and focused UI candidate build; full frontend suite 917 passed / 3 existing opt-in skips; 104 Rust workspace tests, formatting and Clippy passed. Focused API candidate built and its three new discovery tests passed. Actual isolated-service discovery returned normalized Tailscale state; unsigned access returned 401 and a restricted employee returned 403 (`artifacts/network-discovery-result.json`). Candidate browser checks at 1280/768/390 passed QR gating, autosave/reload, mode invalidation, gateway review, signed-in connection check, and first-login return to device setup; discovery responses were simulated for those UI branch checks. No external requests or page errors. Narrow-screen configuration wrapping failed once, was fixed, and passed the same-width retest. Evidence: `artifacts/device-onboarding-review/result.json` and associated logs/screenshots.

Remaining: automated no-VPN customer connection provisioning; trusted end-to-end HTTPS gateway/network validation; endpoint-config discovery; other VPN providers; actual physical devices and cellular/hotspot results. Configuration generation has unit validation but a real Caddy gateway has not been deployed or acceptance-tested. These results do not close #341 or the other performance/QA stories.


Local application: focused UI and focused API installed on the existing 57353 acceptance site. Rollback UI/API copies and a consistent SQLite backup were verified. Installed migration SQL was checked against every applied checksum using the existing strict LF/CRLF compatibility rule; no schema changes were introduced. Actual Tailscale detection and signed-in device checks passed at 1280/390 with farm mutations blocked. All non-session/security tables match the pre-update backup and SQLite integrity passes. Evidence: `artifacts/device-onboarding-ui-applied.json`, `device-onboarding-api-applied.json`, `device-onboarding-db-backup.json`, `device-onboarding-live-result.json`, and `device-onboarding-data-integrity.json`. No public endpoint or VPN/gateway configuration was enabled.


## Customer-owned connection service — September 20 follow-up

Owner selected customer-owned service accounts. No personal domain or account is required from the owner to build this product flow. Added an explicit choice between an ngrok evaluation guide (service-assigned HTTPS address; no domain purchase prerequisite) and an existing connection/address. No provider is selected automatically, no paid plan is selected, and no provider account or endpoint is created by Homestead OS.

The guide covers current plan limits, browser interstitial behavior, cloud TLS termination/traffic handling, customer review, provider-owned signup and host installation/authentication, a validated loopback-only command with agent HTTP inspection disabled, address-to-QR handoff, stop instructions, background-service documentation, and Wi-Fi/cellular checks. Tokens never enter Homestead OS. The service choice and review acknowledgement use the existing owned device-setup settings. Switching providers invalidates prior address and device evidence. The public command and ngrok QR require explicit service review. Review is not proof of account activation or connectivity.

Sources verified September 20: https://ngrok.com/docs/pricing-limits/free-plan-limits, https://ngrok.com/docs/gateway/endpoints/agent-cli-quickstart, https://ngrok.com/docs/gateway/agent/cli, https://ngrok.com/docs/gateway/endpoints/http#tls, https://ngrok.com/docs/gateway/agent#running-ngrok-in-the-background, and https://developers.cloudflare.com/tunnel/get-started/. Cloudflare's published-application path requires a domain; Tailscale Funnel remains beta with bandwidth limits, so neither was silently substituted for a no-domain customer path.

This is guided provider setup, not automatic installation or account provisioning. Real ngrok tunnel, physical-device and cellular acceptance remain unperformed. Free developer-tier suitability for sustained farm usage has not been established; the UI does not promise production service levels. Existing backend/frontend regression evidence remains valid for unchanged code; this UI slice receives focused tests and browser acceptance separately.

Local UI update verified: 1,945 rollback files checked before applying focused assets; API and database unchanged. Installed 1280/390 read-only checks passed customer-service selection/review gating, existing Tailscale detection, and signed-in device check with all farm mutations blocked. Evidence: `artifacts/customer-connection-ui-applied.json`, `customer-connection-live-result.json`, `customer-connection-review/result.json`, and `customer-connection-tests.log`.


## Instruction usability repair — September 20

The prior UI tests did not establish that a new customer could follow provider installation unaided. Replaced the hidden command disclosure with six visible steps: account, Windows installation/version check, token setup, host port/start command, correct forwarding-address/QR handoff, and Wi-Fi/cellular validation. Each technical step states the expected result; Windows Store installation is the primary path. Clarifies separate provider/app accounts, token handling, skipping sample servers, leaving the foreground process open, restart behavior, and background configuration. Only optional unattended-service instructions remain collapsed.

Added eight user-reported recovery paths: failed install/unrecognized command, invalid/missing token, failed upstream or wrong app, stopped connection/restarted host, provider notice, endpoint conflict, usage quota, and cellular-only failure. Recovery guidance does not mark any device check passed or activate a service.

Validation: source/candidate builds; 11 relevant tests; 1280/768/390 browser scenarios verify required command visibility, invalid-port correction, all eight recovery choices, review revocation/reacceptance, persistence, QR/login, and a simulated 503 connection failure followed by successful retry. No page errors or external requests. Evidence: `artifacts/customer-instructions-review/result.json`, associated screenshots, `customer-instructions-browser.log`, and `customer-instructions-tests.log`. These are symptom-driven simulations and an intercepted local API failure, not executions of provider signup, installation or ngrok errors. Real provider and physical cellular validation remain open. Backend unchanged; prior Rust results were not repeated.

Provider installation and error references rechecked: https://ngrok.com/download/windows (HTTP 200), https://ngrok.com/docs/gateway/endpoints/agent-cli-quickstart, https://ngrok.com/docs/errors/err_ngrok_8012, https://ngrok.com/docs/errors/err_ngrok_105. No provider account, installed agent or public endpoint was created by this work.

Installed instruction fix: 2,023 UI rollback files verified; API/database unchanged. Live 1280/390 checks confirmed the required command and port field are visible after service review and wrong-upstream recovery is accessible, with all farm mutations blocked. Evidence: `artifacts/customer-instructions-ui-applied.json`, `customer-instructions-live-result.json`, and `customer-instruction-acceptance-summary.json`.
