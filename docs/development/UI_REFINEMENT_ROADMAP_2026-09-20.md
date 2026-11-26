# UI refinement implementation roadmap

Owner authorized implementation September 20, 2026. Supports the September 21 noon demonstration and continues afterward. Related issue: #340 (workflow simplification); quality tracking: #59. Existing performance/QA issues #330–#341 remain open. This document supersedes an informal list of suggestions; the [process audit](PROCESS_SIMPLIFICATION_2026-09-20.md) supplies the findings.

## Delivery order and acceptance

| ID | Work | Concrete acceptance | Status |
| --- | --- | --- | --- |
| UI-01 | Consistent process buttons | Setup, creation, planning, and completion use shared height, spacing, text/icon sizing, primary/secondary/destructive roles, focus, and disabled states. No clipped labels or unreachable actions at desktop/phone widths. Navigation tabs, map handles, and selection cards retain their distinct purpose. | Implemented for semantic actions and shared action rows; representative browser checks passed; full physical acceptance pending |
| UI-02 | Predictable action placement and save feedback | One clearly identified next action per step; supporting actions stay together. Save/saving/retry and validation are adjacent to the action. No loss of entered work on failure. | Pre-save summaries and error retention implemented across the reviewed paths; broader failure UAT remains open |
| UI-03 | Setup without page switching | Enter and verify the exact location input beside Weather, map, and growing lookup. Required consent stays beside the service. Advanced provider choices remain optional. No service is silently approved. | Map, growing lookup inputs, consent placement, and optional Weather provider selection implemented; local browser acceptance passed |
| UI-04 | Short creation paths | Task, event, animal, group, asset, Inventory item, and location require only truthful essentials. Optional detail stays available; next steps retain the selected item and draft. | Quick assignment, Inventory stock/location handoffs, short asset entry, and livestock group review implemented; existing short individual/event paths retained |
| UI-05 | Garden planning | Select area and crop, review proposed dates and selected work, then explicitly accept. Advanced spacing/diagnostics/lifecycle detail does not interrupt the core path. Actual source history stays correct. | Short crop path, optional placement/timeline detail, explicit work review implemented; synthetic acceptance/reload passed |
| UI-06 | Work and recurring plans | Plain-language summary of what happens, when, who handles it, and what approval is required. Existing source overrides and completed history survive edits and retries. | Maintenance and Task previews implemented; maintenance creation/save passed; historical/source-override and physical UAT remain open |
| UI-07 | Homeschool prerequisites | Create missing year/resource/course prerequisites in context; preserve entries across failures; preview sessions and dates before acceptance. | In-place year, learner, resource and plan prerequisites; date/session review and acceptance implemented; synthetic acceptance/reload passed |
| UI-08 | Expenses and evidence | Short manual-entry path; receipt evidence and allocations available when needed; explicit review before posting; clear follow-up. Export has honest progress/recovery. | Short entry, optional evidence/detail/allocation, visible confirmation summary and change invalidation implemented; save/reload passed; bounded-memory exports remain separate |
| UI-09 | People, access, and recovery | Clear role meanings, explicit sensitive actions, understandable sign-in/reconnect/recovery. Both property and away-from-home access are requirements. | Role/access review implemented; actual private connection and physical devices still require owner checks |
| UI-10 | Complete acceptance | Full representative workflows on isolated sample records, desktop/phone/tablet layouts, keyboard and touch, failure/retry/reload, and same-device retests. Actual devices and remote access recorded separately from emulation. | In progress; not signed off |

## Shared process action standard

- Use the existing `controlSystem.ts` role vocabulary. A process action has a 44 px minimum height, 9 px corner radius, 14 px semibold text, 18 px icons, consistent horizontal padding, and 8 px icon/text spacing. Text may wrap rather than clip. Equal height does not require every label to have equal width.
- Primary: the principal next action. Secondary: cancel/back/supporting work. Destructive: delete/remove/archive where applicable, with the existing confirmation and permissions retained. Do not infer a destructive role merely from position.
- Native buttons retain their type, disabled behavior, accessible name, and handler. Standardization must not turn a non-submit button into a submit action.
- Preserve visible focus, hover, disabled, busy, retry, and validation states. Do not rely solely on color. Touch targets remain at least 44 px.
- New/adopted workflow actions opt in with `data-process-action`; existing `.primary`, `.danger`, and `control-*` classes continue to communicate meaning. Selection cards, tabs, map vertices, and viewport tools are separate controls.
- Remove conflicting local rules as screens are migrated. A scoped compatibility stylesheet temporarily overrides legacy visual declarations only on opted-in actions; it must not restyle every button on the page.

