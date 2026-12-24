# PERF-03: Bound current-work history and search queries

Owner-authorized September 18, 2026.

## Dependencies

SCALE-01

## Acceptance criteria

- [x] Server pagination and filters load visible Calendar ranges and current work, retaining all unfinished overdue work.
- [x] Benchmark actual query plans at 100k/1m and add only demonstrated indexes with upgrade compatibility.
- [x] Test stable cursors under writes, permissions/counts, empty pages, duplicates and transferred bytes.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [PERF-03](https://github.com/mna42603/Homestead_OS/issues/333). Current-work, Calendar-window, overdue-retention and bounded search queries are implemented. Isolated SCALE-01 fixtures were seeded at 100k (202,206 records) and 1m (1,102,206 records). Existing migration-18 indexes remained the demonstrated plans; no additional index was added. See [work-query contract](../WORK_QUERY_CONTRACT_2026-09-19.md) and [PERF-03 evidence](../PERF03_VALIDATION_2026-12-24.md). Physical-device acceptance remains ACCEPT-01. Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
