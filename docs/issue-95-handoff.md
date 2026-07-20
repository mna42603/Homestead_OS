# Issue #95 handoff

The V1 product decision is one active farm per installation with a multi-context-ready authority model. See `docs/context-model-v1.md` for the domain definitions, ownership matrix, lifecycle limits, and downstream contracts.

Implemented:

- explicit installation, household, farm, property, membership, and active-context records in SQLite migration `0004_context_authority.sql`
- generated stable IDs; names, addresses, and `local` are never identity
- existing-user membership migration and farm-scoped module settings
- browser context registry with corruption refusal, atomic allowlisted migration planning, idempotent legacy ownership migration, active-context enforcement, and foreign-record filtering primitives
- Task, Calendar-event, schedule, Property asset, receipt, expense, and audit repositories preserve foreign records while exposing/mutating only the active farm partition
- homestead profiles advance to schema 2 and carry explicit farm ownership
- accounting-package manifests use the stable farm context rather than the legacy `local` alias
- startup halts visibly without overwriting data if context authority or an allowlisted migration target is unreadable
- focused browser and Rust isolation/migration tests

Validation on 2026-07-20:

- frontend: 29 files and 118 tests passed
- TypeScript project build passed
- production, demo, and hosted-demo Vite builds passed (existing large-chunk advisory remains)
- Rust workspace: 5 tests passed
- `cargo fmt --all -- --check` still reports only pre-existing formatting drift in `main.rs`, `storage.rs`, and `weather.rs`; the new `context.rs` is clean

Explicit V1 limitations: no multi-farm switching, split, merge, or silent transfer. Archive and context-scoped export are the safe supported lifecycle primitives until later identity/data-platform/backup/sync epics implement the documented workflows.
