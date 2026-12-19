# Performance and farm-work implementation — September 19, 2026



Work follows issues #330–#341 on `codex/task-workflow-readiness`. This is implementation evidence, not a declaration that all twelve stories or full UAT have passed. All capacity runs use isolated synthetic farms under ignored artifacts. The user acceptance installation on port 57353 is separate.



## Implemented behavior



- Daily coordination loads before secondary owners. Owner states and page gates keep incomplete records out of editable forms. Task list reads retain saved asset/location links until the small reference reads finish; writes and completion still resolve current authority. Setup land/weather routes use the same gates.

- A late background read preserves newer command results, including deletion tombstones. Secondary failures remain local and can be retried without abandoning Tasks and Calendar.

- Maintenance setup stages the plan, Task, Schedule and Calendar changes in one transaction. The form waits for acknowledgement and retains input for retry. Plan assignees propagate to unfinished generated work while preserving individual overrides and completed history.

- Garden field instructions use crop, placement and date; full source details remain available separately.

- Large Garden documents split into stable per-entry records. A one-plan edit changes one fragment instead of rewriting the whole document. Reconstruction rejects missing or duplicate parts. Server completion locates the relevant fragment. Schema version 6 prevents older clients from replacing or deleting partitioned records. Migration 17 adds pagination indexes.



## Measured evidence



| Check | Result | Scope |

| --- | --- | --- |

| Stress initial persistence | 1,000,000 counted business observations; 1,102,106 stored records and initial revisions; 724,886,336 payload bytes; 17m56s writes | Ten-year synthetic prototype; two tiny attachments totaling 136 bytes |

| Stress integrity | SQLite `ok`; zero current/history mismatches | Persistence, not complete domain UAT |

| Stress first Garden page | Previous SQL 1,966–2,199 ms; indexed SQL 2.3–4.4 ms; identical 500 IDs | Five samples each on a disposable database copy; database cache and host matter |

| Small-farm delayed accounting startup | Tasks 10,746 ms before task-link read fix; 516 ms afterward | Local headless Chromium, 390×844; not physical mobile or remote network acceptance |

| Secondary failure/recovery | Tasks and Calendar usable while accounting response held; Garden edits unavailable; timeout and Retry page recovered | `scripts/test-scale-startup.cjs smoke` |

| Reference assets at startup | Zero public growing-catalog or USDA-taxonomy requests | Same browser run |

| Frontend baseline | Build passed; 872 tests passed, three skipped | Before the final task-link regression addition; rerun recorded separately |

| Rust | 95-test suite passed; additional old-client partition guard passed; Clippy passed | Latest release rebuild follows these source changes |



The startup script saves timing and failure evidence under its fixture directory without printing credentials. `benchmark-scale-queries.py --profile stress` copies the source database before changing indexes.



## Fixture corrections and limitations



The initial stress fixture predates corrections to the growing-area type, dimensional metadata, maintenance category/dedup fields, animal birth dates, breeding windows and planting source history. Treat that run as storage/query evidence. The generator now validates recognized catalog types, source links, date consistency and exact 100k business counts through `scale-farm-fixture.check.mjs`. Fresh persistence and UI runs are required before domain acceptance. The earliest large fixture also undercounted embedded harvest observations; its database-row measurements remain valid, but its business-count label is not final evidence.



Attachment capacity, maintenance history realism, embedded revision accounting and persisted full-data digests need additional coverage. Large document reconstruction and priority-owner hydration still load complete histories in the browser. Current-work and visible Calendar windows must be introduced with explicit partial-read semantics so saving or regenerating source work cannot erase or duplicate unseen history.



## Remaining gates



Complete bounded current-work/history queries and UI, maintenance history storage, catalog/search/export responsiveness, concurrent owner/restricted sessions, large attachments and backup/restore, all-module UAT reconciliation, installer upgrade/rollback, and user-run Windows/phone/tablet acceptance. Continue farm-management simplification after these gates. Do not call a published issue complete based solely on unit tests or this report.



