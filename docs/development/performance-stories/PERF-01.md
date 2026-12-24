# PERF-01: Compress and cache packaged app assets

Owner-authorized September 18, 2026.

## Dependencies

None; can start independently.

## Acceptance criteria

- [x] Generate deterministic gzip sidecars and serve correct Accept-Encoding, Content-Encoding, Vary, MIME and HEAD responses.
- [x] Cache only content-hashed assets as immutable; revalidate HTML; preserve authenticated API behavior.
- [x] Validate plain/gzip/missing responses, update and rollback, cold/warm transfer and startup.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [PERF-01](https://github.com/mna42603/Homestead_OS/issues/330). Implementation and synthetic transfer evidence are recorded in [PERF01_VALIDATION_2026-09-18.md](../PERF01_VALIDATION_2026-09-18.md) and [PERF01_VALIDATION_2026-12-24.md](../PERF01_VALIDATION_2026-12-24.md). Windows packaged installer upgrade/rollback and physical-device acceptance remain separate host gates. Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
