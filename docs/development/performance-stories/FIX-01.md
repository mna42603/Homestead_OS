# FIX-01: Save maintenance setup and generated work atomically

Owner-authorized September 18, 2026.

## Dependencies

None; can start independently.

## Acceptance criteria

- [ ] Create/update plan and generated Task/Schedule/Event in the existing atomic transaction boundary.
- [ ] Show success only after persistence; preserve input on failure and prevent duplicate retry.
- [ ] Inject failure/interruption at each boundary; verify rollback, replay, refresh and restricted denial.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [FIX-01](https://github.com/mna42603/Homestead_OS/issues/339). Implementation in progress: maintenance UI create/update/enable/disable/sync/repair now stage linked records through runAtomic and acknowledge persistence before success. Form input is retained during failure; retry reuses the queued operation. Preparation failures at all four owner boundaries and lost-response replay are covered in runtime tests. Installed-browser and backend rejection acceptance remain. Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
