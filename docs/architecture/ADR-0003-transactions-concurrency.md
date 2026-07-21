# ADR-0003: Transactions, concurrency, durable operations, and conflicts

- Status: Accepted
- Date: 2026-07-21
- Issue: #129
- Depends on: ownership contract (#127) and application contracts ADR-0002 (#128)

## Decision

Every authoritative mutation executes through one owner-controlled transaction. The transaction claims the durable operation identity, validates context and expected versions, enforces database constraints, writes every required domain and shared-authority effect, appends audit/correction history, and appends change-journal entries before commit.

~~~text
claim operation + validate versions/references
  -> domain state and immutable history
  -> linked Task / Calendar outputs
  -> attachment references
  -> inventory / financial movements
  -> audit evidence
  -> change journal / outbox
  -> commit once
~~~

No provider call, file transfer, notification delivery, backup, search indexing, sync exchange, OCR, update download, or other long-running work occurs inside that database transaction. The transaction records a durable job or journal fact; the owning worker performs the external work after commit.

## Optimistic concurrency

Authoritative mutable records carry an opaque monotonically changing version. Commands include the version the actor read. Update, archive, correct, void, and relationship mutations use a compare-and-swap predicate inside the transaction. Zero affected rows is `record.stale-version`, never an implicit last-write-wins update.

Creation uses stable IDs plus scoped uniqueness. A create with an existing stable ID is a replay only when its durable operation fingerprint matches; otherwise it is a conflict. Aggregate children updated in one command are checked with the aggregate root version unless a separately mutable child has its own explicit version contract.

Read-modify-write logic in JavaScript/Rust is advisory. SQLite predicates, unique indexes, foreign keys, and checks decide whether the write is accepted.

## Durable operation identity

The authoritative service persists operation ID, farm context, account/actor, scoped idempotency key, command name/version, canonical request fingerprint, status, result/error reference, correlation/causation, and timestamps.

- A repeated scoped idempotency key with the same fingerprint returns the committed result and does not repeat effects.
- Reusing the key or operation ID with a different fingerprint is a deterministic conflict and never runs either payload again.
- An operation is marked committed only in the same transaction as its effects and journal entries.
- A rolled-back attempt leaves no committed operation result and may be retried.
- Retention must cover the maximum client retry/offline window. Expiry is an explicit compatibility policy, not routine cleanup based only on age.

The fingerprint excludes transport headers and includes contract version, command name, target context/record, and canonical typed payload. Secrets and mutable display labels are not copied into operation records.

## Linked Task/Calendar source materialization

The reference slice in `src/application/transactions.ts` uses the existing Scheduling source identity and deduplication model. One transaction creates or updates the Task output, Calendar output, audit fact, durable operation result, and ordered journal entries. Injected failures after Task, after Calendar, and before journal prove that no partial effect becomes visible.

Production SQLite implements the same port. The existing browser-local adapter remains a demo/compatibility adapter: it cannot claim SQLite atomicity. Until migrated, it must report incomplete linked writes through its existing repair contract and may not be used as evidence for production transaction guarantees.

## Conflict classes and resolution

| Conflict | Deterministic handling | Automatic retry | Human review |
|---|---|---:|---:|
| Stale record/aggregate version | Return actual/current version metadata and require a fresh read | Only if command is safely regenerated from current state | When both edits carry user intent |
| Same idempotency key, same fingerprint | Replay original committed result | Yes, as replay | No |
| Reused operation/key, different fingerprint | Reject as identity misuse | No | If client state cannot explain reuse |
| Unique stable/source/occurrence/dedup collision | Return existing visible identity or conflict | Only exact replay | Ambiguous import/provider collisions |
| Foreign farm/property/business reference | Reject before visibility; audit attempt as policy requires | No | Explicit transfer/import workflow only |
| Protected completed/financial/health/audit history | Correct/void/supersede; never overwrite | No | Required for material factual disagreement |
| Simultaneous stock/financial allocation imbalance | Roll back entire movement | After fresh balance read if policy permits | Negative/ambiguous physical count |
| Attachment/blob staging incomplete | Do not accept manifest; clean orphan staging later | Yes with same operation | Hash or ownership mismatch |
| Source output manually overridden | Preserve protected fields and flag conflict | Controlled fields only | Conflicting timing/safety intent |

Failures are safe only when the complete transaction rolls back or the contract explicitly records a committed fact plus a deterministic repair job. A best-effort series of repository writes is not a transaction.

## Isolation and SQLite behavior

Production write transactions use short `BEGIN IMMEDIATE` transactions with foreign keys enabled, a bounded busy timeout, and WAL where the deployment filesystem is validated for it. Commands do validation reads and writes on the same connection/transaction. Busy/locked errors become retryable `storage.failed` or `service.unavailable`; they do not trigger unbounded retry loops.

Transactions never span an HTTP/provider request, user prompt, filesystem copy, or worker sleep. Batch imports checkpoint bounded batches but validate the full manifest/graph before the first visible batch and record deterministic rollback/repair state.

## Consequences

- #91 implements the SQLite tables, constraints, transaction runner, and adapters described by the companion requirements.
- Sync consumes committed journal facts and does not become a second change stream.
- Backup captures a consistent database/files manifest and journal position; it does not infer changes from timestamps.
- #93 may enrich the Audit authority, but mutation audit evidence remains atomic with accepted state.
- React lifecycle, browser timers, and page visibility never own production mutation retry, recurrence, or background work.
