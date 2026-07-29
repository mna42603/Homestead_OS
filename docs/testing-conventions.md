# Testing conventions

Use Vitest tests beside the code they validate: `name.test.ts` for domain and repository tests, and `name.test.tsx` for rendered UI behavior. Prefer focused commands while iterating, then run `npm.cmd run test`, `npm.cmd run typecheck`, and a production build before completing a cross-cutting change.

`src/testSupport.ts` provides isolated in-memory storage, deterministic IDs and UUID stubbing, a fixed clock, canonical account/participant fixtures, a settings patch fixture, and an aborting local-API fixture. Use these helpers for new tests when they fit; keep module-specific fixtures local when their details are part of the behavior under test. Do not use production fallback/sample records as fixtures.

Each regression should describe the observable contract: authorization, migration replay, protected history, recovery, or user-visible error behavior. Tests that change time must restore real timers; use `afterEach` for cleanup. Tests that touch browser storage must clear or inject isolated storage so they can run in any order.

## Repository and service contract baseline

New archive-capable repositories must use defineRepositoryLifecycleContract from src/repositoryTestContracts.ts when its interface fits, and migrations must use expectIdempotentMigration when they persist a stable authority. Add domain-specific tests for validation, immutable history, and protected deletion. Every new repository or service must cover: create/read/update; archive, restore, and protected delete; first-run and repeated migration of backward-compatible data; default-deny authorization with permission-aware lists/counts/actions; duplicate source or recurrence synchronization; and corrupt, orphaned, or incomplete persisted input without destructive replacement. Add a focused regression test for every practical defect fix.


Rust API tests use `SqlitePoolOptions` with `sqlite::memory:` for repository and transaction contracts. Backup and restore tests use `tempfile::TempDir` with unique file-backed databases and directories. Never point tests at a developer database or a shared backup location; each test owns and drops its own fixture directory.
Expected validation commands:

- `npm.cmd test -- --run src/<focused>.test.ts`
- `npm.cmd run typecheck`
- `npm.cmd run test`
- `npm.cmd run build`
- `cargo test -p core-api`