## Batch rules

1. Record the process and expected reduction in choices/page switches.
2. Preserve existing uncommitted work and data authorities.
3. Implement in main source; move only the reviewed UI slice to the separate local-site candidate.
4. Build and run relevant regression tests. Browser acceptance must include actual computed styling and at least one real save/reload path when behavior changes.
5. Visually inspect changed layouts. Keep large fixtures separate from the user farm.
6. Apply only a verified local UI candidate with a hash-verified rollback copy. Record the installed result and remaining limits here.

No release, installer, external deployment, new provider, public network listener, or claim of full performance/device completion is authorized by this roadmap.

## Evidence ledger

Previous batch: 908 frontend tests passed, three opt-in skipped; isolated map/task/Inventory workflows passed at 1280 and 390 px. Installed UI checks passed without farm writes. See the linked process audit for exact artifacts and scope.

September 20, UI-01 first implementation slice: 33 explicitly selected primary, secondary, and destructive process buttons now share the scoped standard in main source and the focused local-site candidate. This is partial adoption, not an all-screen completion claim. Navigation tabs and map manipulation controls were not migrated. Remaining action rows and semantic roles require a page-by-page review.

Validation: main production build and focused-candidate TypeScript/Vite build passed. Six relevant tests across four files passed (`artifacts/ui-controls-tests.log`). Final candidate browser checks passed at 1280 and 390 px: computed height/font/radius/contrast checks on visible adopted actions, map autosave/reload, task assignment/date persistence, Inventory stock handoff/reload, and interrupted Inventory reload recovery. No page errors or external requests. Evidence: `artifacts/process-controls-review/candidate-result.json`; phone task dialog visually inspected. Tablet, keyboard traversal, every planning process, and physical-device acceptance remain pending.

Local application uses the UI-only installer with a hash-verified rollback copy; see `artifacts/ui-controls-applied.json` for the actual application record. Existing API and database are unchanged. The next implementation slice is setup location/prerequisite consolidation, alongside continued adoption of supporting actions. Pending rows stay pending until their acceptance is demonstrated.


## September 20: expanded implementation

- UI-01: adopted another 42 explicit semantic buttons across 22 component files, in addition to the initial 33; shared modal/planning/Inventory action rows follow the same standard. Corrected the legacy phone rule that squeezed Add item into a narrow column. Navigation and selection controls retain their separate roles.
- UI-02/03: growing lookup now edits its actual address/postal input in place, states address precedence, and discards a response if the location changed during the request. Manual zones work without provider approval. Weather initially shows the selected provider; changing providers is optional. Consent and credential submission remain explicit.
- UI-04: Inventory can create a storage location inside stock entry and preserve the amount/item draft; the created location is selected only after a successful reload. Asset entry shows name/type/location/condition first, keeps ownership defaults visible, and retains the rest in an optional section. Switching edited assets remounts the form so uncontrolled fields cannot retain the prior asset's values. Livestock group review states counts, unknown sex count, origin and acquisition date; age/hatch details are optional. Existing individual-animal and event preparation paths remain available.
- UI-05/06: Garden separates optional placement and timeline detail from exact stage review. Task, Calendar and Maintenance summaries describe resulting work, recurrence or timing, participants and verification where applicable. Event Plan summaries include the selected preparation Task and offset. Acceptance remains explicit and domain history logic is unchanged.
- UI-07: Course setup offers missing year, learner, resource and resource-plan creation in place. Saving a prerequisite year returns to course setup. Course terms are filtered to the selected year. Resource-plan validation failures retain the form. Schedule review lists actual sessions, dates and output type before accepting.
- UI-08: Expense entry starts with vendor/date/total and classification. Evidence, payment details and allocations are optional disclosures. Allocation amounts and farm-use percentages remain visible in the confirmation summary. Changed description/payment/classification invalidates confirmation. Confirmed history is available in a disclosure instead of a long compulsory scroll.
- UI-09: account creation shows a plain-language role/access review. The device worksheet now records the confirmed requirement for both property and away-from-home access.

