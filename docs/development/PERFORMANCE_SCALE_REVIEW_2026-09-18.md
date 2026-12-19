# Desktop, mobile and multi-year farm performance review

September 18, 2026. Owner-requested review, building on quality #59. This is a measured baseline and an implementation/test plan, not a large-farm capacity certification.

## Planning scale

Assume ten years of operation, a large market garden, and large herds. Use 5,000 animal identities accumulated across active, sold, deceased and archived states; 1,000 beds/rows/growing sections; multiple plantings per season; repeated animal-care, breeding, health, harvest, maintenance, inventory and financial activity. These are adjustable engineering assumptions, not estimates of the owner's actual farm.

Test business entities and observations, database rows, immutable audit revisions, document sizes and attachment bytes separately. A million observations embedded in one JSON document cannot be treated as one small record.

| Fixture level | Required content | Purpose |
| --- | --- | --- |
| Existing 5,000 flat records | Synthetic Garden payloads plus API backup/restore | Smoke coverage only; already passed, insufficient capacity evidence |
| 100,000 business records/observations | Linked realistic records spread over ten years; current seasonal workload plus historical, completed and archived work | Daily large-farm acceptance |
| 1,000,000 business records/observations | Same realistic mix, larger audit history, multiple growing seasons and animal generations | Stress and headroom assessment; not yet run |
| Attachments | Separate bounded 1GB baseline and 10GB stress profiles, realistic file-size mix and hashes | Storage, backup/restore and memory; provision space for safety copies before running |

Use deterministic synthetic fixtures in a new isolated installation. Preserve valid source/Task/Schedule/Event identities, recurrence generations, timestamps, farm boundaries and permissions. Exercise existing production APIs/authorities, not an unrelated flat table. Count derived schedules/events and audit rows in addition to the business fixture target. Do not seed the user's QA or production farm with this volume.

## Measured current startup

One headless Chromium sample per profile against the running UAT5 QA service. New browser context, small synthetic farm. Localhost-only request routing disables HTTP cache, so this is an intentionally cold diagnostic; asset totals include repeated responses across the sign-in reload. No before/after optimization claim or p95 claim is made.

| Measurement | Local desktop | Simulated slower phone/network |
| --- | ---: | ---: |
| Navigation to visible password field | 252ms | 1,510ms |
| Sign-in click to visible Tasks heading | 598ms | 9,801ms |
| Open Calendar to visible heading | 197ms | 237ms |
| App asset response content lengths, entry through Calendar | 1,325,839 bytes | 1,325,839 bytes |
| Record-list responses during that journey | 15 | 15 |

The simulated profile uses a 390x844 viewport, 4x CPU slowdown, 80ms latency and approximately 1.6Mbps download. It is not a physical phone, actual remote access, a large-database run, or a measurement of fully interactive controls. The login form was filled promptly, without an artificial delay for prefetch completion. Evidence: ignored `artifacts/performance-review.cjs` and `artifacts/performance-review-2026-09-18.json`.

## Confirmed implementation findings

1. **All permitted data still gates startup.** `main.tsx` presents a lightweight account screen and warms application code after 750ms. `dataPlatformRuntime.ts` prioritizes context/identity/settings/Tasks/Calendar/Scheduling, but iterates every permitted owner and all 500-record pages before becoming authoritative. `applicationStartup.tsx` waits for this full hydration before mounting the signed-in app. Priority ordering alone does not make daily work usable early.
2. **Static assets are uncompressed on the measured path.** Largest responses included the 348KB startup module, 230KB entry module, 191KB settings registry and 127KB application stylesheet. Their responses had neither Content-Encoding nor explicit Cache-Control. The Rust fallback is a plain ServeDir. Browser default caching may still occur; this run intentionally did not measure it.
3. **Large catalogs are already deferred from this startup journey.** Neither the public plant catalog nor USDA taxonomy loaded before Tasks/Calendar. They remain roughly 33.9MB and 8.1MB raw build chunks when requested; review library opening, parsing, filtering and memory separately.
4. **The current list query needs scale analysis.** Read-only EXPLAIN QUERY PLAN for the actual record-list SQL on the QA database used `data_records_updated_idx` constrained by farm, followed by a temporary sort for ID ordering. Optional owner/type filters prevent this observation from proving efficient owner-scoped pagination. Benchmark realistic volumes and query variants before selecting indexes.
5. **Whole-document and collection operations can amplify growth.** Garden records and maintenance history use document payloads; browser repository reads clone these structures. Some mutations serialize complete collections. Database pagination alone cannot bound a large document, browser parse time, mutation size or retained memory.

