# PERF-03: Bound current-work history and search queries

Owner-authorized September 18, 2026.

## Dependencies

SCALE-01

## Acceptance criteria

- [ ] Server pagination and filters load visible Calendar ranges and current work, retaining all unfinished overdue work.
- [ ] Benchmark actual query plans at 100k/1m and add only demonstrated indexes with upgrade compatibility.
- [ ] Test stable cursors under writes, permissions/counts, empty pages, duplicates and transferred bytes.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

September 19 continuation: current-Task/Calendar-window query filters, explicit filtered coverage, pre-pagination participant visibility, and measured migration-18 indexes are implemented. [Contract, semantics and remaining UI integration](../WORK_QUERY_CONTRACT_2026-09-19.md). Full owner hydration remains in the UI; this story is still open.

Published with explicit owner approval: [PERF-03](https://github.com/mna42603/Homestead_OS/issues/333). Indexed pagination is implemented. On the 1,102,106-record prototype, the same 500 Garden IDs took 2.3–4.4 ms versus 1,966–2,199 ms using the prior query. UI adoption of filtered reads and broader cursor-under-write acceptance remain. See [September 19 evidence](../PERFORMANCE_IMPLEMENTATION_2026-09-19.md). Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
