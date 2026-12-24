# Bounded operational reads — September 19, 2026

Issue: [PERF-03 #333](https://github.com/mna42603/Homestead_OS/issues/333). Home, Tasks, Calendar and global search consume filtered pages. Source-linked edits and other modules retain complete-owner gates.

## Query contract

`GET /api/data/records` retains its existing farm, owner, record type, status, ID cursor and 1–500 row limit. These optional projections are additive:

| Parameters | Included records |
| --- | --- |
| `owner=tasks&workView=current` | All unarchived, unfinished Tasks, including every overdue date. Completed/cancelled/archived status is excluded. Awaiting verification and rework remain. Legacy records without status use `done`. |
| `owner=tasks&workView=completed` / `workView=archived` | Explicit completed and archived history pages. |
| `owner=tasks&workView=calendar&fromDate=YYYY-MM-DD&throughDate=YYYY-MM-DD` | Tasks due within the visible inclusive window, plus every unfinished overdue Task whose due date is older than `fromDate`. Completed historical Tasks outside the window stay excluded. |
| `owner=calendar&workView=calendar&fromDate=YYYY-MM-DD&throughDate=YYYY-MM-DD` | Unarchived Events overlapping the inclusive date window, plus recurring anchors starting on/before its end. The established occurrence projector resolves actual recurring dates. |
| `owner=<owner>&search=<1-80 chars>` | Case-insensitive matches for one authorized owner. Managers may match the stored payload. Non-manager roles match only the projected payload after role redaction, so hidden fields such as `managerNotes` cannot be recovered by hit/miss queries. Search never scans every owner in one request and never replaces a complete collection. Non-manager search still applies visibility before scanning and returns exact ID-cursor pages after redacted matching. |

Category, participant, asset, location and maintenance-only filters apply before LIMIT and the cursor.

Dates must be real, zero-padded dates in ascending order. Filters on incompatible owners, non-active storage states, missing boundaries, or date parameters without a view return 400. Task current-work reads deliberately accept no date cutoff.

Responses carry `coverage: "filtered"` for a work projection, record-type filter or search, and `coverage: "owner"` for an unfiltered owner scope. **Coverage describes query scope, not completion of pagination.** A non-null `nextCursor` means more records may exist. Clients must also handle the final empty page when the previous page exactly filled the limit.

`DataPlatformClient.queryWork` and `searchRecords` return one page; they do not load or merge a full owner. They reject an older host that ignores filters and does not return filtered coverage. `DataPlatformRuntime` refuses to mark a filtered page as a complete owner. Collection replacement and source regeneration must continue to use complete reads until their command paths support explicit partial scopes.

The server applies farm/owner permission and operational participant visibility before pagination. The final projection still removes private manager notes. Unauthorized records cannot consume a restricted user's page or become its cursor. Existing owner/parent access and participant rules are preserved. Non-manager search never matches raw stored payloads; it matches the same projected records the account is allowed to read, then paginates those matches.

IDs remain the stable sort/cursor key. Inserts before a delivered cursor require a fresh traversal; this is not a snapshot or change feed. Edits can change membership in a filter between requests. Consumers needing refresh must restart the query rather than infer snapshot counts. No aggregate count is returned.

Calendar keeps unfinished overdue Tasks in a dedicated overdue list so a visible week cannot hide them. Home notifications page current work until the current-work cursor is exhausted, so overdue items beyond the first display page remain discoverable.

When paged work is active, global search queries Task and Calendar owners through bounded search pages and does not hydrate those owners' complete history.

## Indexes and validation

Migration 18 adds a partial current-task index and a Calendar index that evaluates date/recurrence predicates before fetching payloads. The candidate was measured on disposable copies; existing synthetic and user-acceptance databases were not altered by benchmarking. Schema history and audit remain intact. Completion/reopen automatically changes task-index membership. Repeated migrations leave saved records in place. No later index is added unless a 100k/1m query-plan measurement demonstrates the need.

`scripts/benchmark-work-queries.py --profile 100k` and `--profile 1m` record five local SQLite samples, exact row equality, payload bytes and query plans. Calendar measurements include empty and populated windows. Search uses the same isolated fixture. These numbers exclude HTTP, authorization, JSON decoding, rendering and device/network costs.

`scripts/test-scale-work-queries.mjs smoke` reconciles every filtered HTTP page against the complete authorized fixture, checks advancing cursors, duplicates, coverage, overdue retention, empty pages, search bounds and invalid dates, and records transferred bytes. Run only against an isolated fixture created by the scale harness.

Rust tests cover stable cursors under writes, restricted permissions, empty pages, duplicate-free traversal, transferred-byte bounds, search authorization, overdue Calendar retention and repeated-migration safety.

## Remaining integration work

1. Physical-device and remote-network measurements remain ACCEPT-01.
2. Source-linked mutations retain complete-read gates; finish source deduplication, recurring successors, verification/reopen and interruption acceptance.
3. Garden, livestock and maintenance history search still hydrates those owners until PERF-04/PERF-05 bound those documents.
