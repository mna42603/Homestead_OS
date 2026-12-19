# PERF-04: Bound Garden and maintenance history costs

Owner-authorized September 18, 2026.

## Dependencies

SCALE-01, PERF-03

## Acceptance criteria

- [ ] Measure document growth, parsing/cloning, serialization, audit amplification and mutation payloads.
- [ ] Use bounded projections/history paging within existing authorities and preserve existing data.
- [ ] Test long-history source completion, reschedule/cancel, verification/reopen, interruption and exact totals.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [PERF-04](https://github.com/mna42603/Homestead_OS/issues/334). Stable Garden fragments, reconstruction validation, bounded completion writes and an old-client schema guard are implemented and tested. Full history paging, maintenance partitioning and installed upgrade/rollback acceptance remain. See [September 19 evidence](../PERFORMANCE_IMPLEMENTATION_2026-09-19.md). Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
