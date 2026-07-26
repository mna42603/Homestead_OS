# V1 release gate

| Gate | Evidence | Status |
| --- | --- | --- |
| Frontend/type/build/demo | CI `V1 validation` and critical journeys | required |
| Rust/API, migrations, backup/restore | `cargo test --workspace` and recovery suite | required |
| Architecture/provider boundary | ADR audit and adapter tests | required |
| Windows runner | #237 repository runner registration | pending physical verification |
| Package, signing, update | later #236 waves | pending; never passed early |
| macOS release | post-V1 | not applicable |

Critical failures are never retried, skipped, or quarantined silently. A flaky test requires a linked issue, owner, expiry, risk statement, and release-blocking status. Track test duration and build/bundle output in CI; the existing build chunk warning is actionable but non-blocking until a route/runtime budget is adopted by its owning feature story. Do not upload farm data or raw failure payloads; retain only privacy-safe summaries.