### Evidence and limits

Main and focused-candidate production builds passed. Final full frontend regression: **909 passed, 3 opt-in skipped, 220 passing files** (`artifacts/roadmap-final-tests.log`). Fifteen affected tests in five files also passed (`artifacts/roadmap-final-focused-tests.log`). The full 909-test suite was rerun after the durable livestock save fix. The final explicit asset-type choice was followed by source/candidate builds and three asset component tests (`artifacts/roadmap-asset-final-tests.log`). No Rust source changed during this UI batch; earlier Rust checks remain the available evidence.

Three-width browser journeys (1280, 768, 390 px): `artifacts/roadmap-review/candidate-result.json`, `artifacts/roadmap-planning-review/candidate-result.json`, and `artifacts/roadmap-creation-review/candidate-result.json`. These exercise setup save/reload, manual zone, Weather disclosure, stock-draft retention, expense reconfirmation/save/reload, Garden acceptance, school prerequisites/schedule acceptance/reload, asset creation/reload, Maintenance preview/save and group review. Group creation was then extended to interrupted-save, retry, and immediate reload checks at all three widths. This exposed and fixed premature dialog closure: creation now awaits atomic durable confirmation, blocks repeat submissions, keeps the draft on failure, and retries the queued operation. Readback found four tested groups with zero duplicate names (`artifacts/roadmap-group-retry-integrity.json`). Seventeen livestock domain regressions also passed (`artifacts/roadmap-livestock-tests.log`). Screenshots are alongside each result file. Keyboard/disabled-control checks are recorded by the final setup journey.

The original performance farm contains schema-6 partitioned Garden records. The focused legacy UI correctly refused to overwrite those records; this was a fixture compatibility failure, not grounds to remove the schema guard. Source UI successfully accepted Garden work with its matching runtime. Focused candidate planning checks use a separate synthetic SQLite backup with Garden fragments reconstructed into the legacy document representation. The original fixture and user farm were not changed by this conversion. Pointer: `artifacts/current-roadmap-legacy-fixture.json`. Do not apply that fixture conversion to a user's records or use the old UI against partitioned records.

Pending acceptance remains real: physical devices, real property/remote connectivity, restricted-account journeys throughout all modules, broader interruption/retry testing, and large-history/bounded-memory work. These results do not close issues #330–#341. Local application and final installed checks are recorded separately below once completed.

Final creation detail: new full-workspace assets require an explicit type; no first-catalog-item assumption is silently accepted. The final group retry checks waited for startup reconciliation before injecting the group transaction failure. Cold loading and the unfinished large-history path remain separate performance gates.


### Installed local UI

Applied to `http://127.0.0.1:57353/` after verifying SHA-256 equality for **1,705 rollback UI files**. Apply record: `artifacts/ui-roadmap-applied.json`. The API binary and database were not replaced. Installed read-only checks passed at 1280 and 390 px for in-place map/growing setup, optional Weather provider choice, and quick Task assignment, with zero farm writes and no page errors (`artifacts/roadmap-live-result.json`). Reload the app with Ctrl+F5 to use the updated assets.

The all-route smoke covered 17 routes at 1366, 768 and 390 px. Forty-eight initially passed; three account-page checks exceeded the original five-second readiness assertion. Targeted retests of those same three widths passed (1.17–1.33 seconds), giving successful functional evidence for all 51 route/width combinations. Original results are preserved in `artifacts/monday-demo-candidate/route-result.json`; retests in `artifacts/monday-demo-candidate-focused/route-result.json`. This does not turn the failed timing samples into performance passes or establish a latency percentile.

The owner confirmed that no private client address is configured yet. Home-network devices, cellular, and hotspots are available for testing; the separate private connection remains a prerequisite. Physical-device and remote-connectivity results remain unverified. No external release was published, no new listener was exposed, and no story was closed.