## Resumed implementation and evidence



Work resumed from `978b336676d00e6087057cbd8d0abfb3ac88aaca` plus the preserved working tree on `codex/task-workflow-readiness`. All twelve published issues #330–#341 were checked and remain open. The user acceptance site on port 57353 was not reseeded or replaced.



- The newer 100k startup artifact reports **9,700 ms** to Tasks, with accounting still held; Calendar remained usable, Garden waited, and timeout/retry passed. This supersedes applying the 516 ms smoke result to large farms. Full history hydration is still a missed budget.

- Existing large-fixture concurrency evidence records two/five sessions: one completion, one/four stale conflicts, successful lost-response replay, private projection, linked Garden/Task/Schedule/Event consistency, integrity `ok`, and zero history mismatches. Inventory, recurring maintenance, exports and service interruption remain separate gates.

- Existing smoke catalog evidence records 2,430 ms to the collection, 24 bounded rows, keyboard selection, query/collection changes, and two workers both closed. Physical screen-reader and memory profiling remain unverified.

- Added current-Task and inclusive Calendar-window API filters, explicit filtered coverage, protection against loading a partial page as a complete owner, and participant visibility before pagination. The existing final private-field projection remains. See [work-query contract and integration gates](WORK_QUERY_CONTRACT_2026-09-19.md).

- Migration 18 follows measured index candidates. On the corrected large fixture (40,050 Tasks; 4,048 unfinished), 100 current Tasks changed from **372.9–404.7 ms to 0.23–0.85 ms**, with identical rows. Empty Calendar changed from **370.5–427.5 ms to 14.4–15.1 ms**; 100 Events on November 15 changed from **341.5–619.6 ms to 15.7–19.0 ms**. Five SQLite samples each on a disposable copy; these are not end-to-end or p95 claims.

- Latest frontend build passed; **880 tests passed, three skipped**. Latest Rust workspace suite passed **100 tests**; strict Clippy passed. Evidence: `artifacts/perf-work-queries-build.log`, `artifacts/perf-work-queries-frontend.log`, and `artifacts/perf-work-queries-rust-full.log`. Rust covers filter validation, overdue/verification/rework retention, recurrence/overlap, index choice and completion/reopen membership, restricted pagination, and existing transactional workflows.



The UI has **not** switched to the filtered endpoint: existing whole-collection saves and source deduplication still require complete authority. Shipping the server foundation does not complete large-history loading, PERF-03, or the twelve-story program.



### Fresh HTTP and browser checks



The updated **debug** API and production frontend were tested in fresh smoke fixture `scale-6cb61365c9e244869ff1ea01ee120e4e` and consistent 100k query copy `scale-082895ed046a4662a34e3c4058ac0e9b`. The latter was copied from the existing corrected large fixture with SQLite backup, leaving that baseline and its pointer unchanged. Only the new copies applied migration 18. Both test services were stopped afterward. The HTTP artifacts contain API-binary and UI-index SHA-256 hashes.



| Check | Result |

| --- | --- |

| Fresh smoke persistence | 1,000 business observations, 2,020 records/revisions, integrity `ok`, zero history mismatches |

| Smoke after concurrent completion | 40 current Tasks from 402, three HTTP pages, exact IDs; 10 November Events over two pages; invalid dates rejected |

| Smoke browser | Tasks visible in 1,174 ms at 390×844; Tasks/Calendar usable before held accounting; Garden gated; timeout/retry passed; zero reference catalog requests/errors |

| Fresh smoke concurrency | Two/five sessions: one success and one/four conflicts; replay and linked source integrity passed |

| Large filtered Tasks | 4,048 of 40,050 records; 41 HTTP pages, 9,530,636 response bytes, 1,186 ms total; exact IDs |

| Large empty Calendar | One page, 64 bytes, 733 ms |

| Large November Calendar | 1,000 of 40,050 Events; 11 pages including terminal page, 1,500,624 bytes, 639 ms total; exact IDs |

