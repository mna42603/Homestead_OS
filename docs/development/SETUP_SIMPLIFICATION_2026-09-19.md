# Profile and Weather setup simplification

Owner feedback: the profile required too much scrolling and did not distinguish necessary details from optional configuration; Weather required navigation between setup pages.

## Changes

- Profile starts with name and postal code. Neither blocks Tasks or Calendar. Location is explained as conditional on location-based features.
- Land Map details, growing zone, appearance, farming practices, and modules/preferences are closed optional sections. Existing values and editing controls remain available. Duplicate interest/module selection was removed; the shared Settings workflow remains the module authority.
- Profile and module preferences have explicitly separate save actions. Profile save uses the existing atomic command boundary and reports success only after acknowledgement. Current module interests are reread before profile save to avoid reverting separately saved module changes.
- Weather offers location editing, selected-provider disclosure/approval/revocation, enablement, units and save on one page. It reuses ExternalServicesPanel and its existing permission/consent rules. Only the selected provider appears. Approving does not enable weather or make a provider request.
- Shared location and weather configuration are saved atomically. Weather can remain disabled with no location or credential. A failed credential-vault request retains entry and prevents settings from reporting success.
- Browser QA exposed an existing credential-boundary defect: even an empty `apiKey` property in ordinary weather records is rejected by SQLite. Configuration persistence now omits that property entirely; provider credentials remain in the secure API path.
- The Weather save action stays above the measured mobile navigation height. Saving does not claim that a live provider connection has succeeded.

## Validation

Current working tree full frontend suite: 899 passed, three skipped; network-boundary and Node harness checks passed. Focused setup/profile/consent tests: 33 passed on both the current tree and the candidate baseline. Candidate production build passed. Backend code is unchanged; no Rust tests were repeated for this UI change.

On the separate synthetic smoke farm, desktop (1280x900) and phone viewport (390x844) checks passed profile saves, Weather location updates, selected-provider approval, saving with weather disabled, reload retention, absence of horizontal overflow, no page errors, no external requests, and an unobstructed Save action. Physical devices remain untested.

| Initial page height | Before | After |
| --- | ---: | ---: |
| Profile, desktop | 4856 px | 1291 px |
| Profile, phone viewport | 8939 px | 1627 px |
| Weather, desktop | 1413 px | 1802 px |
| Weather, phone viewport | 2256 px | 2741 px |

Profile is about 82% shorter on the phone viewport. Weather is longer because it now includes the previously separate approval step; the improvement is completing setup in one place. Optional expanded sections are not included in initial profile height.

Evidence: `artifacts/setup-simplification-full-tests.log`, `artifacts/setup-simplification-tests.log`, `artifacts/setup-candidate-tests.log`, `artifacts/setup-candidate-build.log`, and `artifacts/setup-review/` results/screenshots. Browser harness: `scripts/test-setup-simplification.mjs`.

## Local test-site update

A focused candidate built from the live baseline `7293101` carries only the earlier consent-startup fix and these setup changes. The unfinished paged-work/performance implementation is excluded. UI files are backed up and hash-verified before replacement; SQLite and the API binary remain in place. The apply record is `artifacts/setup-simplification-applied.json`; read-only installed acceptance is recorded separately in `artifacts/setup-site-readonly-result.json`. No installer or release is published, and no user provider is approved by these tests.

The performance stories, large-history loading, backup/restore capacity and actual device acceptance remain open.


## Autosave and approvals follow-up

The owner requested saving as they work and approvals where a feature is used.
This supersedes the earlier separate Profile/Farm operations save buttons.

Profile details, Weather configuration, and the global Modules/Farm operations
section now debounce edits for 650 ms, flush on blur and before same-site
navigation, and show waiting/saving/saved/error state. Saves are serialized,
including edits made during a prior request. A failed save retains the draft
and exposes Retry save; unloading with pending changes invokes the browser's
unsaved-changes protection. Provider credentials remain outside autosave and
require the explicit Save provider credential action. Provider approval and
revocation remain explicit; autosave does not grant consent.

