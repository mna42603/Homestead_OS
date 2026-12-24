# PERF-02: Open daily coordination before secondary modules

Owner-authorized September 18, 2026.

## Dependencies

SCALE-01

## Acceptance criteria

- [x] Tasks, Events and Calendar become usable before expenses and reference libraries.
- [x] Explicit owner loading/ready/error states prevent unloaded records being treated as empty and overwritten.
- [x] Test slow/failed owners, account switching, denied prefetch, retries and saving while background reads run.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [PERF-02](https://github.com/mna42603/Homestead_OS/issues/332). Daily coordination now opens without waiting for expenses, weather history, or plant/animal libraries. Overview, Tasks, and Calendar are ungated; secondary modules stay behind complete owner reads. Owner `pending` / `loading` / `ready` / `error` / `denied` states refuse writes against unloaded collections. Account switches discard in-memory farm caches and ignore late reads from the previous session. Automated coverage includes slow and failed owners, denied prefetch, retries, saves while background reads run, and account switching. Large-farm timing and physical-device acceptance remain. See [September 19 evidence](../PERFORMANCE_IMPLEMENTATION_2026-09-19.md). Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included. No schema migration is part of this change.