| Restricted HTTP pages, smoke and large | Two assigned Tasks, page limit one; hidden work did not consume pages; manager notes removed; accounting denied |



HTTP reconciliation is in `work-query-http-result.json`; permission checks are in `work-query-permissions-result.json` inside each run. Smoke browser/concurrency results are in that run's existing result files. These are individual local debug-API samples, not release-build budgets, p95, physical-device acceptance, or proof that full browser history hydration is finished. Database-only microbenchmarks above exclude the substantial HTTP/authorization/debug-runtime costs seen here.



Reproduction: build the frontend/API; use `test-scale-farm.ps1 -Profile smoke -CoreApiPath <validated-api>` for a fresh farm, or `copy-scale-query-fixture.py --profile large` for an isolated query copy. Start its service, set `HOMESTEAD_SCALE_ROOT` to that validated run, then run `test-scale-work-queries.mjs` and `test-scale-work-query-permissions.mjs` with the matching profile. The latter creates a synthetic restricted participant and changes two assignments only inside that fixture. Stop the service after testing. Neither script targets the user test installation.



### Home task action correction



Tracing the daily-work integration exposed a Home shortcut defect: a simple installed Task without an asset/checklist/verification requirement called the legacy browser completion function, which deliberately rejects server-owned completion. Home now labels and routes these actions to the existing work form. Compatibility-mode simple completion is retained.



The subsequent frontend build and 20 focused App/task-workflow regressions passed (`perf-home-task-build.log`, `perf-home-task-focused.log`). `scripts/test-scale-home-task.mjs` created a simple Task through the UI, opened it from Home, completed it through the server, checked one completion attributed to `overview`, verified the linked Schedule, and confirmed the completed state after reload at 390×844 with no page errors. Evidence is `home-task-result.json` and `home-task-completion.png` in the smoke fixture. Only the isolated smoke UI was updated; port 57353 was not changed. The full 880-test frontend result above predates this final small routing correction.



## Open-story reconciliation



| Issue | Implemented or evidenced | Next unresolved gate |

| --- | --- | --- |

| #330 PERF-01 | Packaged compression/cache implementation and earlier local measurements | Update/rollback and cold/warm acceptance |

| #331 SCALE-01 | Corrected generator, persisted 100k fixture, fresh 1k smoke persistence | Corrected million-observation domain run, complete digests/history/attachment accounting |

| #332 PERF-02 | Delayed/failed secondary-owner smoke and large checks | Large startup remains 9.7 seconds; bounded daily owner reads |

| #333 PERF-03 | Filtered API, measured indexes, explicit coverage, cursor/permission tests | Adopt projections in UI and bounded mutation commands without losing history |

| #334 PERF-04 | Garden partitioning and bounded completion writes | Paged reconstruction and maintenance history storage |

| #335 PERF-05 | Worker catalog, bounded rows and keyboard/browser interaction | Export progress/cancellation, retained memory, screen-reader and long-list acceptance |

| #336 SCALE-02 | Two/five-session Garden completion, replay, stale conflicts and private fields | Inventory/maintenance competition, exports and service interruption |

| #337 SCALE-03 | Earlier storage integrity evidence; only tiny attachments in scale fixtures | 1GB/10GB attachments, interruption, full backup/restore reconciliation |

| #338 QA-01 | Prior module evidence preserved; focused Tasks/Calendar/source checks continued | Reconcile and finish remaining all-module UAT cases |

| #339 FIX-01 | Atomic maintenance plan and generated-work setup; regression coverage | Broader browser interruption/retry and restricted-user acceptance |

| #340 UX-01 | Plan assignments and concise field instructions implemented | Verification clarity, occurrence override and physical mobile acceptance |

| #341 ACCEPT-01 | No physical-device pass claimed | Unpublished package and user-run second Windows PC/phone/tablet gate after prerequisites |



## Paged daily UI implementation checkpoint