Land Map details now includes Census and USGS approvals. Growing location
includes Open-Meteo/USDA, plus Census when an address is present. Manual zone
selection requires no provider approval. The actual Land Map page also exposes
map-service approvals next to the map workflow. Consent changes refresh other
mounted consent panels, including host-backed Census approval.

Focused tests passed 35 checks, including coalescing, in-flight edits, failed
save retry, navigation protection, no initial autosave writes, manual-zone
persistence without external requests, and separate credential submission.
The isolated candidate browser checks passed desktop and phone viewports,
profile/Weather persistence and reload, one lost-response transaction replay
with the identical operation ID (exactly two requests), inline Census/USGS
approval, Census status synchronization into Growing location, global Calendar
week preference autosave, and navigation immediately after an edit. There were
no page errors, horizontal overflow, or external-provider requests. These are
synthetic local-browser checks, not physical-device acceptance.

Evidence: `artifacts/setup-autosave-tests.log`,
`artifacts/setup-autosave-candidate-build.log`,
`artifacts/setup-autosave-review/candidate-result.json`, and
`scripts/test-setup-autosave.mjs`. The full frontend regression result and local
site apply record are recorded separately when complete.


Final autosave validation: full frontend suite **903 passed, three skipped**
(`artifacts/setup-autosave-full-tests.log`); current-tree production build passed
(`artifacts/setup-autosave-current-build.log`). The focused baseline candidate
is applied on port 57353 with its previous UI hash-verified for rollback.
`artifacts/setup-autosave-applied.json` records the exact index hashes and backup.
Read-only installed checks passed at 1280 and 390 pixels, including absence of
the final Profile/Weather save buttons, default closed optional sections,
inline selected-provider approval and gzip delivery. They made no farm writes;
no user provider was approved. Evidence:
`artifacts/setup-autosave-site-readonly-result.json`.

### Land Map load-action placement follow-up

User confirmed imagery loads successfully but the button above the map was easy to miss. Added a Load aerial image button directly inside the empty map, local loading/error status, an address/acreage link when missing, and a shortcut that opens and focuses map-service approvals. Clicking load without approval opens that section without contacting a provider. Replaced obsolete phone-GPS instructions in this empty state. Improved empty-map text contrast and touch target sizing.

Both main and isolated candidate builds passed. Synthetic browser checks passed at 1280px and 390px: enabled action inside the map, missing approvals opened, status visible in the map, no horizontal overflow, no external calls or page errors. Evidence: artifacts/land-map-action-review/result.json and screenshots. Applied focused UI to port 57353 using the verified rollback recorded in artifacts/land-map-action-applied.json; API and farm database unchanged. Installed read-only setup smoke checks passed. These are browser layout/interaction checks, not physical-device acceptance or provider availability tests. Performance stories remain open.


### Overview event formatting follow-up

Confirmed event rows incorrectly reused the task grid without its checkbox column, squeezing the title into the narrow task-dot column. Replaced only event-row presentation with OverviewEventCard and dedicated responsive CSS. Dates retain their saved calendar day when localized; all-day/timed labels are readable and category IDs use existing Calendar labels. No query, persistence, event scheduling, or task behavior changed.

Main source and focused candidate builds passed. Browser checks with two synthetic response-only events passed at 1280px and 390px, including a long title, all-day and 14:30 events, readable categories, title widths over 170px, and no overflow/page errors. Artifacts: overview-events-review/result.json and events-390.png/events-1280.png. Focused UI deployment uses the verified rollback in overview-events-applied.json; no API or farm data replacement. These checks do not complete performance stories or physical-device acceptance.


September 20 demo checkpoint: optional Homeschool setup access restored; unchanged source synchronization no longer rewrites Task/Schedule/Event records. Full frontend suite 906 passed, three opt-in skipped. Separate synthetic demo and 16-slide animated customer presentation prepared for Monday noon. See MONDAY_DEMO_2026-09-21.md for hashes, evidence, scope and remaining gates. All twelve performance/QA stories remain open.
