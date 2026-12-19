# Monday customer demo — September 21, noon Central

Owner requested the whole application and an animated, visually rich customer presentation. Audience and introduction length have not been specified; the presentation assumes homesteaders/small-farm households and about ten minutes before the live walkthrough.

## Separate demo environment

- Local demo: `http://127.0.0.1:54828/`. Pointer: `artifacts/current-monday-demo.json`.
- Created with SQLite's consistent backup API from the synthetic smoke fixture; integrity check passed. Original smoke, large/stress fixtures, and user acceptance farm remain separate.
- User farm remains on port 57353. No API/database replacement was made there in this checkpoint.
- Demo profile: Willow Creek Demo. Enabled optional Homeschool and selected Cattle/Chickens through real settings controls. Added two manual Tasks and two timed Events for September 21–23 through Overview forms; Calendar readback confirmed them.
- Source UI frozen into the demo's App/ui after validation. Exact API and UI hashes and prior UI location: `artifacts/monday-demo-build.json`.
- Sign-in instructions are in ignored `artifacts/monday-demo-sign-in.txt`. Never include this file in customer presentation sharing.

## Fixes from rehearsal

- Optional Homeschool was implemented and routable, but its global module toggle was hidden and its description still said future release. The toggle is restored; selecting it saves both module and planning capability together. Disable retains records. Focused setup/navigation checks: 18 passed.
- Reopening a source routine rewrote unchanged Tasks, linked Schedules, and Events, producing unnecessary save queues/revisions. Synchronization now compares controlled fields before writing, while preserving actual changes, overridden fields, and stale-schedule repair. Focused source-work checks: 41 passed. A real browser opened Livestock twice: zero work writes, identical record versions, 961 ms total for the two-visit sequence on the local smoke copy. This is one warm local sample, not a p95 or large-history acceptance result.
- Initial Users & access route failures were a harness error: it has an h2 account summary, not an h1. Final checks wait for the actual account count, not its loading heading.

## Validation

- Main source and focused optional-module candidate builds passed.
- Full frontend suite: 906 passed, 3 opt-in skipped; 219 passing test files, 131.64 seconds. Network-boundary and Node harness checks passed in the same npm test run. Evidence: `artifacts/monday-full-frontend-tests.log`.
- All 17 routes checked at 1366, 768, and 390 px: no route failure, unavailable-module gate, horizontal overflow, or page error on the configured demo. Accounts were additionally checked after finished loading at all three widths. Evidence: `artifacts/monday-demo-demo/route-result.json`, `artifacts/monday-demo-demo-focused/route-result.json`.
- Route checks verify opening/layout only. They do not mean every form, history action, permission combination, or module workflow passed.
- Rust was not modified by these fixes. Prior 101-test/fmt/strict-Clippy evidence is retained; no redundant Rust rerun was performed.

## Customer presentation

Output: `artifacts/monday-customer-presentation/output/`.

- `Homestead-OS-Customer-Presentation.html`: self-contained animated browser deck, 16 slides, keyboard/full-screen controls, progressive reveals, speaker notes, live chapter links, reduced-motion support. Embedded illustrated cover and actual synthetic app screenshots. No network request is made by the presentation itself.
- `Homestead-OS-Customer-Presentation.pdf`: 16-page static fallback, without animation.
- `Presenter-Guide.md` and `Open-Presentation.cmd`.
- The presentation runtime for creating PowerPoint files was unavailable. HTML was selected to deliver actual animation; this is not a PPTX or a claim of PowerPoint validation.
- Every rendered slide was inspected. A missing cover background, screenshot loading states, and keyboard focus after closing notes were corrected. Evidence: `artifacts/monday-customer-presentation/build/validation.json`, individual rendered PNGs, and `artifacts/monday-presentation-validation.log`.
- Live links use host loopback. Other physical clients need the existing supported private host address. Notes open on the same screen; close them before screen sharing.

## Still open

### Presentation access from Overview

