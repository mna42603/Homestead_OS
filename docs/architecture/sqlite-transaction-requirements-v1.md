# SQLite transaction, journal, and job requirements for #91

- Status: Required schema/adapter input
- Source: #129 contracts
- Consumer: Core Data Platform #91

## Connection and migration baseline

- Enable `PRAGMA foreign_keys = ON` on every connection and verify it.
- Use WAL only after validating the target filesystem/runtime; configure a bounded busy timeout and explicit checkpoint policy.
- Apply migrations under the installation maintenance lock with schema/application compatibility checks and recoverable backup.
- Use UTC ISO timestamps or integer epochs consistently; ordering identities use integer sequence/version columns, not timestamp comparison.
- Every farm-owned table has `farm_context_id TEXT NOT NULL`, a foreign key, and leading scoped indexes/uniqueness.
- Foreign keys default to `ON DELETE RESTRICT`; lifecycle state/correction replaces cascaded historical deletion.

## Domain and linked-output constraints

Authoritative mutable tables require stable ID, farm context, integer record version, created/updated timestamps, lifecycle state, and checks for valid state/version. Updates use:

~~~sql
UPDATE records
SET ..., record_version = record_version + 1
WHERE farm_context_id = ? AND id = ? AND record_version = ?;
~~~

Zero rows is a stale/missing decision resolved with a same-transaction visibility check. Required uniqueness includes:

- primary record IDs, with farm-leading lookup indexes even if IDs are globally unique;
- `(farm_context_id, source_owner, source_record_id, source_routine_id, source_stage_id, output_kind)` for active source materializations;
- `(farm_context_id, occurrence_id)` and the applicable `(farm_context_id, series_id, occurrence_number)`;
- scoped provider/source external IDs including provider and normalized type;
- active job dedup identity and consumer checkpoint identity;
- inventory lot/ledger and financial allocation invariants owned by their later schemas.

Partial unique indexes may represent active lifecycle uniqueness, but archived/history rows remain addressable. SQLite cannot defer every cross-table invariant; the transaction runner validates those on one connection and relies on foreign keys/checks/triggers only where behavior is simple and covered by migration tests.

## Durable operations

`application_operations` requires:

- stable operation ID primary key;
- installation/farm/account/actor, scoped idempotency key, command/contract version, request fingerprint;
- status constrained to executing/committed/failed where executing is never externally treated as committed;
- result version/reference or stable error code, correlation/causation, created/committed timestamps;
- unique scoped idempotency index and immutable fingerprint after claim.

Claim and effect commit occur in the same transaction. If an executing reservation is required before long work, it is a background job, not an open database transaction, and has an explicit lease/recovery contract.

## Change journal and checkpoints

`change_journal` requires an integer primary sequence, stable unique event ID, partition/farm context, owner, aggregate type/ID/version, action, operation FK, correlation/causation, actor, event schema version, occurred/recorded timestamps, and validated JSON payload.

Indexes support `(farm_context_id, sequence)`, `(operation_id, sequence)`, and authorized aggregate diagnostics. Journal rows are append-only: update/delete permissions are absent from normal repositories. Sequence allocation and append occur inside the mutation transaction.

`change_consumer_checkpoints` uses `(consumer_id, farm_context_id)` primary key, non-negative position, generation/schema version, and updated timestamp. Conditional updates prevent backward movement. Compaction metadata records snapshot position/hash, required-consumer set, range, and audit operation.

## Background jobs

`background_jobs` requires stable ID, optional farm, type, registered owner, payload version/JSON, dedup key, state check, priority, attempt/max attempts, retry/backoff parameters, `run_after`, lease token/worker/acquired/heartbeat/expires, cancellation/error fields, record version, and timestamps.

Indexes support eligible claims by `(state, run_after, priority)`, expired lease recovery, owner/type health, and farm status. Active dedup uses a materialized active flag or lifecycle-compatible partial unique index over owner/type/farm/dedup key. Job attempts/checkpoints are append-only child rows where detailed recovery evidence is required.

The claim statement conditionally updates a due/expired row inside `BEGIN IMMEDIATE` and returns it. Lease token and unexpired predicate protect heartbeat and completion. Tests run two connections to prove one winner, busy handling, expired recovery, and crash-after-effect reconciliation.

## Required #91 tests

1. Foreign keys and every scoped uniqueness reject invalid inserts directly in SQLite.
2. Two connections updating the same expected version yield one commit and one stale result.
3. Repeated identical operation replays one result; changed payload under the same identity is rejected.
4. Injected failure at each linked Task/Calendar/audit/journal step leaves no partial rows.
5. Journal order is stable, farm-scoped, append-only, paged, and checkpoint-safe.
6. Backup/sync/search/notification consumers resume after crash without skipping or duplicating non-idempotent effects.
7. Two workers cannot hold an unexpired job lease; expired work is recovered after restart.
8. Retry, cancellation, dead-letter, maintenance shutdown, and job-schema migration paths pass.
9. Import/source/occurrence collisions are explicit and never resolved from mutable labels.
10. Migration rollback/corruption tests prove source data and prior schema remain recoverable.

The exact table names may align with #91 conventions, but constraints and observable behavior are mandatory. A JavaScript pre-check, repository mutex, browser storage event, or React lifecycle test cannot substitute for SQLite concurrency/constraint tests.