Home, Tasks, and Calendar now use explicit filtered pages with Load more and Retry controls. Completed and archived Task history is requested separately. Calendar Tasks and Events use the visible week. Display pages do not mark work owners complete; whole-collection mutations still require complete authority. Exact detail fetches cache records without claiming completeness. Older query results cannot revive a newer completed or deleted record.



Verified against separate synthetic fixtures, with the user site on port 57353 unchanged:



- Frontend production build and 52 focused tests passed before the subsequent standalone Event command change.

- Rust query regressions passed, including history/status/date/filter selection before LIMIT.

- Smoke browser: 40 current Tasks usable in 411 ms; completed history and Calendar window passed; no complete work-owner reads or page errors.

- Corrected 100k fixture copy: first 100 Tasks usable in 2354 ms; failed second page preserved the first page and retried successfully; completed history and Calendar windows passed; no complete work-owner reads or page errors.

- Home creation and server completion passed again, including one completion, linked Schedule state, and persisted completed history.



Evidence: artifacts/paged-work-focused.log, artifacts/paged-work-rust.log, artifacts/paged-work-smoke-browser.log, artifacts/paged-work-large-browser.log, artifacts/paged-work-home-browser.log. The fixture copies also contain paged-work-browser-result.json and screenshots. These are single local debug-API browser samples at 390x844 emulation, not p95 or physical-device acceptance.



Subsequent work adds version-checked standalone Event saves and archive/restore/delete commands that write one exact record without loading history. TypeScript passed for that change; the final build, full frontend suite, new bounded-command replay test, and browser CRUD/retry checks are not yet accepted. Local process startup became very slow; the full suite has reported a demo-host timeout. Inspect current logs and running sessions before repeating tests.



All five roadmap stages and all twelve published stories remain open. Source-linked Task/Event mutations still use complete-work safeguards. Garden and maintenance history reconstruction, export/cancellation/memory checks, corrected million-observation domain QA, large attachment backup/restore, broader UAT and physical second-PC/phone/tablet acceptance remain unresolved. Earlier statements that UI had not adopted projections describe the prior checkpoint and are superseded only by the verified daily-read results above.





## Bounded commands and export checkpoint



This supersedes earlier pending-build and unadopted-UI statements, without closing any story.



- Manual Task creation and one-occurrence manual edits write the exact Task and Schedule together. Standalone Events use version-checked exact-record commands. Source-generated edits still require complete authority.

- A save-recovery action is now reachable inside Task/Event dialogs. The synthetic Event browser test committed a save, lost its response, replayed the same operation, and verified one Event with unchanged unrelated records and no complete work-owner reads. The Home test created and edited a Task, completed it once, verified its Schedule and reloaded completed history.

- Runtime cache reconciliation rejects stale work pages, preserves newer acknowledged commands across overlapping reads, and discards display-only records absent from a later authoritative owner read.

- Rust workspace validation passed 101 tests, formatting and strict Clippy (`artifacts/paged-work-rust-full.log`). The latest full frontend suite passed **892 tests with three skipped**, including the command/cache/export and closed-editor changes (`artifacts/latest-performance-frontend.log`, 157.22 seconds). The network-boundary check and three Node harness checks also passed.

- Export preparation yields, reports progress and supports cancellation during preparation/compression. Cancellation does not finalize or supersede package history. CSV/PDF generation and the resulting ZIP remain memory-resident; bounded retained memory is not accepted yet.

- Property had repeated full Task/maintenance scans for every closed expense editor and every cost-summary expense. Closed editors now defer references, summaries share one lookup snapshot, and transaction display starts with 100 rows with an explicit Load more action. This is bounded rendering, not paged storage hydration.

- Latest production build passed (`artifacts/property-history-build.log`), and 41 focused financial/runtime/export checks passed (`artifacts/property-history-focused.log`). The new closed-editor regression passed in the full suite. The original Escape/focus test is retained alongside it; both passed in `artifacts/expense-editor-regression.log` after the final test-file reconciliation.