The welcome area links to the bundled `/presentation/index.html` in a new tab. It contains the reviewed fictional-record presentation and uses same-origin application links, so connected devices do not need a file on the host desktop or a hardcoded loopback URL. This does not configure private remote access. Update the reviewed deck, run `python scripts/bundle-customer-presentation.py`, and rebuild the UI when the presentation changes. The standalone artifact retains its separate synthetic-demo links.

Main TypeScript validation and the focused candidate build passed. The read-only browser harness `scripts/test-home-presentation.mjs --candidate` verified the link, new tab, all 13 slides, reveal controls, same-origin links, and no page errors at 1280 and 390 pixels. The focused UI deployment retains a hash-verified rollback copy; see `artifacts/home-presentation-applied.json`. No API binary or database replacement is part of this change. This small UI/content update does not require another Rust test run.

The same checks passed against the actual port-57353 site after deployment, with zero farm writes and no page errors. Evidence: `artifacts/home-presentation-live-result.json`. The rollback copy was verified across 1,462 existing UI files. No installer or release was published.

### Additional workflow rehearsal

- Isolated Monday farm Task journey passed creation/edit, completion from Overview, linked Schedule completion, and completed-history reload, with no full work-owner reads. Evidence: `artifacts/monday-task-workflow.log`.
- Standalone Event save and lost-response retry passed with one event, no duplicate, unchanged unseen history, and no full work-owner reads. Evidence: `artifacts/monday-event-workflow.log`.
- Source-routed Inventory journey passed default-supply reservation/release, purchase of 12, consumption of 3, balance of 9 after reload, and retained transaction history, with no page errors. Evidence: `artifacts/monday-inventory-result.json`. Six focused Inventory tests and the main build passed.
- Reservation selection now falls back to the first available supply if the selected ID is absent, using that same resolved ID for units, lots, and submission. This small patch is in main source/dist only, not the frozen Monday UI or user farm. The Inventory page already waits for its initial snapshot before mounting reservations; this is defensive selection handling, not a demonstrated initial-loading defect.
- The test harness was corrected for nested select labels and the details panel closing during refresh. Failed harness attempts are not product acceptance evidence. Full frontend 906-test evidence above predates the final Inventory patch.

All five roadmap stages and issues #330–#341 remain open. Large-history paging/reconstruction for secondary modules, broader source mutation UAT, million-observation reconciliation/concurrency, bounded-memory backup/export and 1GB/10GB attachment acceptance, remaining module actions, installer lifecycle refresh, and physical Windows/Android/macOS/iPhone/tablet checks are not completed by this demo milestone. Existing full-database backup implementation must be improved before attempting the 10GB attachment profile.

The customer deck describes a development preview. It makes no pricing, launch-date, capacity certification, live-provider, veterinary, or regulatory compliance promises. Standalone Farm business remains planned. Real external provider and physical-device checks remain separate from browser emulation.

## Presentation revision: automation and simplicity

The current customer/investor deck is now 12 slides (superseding the initial 16-slide version). It leads with configured routines creating linked work, completion history and supported recurring successors, with Garden and maintenance examples. Four actual app screenshots support a focused daily workflow. Optional setup, human approval, and development-preview limits remain explicit. Prior versions are retained under the private build directory. All 12 rendered slides were visually inspected; controls, reduced motion, geometry, and zero-network checks passed. HTML, PDF, presenter guide, and ZIP were refreshed. Evidence: artifacts/monday-presentation-automation-validation.log. The exact current-build recurring care demonstration still needs rehearsal; previous source-work UAT and unit coverage support the slide claims but are not a new demo-farm acceptance result.

The connected-access revision adds a thirteenth slide for home, property, and away-from-home use. It explicitly requires a running host, live connection, and separately configured private access. Physical/network acceptance is pending; no network configuration was changed. The new slide was visually inspected and the 13-slide render/control checks passed. Evidence: artifacts/monday-presentation-access-validation.log. The device worksheet now includes Wi-Fi, property coverage, cellular/private access, disconnect/reconnect, and host availability.
