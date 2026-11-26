# Physical device acceptance worksheet

Status: prepared, not passed. The current working tree is still in implementation. Reviewed UI slices have been installed locally, while the unfinished performance/API working tree has not been deployed wholesale. Use a validated unpublished package and record its SHA-256 before running the final gate. Issue #341 remains open.

The owner identified these available devices on September 19. The owner confirmed Edge on Windows, Chrome on Android phone, and Safari on MacBook/iPhone. An Android tablet is also available, with Chrome planned. Exact versions, device models and network conditions have not been recorded.

| Device | Browser to check | Actual OS/browser version | Result |
| --- | --- | --- | --- |
| Second Windows device / laptop | Edge | Pending | Not run |
| Android phone | Chrome | Pending | Not run |
| Apple MacBook | Safari | Pending | Not run |
| iPhone 11 | Safari | Pending | Not run |
| Android tablet | Chrome (planned) | Pending | Not run |

## Before testing

- Record package hash, installation/build identifier, dataset profile and actual device/browser versions.
- Keep synthetic 100k/million-observation fixtures separate from the user's acceptance farm.
- Use the application's existing supported private-access configuration. `127.0.0.1` addresses only the device running the host; it is not a phone or second-computer address. Do not expose a new public endpoint for these checks.
- MacBook and phones are browser clients. This worksheet does not assert that a native macOS package exists.

## Run on each available device

1. Record five cold and twenty warm sign-in samples. Capture first visible page, first real work rows, and time until Create/Open/Complete actions respond. Record connection type and whether host/OS/browser caches were cold. These sample counts do not establish p95; that claim requires at least 100 samples.
2. Open Tasks, load another page, change filters, open completed history, and move Calendar between weeks. A partial page must show its loading/retry/load-more state rather than implying a complete history.
3. Create and edit one synthetic manual Task, confirm its Calendar timing, complete it once from Home, then reload. Verify one completion and the linked Schedule. Exercise assigned checklist work with a restricted account; verify that another person's private work is unavailable.
4. Create and edit an Event. Disconnect during a save, retain the form entry, reconnect, retry the pending save from the dialog, and verify one saved record. Record any lost entry or duplicate.
5. Use touch, rotation, the onscreen keyboard, focus/back navigation, and dialogs. Check that Save, Close and Retry remain reachable without horizontal scrolling. Test Calendar's tablet layout separately; phone emulation does not satisfy physical tablet acceptance.
6. Open source work, record completion once, and check the source history and next occurrence. Repeat verification/reopen scenarios on disposable records. Record any duplicate or changed historical entry.
7. Start an export, cancel it, then complete a fresh export. Verify that cancellation produces no download and does not finalize package history. Record elapsed time, stalls and memory symptoms.

For each failure, record the step, expected/actual behavior, timestamp, build, device, browser and connection. Retest after a fix on the same device. Keep credentials and private farm details out of shared evidence.

## Acceptance gates

### Inside and outside the house

The owner requires access inside and outside the house. The owner confirmed both around-property and away-from-home use; collect evidence for both paths without treating remote setup as complete.

- On home Wi-Fi, use the configured private host address on a second computer, phone, and tablet. The existing loopback link is host-only.
- Around the property, check actual working locations and record usable Wi-Fi or cellular coverage. Complete and reload a disposable Task while connected.
- Away from home, disable phone Wi-Fi and repeat sign-in, Task completion, Calendar readback, and sign-out over the approved private connection. Confirm one completion on the host.
- Disconnect before saving and while saving, then reconnect. Verify honest connection status, no false success, and no duplicate. The current client has no offline work queue or later reconciliation; do not promise offline field operation.
- Check behavior while the host is unavailable and after it resumes. A running, reachable host is required. Record connectivity and host availability separately from application failures.
- Private connection configuration, HTTPS/host policy, and physical results remain unverified. This requirement does not authorize public forwarding or change the local-first trust boundary.

Do not infer physical-device acceptance from desktop viewport tests. The unresolved history, stress, attachment/backup and all-module UAT gates in [the implementation log](PERFORMANCE_IMPLEMENTATION_2026-09-19.md) remain prerequisites for final acceptance. A successful device smoke check is useful evidence but does not close all twelve stories.


## Owner update — September 20

No private Homestead OS client address is configured yet. The test devices can use the home network, and cellular and phone hotspots are available for off-property checks. Network availability is confirmed; application reachability is not.

Next prerequisite: choose/configure the separate owner-operated private mesh/VPN or HTTPS proxy to the loopback service. Keep one private application URL for both Wi-Fi and cellular tests where supported. Record that address privately, then test home Wi-Fi, phone cellular with Wi-Fi disabled, and a laptop/tablet on a cellular hotspot. The host must remain running and connected. No router forwarding or new application listener has been configured.


### Private access setup follow-up — 2026-09-20 (#341)

Owner confirms Tailscale is already available. A private Homestead OS address and physical-device acceptance results are still pending. Setup > Network & data now asks about an existing VPN and offers Tailscale, another private VPN, no/unsure, and host-only paths. The guide includes official installation/plan links, existing Serve configuration review, a validated local-port command, HTTPS certificate-name disclosure, troubleshooting, and home Wi-Fi/cellular/hotspot acceptance checks. Browser online status is not represented as verified VPN access. Guide answers are temporary and explicitly labeled; no storage authority, farm writes, VPN configuration, or external integration was added.

Validation: both source and focused UI candidate builds passed; two command/host validation tests passed; read-only Chromium checks passed at 1280, 768, and 390 px for all paths, invalid port suppression, no horizontal overflow, and no page errors. Rust unchanged; prior Rust checks were not repeated. Physical Windows/Edge, Android/Chrome, MacBook/Safari, iPhone 11/Safari, and Android-tablet/Chrome checks remain open. No performance story is closed by this UI work.


### Customer device onboarding implementation

See [device onboarding implementation and evidence](DEVICE_CONNECTION_ONBOARDING_2026-09-20.md). Host Tailscale detection, QR sign-in, and saved manual checks are implemented. No-VPN access must cover home Wi-Fi and internet for customers starting without a domain; automatic connection-service provisioning is still pending. Existing-address and advanced configuration flows do not fulfill that final automation requirement. Physical device and internet acceptance remain open.


### Customer-owned service model selected

Owner selected customer-owned connection-service accounts guided by Homestead OS. Added explicit ngrok evaluation and existing-service choices, provider traffic/plan review, guarded host command instructions, persisted choice, and QR handoff. Source/focused candidate builds and 11 relevant tests passed; browser checks passed at 1280/768/390 with no page errors or external requests. See DEVICE_CONNECTION_ONBOARDING_2026-09-20.md for limitations and sources. Provider account creation, host installation/activation and real tunnel/cellular acceptance remain manual and unverified; no paid plan, provider account, or public endpoint was created. Backend unchanged in this slice, so prior Rust validation was not repeated.