- Corrected 100k copy export passed cancellation without download/history changes, then generated and hash-verified 11 ZIP files containing 366 expenses for 2017, in 737 ms after clicking Generate. No browser errors. Entry still read full owners, including 86 Task pages and 86 Calendar pages. Evidence: `artifacts/large-export-browser-current.log` and the isolated copy's `accounting-export-result.json`. This is one desktop Chromium/debug-API sample, not a physical-device or p95 pass. The earlier empty-year smoke export is not used as financial-content evidence.

- The corrected stress seed continues in its separate fixture; inspect `artifacts/corrected-stress-seed.log` and the current stress pointer before any restart. A persisted record counter is not a completed million-observation acceptance result.

- Inspection found that backup creation and restore retain complete database/attachment byte arrays and serialize a complete bundle in memory. Large attachment backup/restore requires a bounded-memory implementation before attempting the 10GB profile; those tests remain unrun.

- Available physical clients are a second Windows device/laptop, Android phone, MacBook and iPhone 11. Edge/Chrome/Safari are provisional browser choices. Actual versions and user-run results are pending; no physical tablet has been identified. See [device worksheet](DEVICE_ACCEPTANCE_2026-09-19.md).



All five roadmap stages and issues #330–#341 remain open. Port 57353 remains unchanged. Garden/maintenance history paging, source-mutation UAT, corrected stress reconciliation, 1GB/10GB attachments and backup/restore, broader module QA, packaging and physical acceptance remain required.



## Latest roadmap reconciliation

The corrected stress seed completed: 1,000,000 business observations, 1,102,106 persisted records/initial revisions, integrity `ok`, and zero history mismatches. Evidence: `artifacts/corrected-stress-seed.log`. This is initial persistence evidence only; filtered browser/HTTP reconciliation, concurrency, complete persisted digests and backup/restore remain open. The fixture contains only two tiny attachments (136 bytes), so it does not satisfy attachment capacity acceptance.

Device roster: Windows laptop/Edge, Android phone/Chrome, MacBook/Safari and iPhone 11/Safari confirmed by the owner; Android tablet available with Chrome planned. Versions and physical test results remain pending. This supersedes earlier statements that no tablet was available.

Next priorities remain large-history paging (including Property, Garden and maintenance), source-linked edit/retry/verification consistency, stress and attachment/backup acceptance, broader module UAT and simplification, then the unpublished package and five-device acceptance. All twelve stories remain open.


## User-site startup consent hotfix

The user reported startup blocked by two unowned external-consent browser keys.
The error was reproduced on port 57353 in a fresh automated browser. The
migration planner now explicitly retains the four browser-local consent,
consent-history, health and rate-limit keys without importing them. Unknown
keys still block; actual browser farm records remain eligible for import.

Current-tree focused regressions: 61 passed. A separate checkout of the live
site baseline `7293101` contains only this fix and its migration regression;
32 focused tests and its production build passed. Candidate and installed
browser checks opened Tasks and reloaded with all four browser values intact,
without using the installed-only bypass. All browser API writes were blocked
in those probes (one normal identity-document background write was intercepted),
so no farm records were changed by acceptance.

The minimal frontend hotfix is now applied to the local test site on port 57353.
Its API binary and database were not replaced; unfinished roadmap UI changes
were not included. A rollback UI copy verified 937 files before replacement.
Evidence: `artifacts/consent-startup-hotfix-applied.json`,
`artifacts/consent-startup-baseline.json`, `artifacts/consent-startup-candidate.json`,
`artifacts/consent-startup-installed.json`, `artifacts/consent-startup-focused.log`,
`artifacts/consent-hotfix-tests.log`, and `artifacts/consent-hotfix-build.log`.
This supersedes earlier statements that the user site's UI had not changed.
Reload the page to load the hotfix; Retry alone in an already loaded old bundle
cannot change its migration rules. No installer or release was published.


## Profile and Weather setup follow-up