## Prioritized implementation backlog

1. **Compress and cache public application assets.** Package precompressed static assets or use an appropriate static response layer. Hashed asset files can have long-lived immutable caching; HTML must revalidate to discover updates. Keep authenticated farm records and credentials out of public/shared caches. Test update/rollback and first/repeat visits.
2. **Make coordination usable first.** Render the authorized shell and current Tasks, Events and Calendar without waiting for expenses or plant/animal libraries. Load secondary modules when opened and use spare time for bounded prefetch. Each owner must have explicit loading/ready/error state: an unloaded owner must never look like an empty collection that a save can overwrite. Preserve account-switch cache isolation and server authorization.
3. **Bound history and date-range reads.** Use server filtering/pagination for visible calendar ranges, current/overdue work, search and history. Preserve unfinished overdue work even if its date is old. Avoid hydrating ten years of completed tasks. Review query plans and add only indexes demonstrated by measurements. Keep existing record authorities and migrations intact.
4. **Control document and browser work.** Profile Garden/maintenance document size and save amplification; introduce bounded projections or paging under their existing authorities. Render visible rows, debounce expensive searches, and move expensive catalog processing off the main UI thread where profiling supports it. Load images/thumbnails and export libraries on demand.
5. **Validate real devices and remote access.** Repeat on the second Windows PC and physical phone/tablet, both cold and warm, using the supported private connection. Report network path, device, dataset, build, cache state and concurrency.

## Required capacity and correctness tests

- Cold entry, sign-in, usable current Tasks/Calendar, first module opening and return navigation; separate shell paint from data readiness and available actions.
- Current-day/week/month queries with ten years of historical data; all overdue assigned work remains discoverable. Record transferred bytes, number of API calls and browser heap growth, not only wall time.
- Animal/plant lookup, global authorized search, bed occupancy, harvest history, and financial date-range totals at each fixture size.
- Create/edit/complete/verify/reopen and reschedule/cancel with valid source links; one next occurrence; no duplicate stock use; immutable history retained. No optimization may bypass authorization, validation or atomic completion.
- Two and five simultaneous sessions, including restricted workers and account switching; stale writes and retries remain safe while reads and exports are busy.
- Backup, integrity check, restore and exact digest/attachment hash comparison; checkpoint/database growth and available disk space. Run exports without freezing daily work or materializing unlimited data in a phone browser.
- Failure and interruption: missing module data, slow response, offline/reconnect, interrupted save and interrupted backup. UI must not show success before persistence.
- Report five cold samples and twenty warm interactions initially, with median and maximum; use at least 100 samples before relying on a p95 release gate. Compare the same hardware/profile/build/data across changes.

Proposed goals for the defined simulated profile: useful sign-in screen within 2 seconds; usable current Tasks/Calendar within 3 seconds after authentication; loaded-screen feedback within 200ms; indexed first-page search results within 1 second. These are initial budgets to validate, not achieved guarantees. Large backup/export jobs need progress/cancel and stable daily-work latency; no invented completion-time promise.

## Status

Completed: source review, small-farm desktop and throttled browser baseline, read-only query-plan inspection, and updated roadmap. Not completed: 100k/1m realistic fixtures, attachment-volume runs, warm-cache measurements, large-farm UI capacity validation or physical-device performance. The existing 5,000-record backup/restore pass does not establish those results. No application/database optimization was applied in this review.
