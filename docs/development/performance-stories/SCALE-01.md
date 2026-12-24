# SCALE-01: Build realistic ten-year farm fixtures

Owner-authorized September 18, 2026.

## Dependencies

None; can start independently.

## Acceptance criteria

- [x] Create isolated deterministic smoke, 100k and 1m business-observation profiles for 5000 animal identities and 1000 garden sections.
- [x] Include seasonal crop plans, animal care/breeding/health, harvests, maintenance, inventory, expenses, documents and valid linked Tasks/Schedules/Events.
- [x] Count domain observations, database rows, immutable revisions, embedded document sizes and attachment bytes separately.
- [x] Use existing authorities, safe batching, disk preflight and reproducible totals; never seed production or existing QA data.
## Test assumptions and evidence

Use ten years of linked farm activity, 5,000 animal identities and 1,000 garden sections, with 100k/1m business-record or observation profiles as appropriate. Count embedded history, revisions and attachment bytes separately. Prioritize Tasks, Events and Calendar before expenses and plant/animal libraries. Use PERFORMANCE_SCALE_REVIEW_2026-09-18.md for baseline and proposed budgets.

Use isolated synthetic data and existing authorities. Preserve authorization, immutable audit, source links, migrations and atomic saves. No telemetry, new providers, production data, destructive migration or release publication. Record exact build, dataset, device/profile, cold/warm state, measurements, correctness checks and limitations. Physical-device results cannot be replaced with emulation.

## Status

Published with explicit owner approval: [SCALE-01](https://github.com/mna42603/Homestead_OS/issues/331). Isolated deterministic `smoke`, `100k`, and `1m` generators, seeded payloads, separate count reporting, disk preflight, and refusal of production or existing QA targets are implemented. See [ten-year fixture notes](../SCALE_FIXTURES.md). Earlier September 19 persistence evidence remains historical; 1 GB / 10 GB attachments, backup/restore, and physical-device capacity stay in SCALE-03 and ACCEPT-01. Existing quality context: #59; engineering context: #132. Separate offline/sync platform work under #228 is not included.
