# Bounded operational reads — September 19, 2026

Issue: [PERF-03 #333](https://github.com/mna42603/Homestead_OS/issues/333). Home, Tasks and Calendar now consume filtered pages. Source-linked edits and other modules retain complete-owner gates; the story remains open.

## Query contract

`GET /api/data/records` retains its existing farm, owner, record type, status, ID cursor and 1–500 row limit. These optional projections are additive:

| Parameters | Included records |
| --- | --- |
| `owner=tasks&workView=current` | All unarchived, unfinished Tasks, including every overdue date. Completed/cancelled/archived status is excluded. Awaiting verification and rework remain. Legacy records without status use `done`. |
| `owner=tasks&workView=completed` / `workView=archived` | Explicit completed and archived history pages. |
| `owner=tasks&workView=calendar&fromDate=YYYY-MM-DD&throughDate=YYYY-MM-DD` | Tasks due within the visible inclusive window. |
| `owner=calendar&workView=calendar&fromDate=YYYY-MM-DD&throughDate=YYYY-MM-DD` | Unarchived Events overlapping the inclusive date window, plus recurring anchors starting on/before its end. The established occurrence projector resolves actual recurring dates. |

Category, participant, asset, location and maintenance-only filters apply before LIMIT and the cursor.

Dates must be real, zero-padded dates in ascending order. Filters on incompatible owners, non-active storage states, missing boundaries, or date parameters without a view return 400. Task current-work reads deliberately accept no date cutoff.

Responses carry `coverage: "filtered"` for a work projection or record-type filter and `coverage: "owner"` for an unfiltered owner scope. **Coverage describes query scope, not completion of pagination.** A non-null `nextCursor` means more records may exist. Clients must also handle the final empty page when the previous page exactly filled the limit.

`DataPlatformClient.queryWork` returns one page; it does not load or merge a full owner. It rejects an older host that ignores filters and does not return filtered coverage. `DataPlatformRuntime` refuses to mark a filtered page as a complete owner. Collection replacement and source regeneration must continue to use complete reads until their command paths support explicit partial scopes.

The server applies farm/owner permission and operational participant visibility before pagination. The final projection still removes private manager notes. Unauthorized records cannot consume a restricted user's page or become its cursor. Existing owner/parent access and participant rules are preserved.

IDs remain the stable sort/cursor key. Inserts before a delivered cursor require a fresh traversal; this is not a snapshot or change feed. Edits can change membership in a filter between requests. Consumers needing refresh must restart the query rather than infer snapshot counts. No aggregate count is returned.

## Indexes and validation

Migration 18 adds a partial current-task index and a Calendar index that evaluates date/recurrence predicates before fetching payloads. The candidate was measured on disposable copies; existing synthetic and user-acceptance databases were not altered by benchmarking. Schema history and audit remain intact. Completion/reopen automatically changes task-index membership.

`scripts/benchmark-work-queries.py --profile large --candidate-index` records five local SQLite samples, exact row equality, payload bytes and query plans. Calendar measurements include empty and populated windows. These numbers exclude HTTP, authorization, JSON decoding, rendering and device/network costs.

`scripts/test-scale-work-queries.mjs smoke` reconciles every filtered HTTP page against the complete authorized fixture, checks advancing cursors, duplicates, coverage and invalid dates, and records transferred bytes. Run only against an isolated fixture created by the scale harness.

## Remaining integration work

1. Daily projections, separate history/window navigation, cancellation and loading/error/retry are implemented and browser-checked on smoke and corrected 100k fixtures. Complete corrected million-record and physical-device measurements.
2. Manual Task creation/edit commits the exact Task and linked Schedule atomically. Standalone Event creation/edit/archive/restore/delete uses exact versioned commands. Daily bootstrap skips full work owners. Source-linked mutations retain complete-read gates; finish source deduplication, recurring successors, verification/reopen and interruption acceptance.
3. Test source completion/verification/reopen, date changes, restricted account switching, and queries under concurrent writes through the actual UI.
4. Measure browser bytes, memory and interaction time on corrected 100k/1m fixtures and actual supported devices. Calendar still scans index entries by ID; it is not a constant-cost date seek.