Owner feedback led to a shorter Profile (basics plus closed optional sections) and a single-page Weather flow for location, provider approval and save. The current frontend suite passes 899 tests with three skipped; focused candidate tests pass 33. Browser checks on the isolated synthetic farm passed desktop/phone layout and actual save/reload behavior. See [setup simplification evidence](SETUP_SIMPLIFICATION_2026-09-19.md). The focused local-site update preserves the prior startup fix and excludes unfinished roadmap changes. This does not close the performance or physical-device stories.


## Setup autosave and contextual approvals

The owner requested autosave for profile/weather and removal of the separate
Farm operations save action, plus approvals within Land Map and Growing
location. These changes are implemented and applied as a focused update on
the existing local-site baseline; unfinished performance UI remains excluded.
Profile, Weather and global Modules/Farm operations save after a short pause,
on blur and before navigation, with acknowledgement/retry status. Credentials
and provider grants remain explicit. Census/USGS approvals appear in map setup
and the map workspace; growing lookup approvals are beside the zone controls.
Manual zone selection works without provider approval. Full frontend tests:
903 passed, three skipped. Synthetic browser replay, navigation, autosave and
inline-approval checks passed; installed read-only desktop/phone viewport checks
passed. See SETUP_SIMPLIFICATION_2026-09-19.md and the setup-autosave artifacts.
All performance, recovery-capacity and physical-device gates remain open.


Overview event presentation follow-up: fixed task-grid reuse in event rows; dedicated responsive layout and readable date/time/category labels. Both source/candidate builds and synthetic desktop/phone checks passed. See SETUP_SIMPLIFICATION_2026-09-19.md and artifacts/overview-events-review. All 12 performance/QA stories and physical-device acceptance remain open.


September 20 demo checkpoint: optional Homeschool setup access restored; unchanged source synchronization no longer rewrites Task/Schedule/Event records. Full frontend suite 906 passed, three opt-in skipped. Separate synthetic demo and 16-slide animated customer presentation prepared for Monday noon. See MONDAY_DEMO_2026-09-21.md for hashes, evidence, scope and remaining gates. All twelve performance/QA stories remain open.


## September 20 — UI roadmap implementation and local application

See [UI refinement roadmap](UI_REFINEMENT_ROADMAP_2026-09-20.md) for setup, creation, planning, expense and button refinements, the durable livestock-group save/retry fix, browser acceptance and local UI rollback/application evidence. The final full frontend suite passed 909 tests with three opt-in skips; 17 livestock domain checks and the final asset checks also passed. This UI work did not change the API binary or database on the user site and did not deploy the unfinished performance runtime wholesale.

All twelve stories #330–#341 remain open. Partitioned Garden compatibility, large-history loading, bounded-memory exports/backups, restricted/source-history UAT, physical devices and real private connectivity retain their existing gates. The legacy candidate was tested on a separate compatible synthetic SQLite copy, not by weakening the partitioned-record write guard. See the roadmap for the original failure and exact retest scope.


### Private access setup follow-up — 2026-09-20 (#341)

Owner confirms Tailscale is already available. A private Homestead OS address and physical-device acceptance results are still pending. Setup > Network & data now asks about an existing VPN and offers Tailscale, another private VPN, no/unsure, and host-only paths. The guide includes official installation/plan links, existing Serve configuration review, a validated local-port command, HTTPS certificate-name disclosure, troubleshooting, and home Wi-Fi/cellular/hotspot acceptance checks. Browser online status is not represented as verified VPN access. Guide answers are temporary and explicitly labeled; no storage authority, farm writes, VPN configuration, or external integration was added.

Validation: both source and focused UI candidate builds passed; two command/host validation tests passed; read-only Chromium checks passed at 1280, 768, and 390 px for all paths, invalid port suppression, no horizontal overflow, and no page errors. Rust unchanged; prior Rust checks were not repeated. Physical Windows/Edge, Android/Chrome, MacBook/Safari, iPhone 11/Safari, and Android-tablet/Chrome checks remain open. No performance story is closed by this UI work.
