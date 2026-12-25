# PERF-03 validation — December 24, 2026

Issue: [#333](https://github.com/mna42603/Homestead_OS/issues/333). Isolated synthetic farms only. No production or QA installation was opened.

## Dataset

SCALE-01 fixtures were generated and persisted through the existing data-platform authorities.

| Profile | Domain observations | Stored records | Tasks / Events | Integrity |
| --- | ---: | ---: | ---: | --- |
| smoke | 1,000 | 2,030 | 407 / 407 | `ok` |
| 100k | 100,000 | 202,206 | 40,100 / 40,100 | `ok` |
| 1m | 1,000,000 | 1,102,206 | 40,100 / 40,100 | `ok` |

The 1m profile adds livestock, health, breeding and expense observations. Task and Event counts stay at the ten-year seasonal workload, so current-work query cost is driven by unfinished work rather than the extra observation rows.

## Query plans

Five warm SQLite samples on the seeded databases. Existing migration-18 indexes were already present. No new index was added.

| Query | 100k plan | 100k warm ms | 1m plan | 1m warm ms |
| --- | --- | ---: | --- | ---: |
| Current Tasks, first 100 | `data_records_current_tasks_page_idx` | 0.11–0.66 | same index | 0.12–0.65 |
| Calendar window, first 100 | `data_records_calendar_window_page_idx` | 113–132 | same index | 119–127 |
| Calendar Tasks including overdue | `data_records_owner_page_idx` | 0.53–0.85 | same index | 0.51–0.87 |
| Task search page | `data_records_owner_page_idx` | 0.48–0.80 | same index | 0.31–0.53 |

Calendar still walks the window index in ID order. That remains an ID-cursor scan, not a date seek. The measured first-page times stayed under the review's 1-second search budget, so no additional index was demonstrated.

## HTTP correctness

`scripts/test-scale-work-queries.mjs` reconciled every filtered page against the complete authorized fixture.

| Check | 100k | 1m |
| --- | --- | --- |
| Current Tasks exact IDs | 4,100 of 40,100; 42 pages; 9,656,421 bytes vs 115,750,172 owner bytes | same Task set and byte bound |
| November Calendar Events | 1,000 IDs; 11 pages; 1,500,624 bytes | same |
| Calendar Tasks with overdue retention | 3,100 IDs; 32 pages | same |
| Selective Task search | 20 IDs; 57,731 bytes | same |
| Empty page after last cursor | passed | passed |
| Restricted worker pages | hidden work did not consume pages; manager notes removed | same |

Rust tests cover stable cursors under inserts, restricted visibility before LIMIT, empty pages, duplicate-free traversal, transferred-byte bounds, search authorization and repeated migrations that keep saved records.

## Limitations

These are local Linux debug/release API samples, not physical-device, remote-network or p95 acceptance. Garden, livestock and maintenance search still hydrates those owners. Source-linked mutations still require complete-owner reads. Physical Windows/phone/tablet results remain ACCEPT-01.
