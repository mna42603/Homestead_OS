# Performance, capacity and remaining acceptance stories

Created September 18, 2026. Scope: owner-requested stories and local execution.

| Story | Work | Depends on |
| --- | --- | --- |
| [PERF-01](PERF-01.md) | Compress and cache packaged app assets | None |
| [SCALE-01](SCALE-01.md) | Build realistic ten-year farm fixtures | None |
| [PERF-02](PERF-02.md) | Open daily coordination before secondary modules | SCALE-01 |
| [PERF-03](PERF-03.md) | Bound current-work history and search queries | SCALE-01 |
| [PERF-04](PERF-04.md) | Bound Garden and maintenance history costs | SCALE-01, PERF-03 |
| [PERF-05](PERF-05.md) | Keep catalogs long lists and exports responsive | SCALE-01 |
| [SCALE-02](SCALE-02.md) | Test concurrent work retries and outages at scale | SCALE-01, PERF-03 |
| [SCALE-03](SCALE-03.md) | Test large backup restore attachments and storage | SCALE-01 |
| [QA-01](QA-01.md) | Finish and reconcile remaining module UAT | SCALE-01 |
| [FIX-01](FIX-01.md) | Save maintenance setup and generated work atomically | None |
| [UX-01](UX-01.md) | Simplify recurring assignment and field instructions | FIX-01 |
| [ACCEPT-01](ACCEPT-01.md) | Run physical device and remote performance gate | PERF-01, PERF-02, PERF-03, PERF-04, PERF-05, SCALE-02, SCALE-03, QA-01, UX-01 |

Execution starts with PERF-01. SCALE-01 establishes realistic fixtures before capacity claims; FIX-01 is an independent reliability priority. All 12 stories were published to mna42603/Homestead_OS with explicit owner approval.

## GitHub tracking

- [ACCEPT-01](https://github.com/mna42603/Homestead_OS/issues/341)
- [FIX-01](https://github.com/mna42603/Homestead_OS/issues/339)
- [PERF-01](https://github.com/mna42603/Homestead_OS/issues/330)
- [PERF-02](https://github.com/mna42603/Homestead_OS/issues/332)
- [PERF-03](https://github.com/mna42603/Homestead_OS/issues/333)
- [PERF-04](https://github.com/mna42603/Homestead_OS/issues/334)
- [PERF-05](https://github.com/mna42603/Homestead_OS/issues/335)
- [QA-01](https://github.com/mna42603/Homestead_OS/issues/338)
- [SCALE-01](https://github.com/mna42603/Homestead_OS/issues/331)
- [SCALE-02](https://github.com/mna42603/Homestead_OS/issues/336)
- [SCALE-03](https://github.com/mna42603/Homestead_OS/issues/337)
- [UX-01](https://github.com/mna42603/Homestead_OS/issues/340)
