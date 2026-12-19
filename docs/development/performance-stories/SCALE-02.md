# SCALE-02: Test concurrent work retries and outages at scale

Owner-authorized September 18, 2026.

## Dependencies

SCALE-01, PERF-03

## Acceptance criteria

- [ ] Run two and five simultaneous owner/restricted sessions with exports and background reads.
- [ ] Exercise task completion/verification/reopen, inventory competition, recurring work, Garden changes and stale assignments.
- [ ] Inject delayed/dropped responses and retry; assert one successor/stock movement, immutable audit, atomic saves and cross-farm denial.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [SCALE-02](https://github.com/mna42603/Homestead_OS/issues/336). Ready for execution. Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