### Private access setup follow-up — 2026-09-20 (#341)

Owner confirms Tailscale is already available. A private Homestead OS address and physical-device acceptance results are still pending. Setup > Network & data now asks about an existing VPN and offers Tailscale, another private VPN, no/unsure, and host-only paths. The guide includes official installation/plan links, existing Serve configuration review, a validated local-port command, HTTPS certificate-name disclosure, troubleshooting, and home Wi-Fi/cellular/hotspot acceptance checks. Browser online status is not represented as verified VPN access. Guide answers are temporary and explicitly labeled; no storage authority, farm writes, VPN configuration, or external integration was added.

Validation: both source and focused UI candidate builds passed; two command/host validation tests passed; read-only Chromium checks passed at 1280, 768, and 390 px for all paths, invalid port suppression, no horizontal overflow, and no page errors. Rust unchanged; prior Rust checks were not repeated. Physical Windows/Edge, Android/Chrome, MacBook/Safari, iPhone 11/Safari, and Android-tablet/Chrome checks remain open. No performance story is closed by this UI work.


### Host discovery and optional VPN requirement — 2026-09-20

Owner requested host-side VPN discovery and a valid no-VPN option. The [device connection onboarding specification](DEVICE_CONNECTION_ONBOARDING_2026-09-20.md) expands UI-09 with normalized provider detection, QR sign-in, resumable checks, host-only and home-Wi-Fi choices, and separately scoped internet access without VPN. These are pending implementation, not delivered by the manual setup guide. No host listener, firewall, installed service, or VPN configuration changed in this specification update. Documentation-only change; runtime tests not repeated. #341 remains open.


### Customer device onboarding implementation

See [device onboarding implementation and evidence](DEVICE_CONNECTION_ONBOARDING_2026-09-20.md). Host Tailscale detection, QR sign-in, and saved manual checks are implemented. No-VPN access must cover home Wi-Fi and internet for customers starting without a domain; automatic connection-service provisioning is still pending. Existing-address and advanced configuration flows do not fulfill that final automation requirement. Physical device and internet acceptance remain open.


### Customer-owned service model selected

Owner selected customer-owned connection-service accounts guided by Homestead OS. Added explicit ngrok evaluation and existing-service choices, provider traffic/plan review, guarded host command instructions, persisted choice, and QR handoff. Source/focused candidate builds and 11 relevant tests passed; browser checks passed at 1280/768/390 with no page errors or external requests. See DEVICE_CONNECTION_ONBOARDING_2026-09-20.md for limitations and sources. Provider account creation, host installation/activation and real tunnel/cellular acceptance remain manual and unverified; no paid plan, provider account, or public endpoint was created. Backend unchanged in this slice, so prior Rust validation was not repeated.


### Customer instruction fixes

Required Windows installation, token, start command and port steps are now explicit and visible, each with expected results. Added eight symptom-based recovery paths and clarified correct URL copying, foreground shutdown and restart/background behavior. Three-width browser scenarios passed all recovery choices and simulated connection-failure retry; 11 relevant tests and both builds passed. Earlier customer/device browser harnesses were updated for the revised flow. Real provider installation and physical cellular acceptance remain open; see DEVICE_CONNECTION_ONBOARDING_2026-09-20.md.


### Learners are household users — owner requirement, September 20

Status: planned; implementation and acceptance pending. Follow-up within UI-07/UI-09 and remaining module UAT (#338).

Learners must use the same household identity as their user account. Existing learner profiles already reference participantId; preserve that identity and all linked learning records when connecting sign-in access. Do not create a second person or infer account links from matching names.

- Offer choose-existing-user or create-user within Add learner, without requiring a trip to Setup. Show the learner's account/sign-in status clearly.
- Apply learner-appropriate permissions and review access before enabling sign-in; being a learner must not grant household administration or access to other learners' private records.
- Connect account setup to the existing device QR/sign-in workflow. Keep account activation explicit rather than silently creating credentials.
- Verify existing-account reuse, new-account creation, interrupted creation/retry without duplicates, learner sign-in and permitted work, denied access, and preservation of learning history.

This entry records the requested behavior; it does not claim learner account onboarding is implemented or accepted.
