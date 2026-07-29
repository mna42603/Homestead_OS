# Change journal and transactional outbox contract v1

- Version: `change-journal.v1`
- Owner: authoritative application service / Audit platform boundary
- Issue: #129

## Purpose

The change journal is the one committed ordered fact stream for backup, sync, notifications, reporting, search indexing, repair, diagnostics, and future projections. Consumers do not add triggers, poll every domain table, scrape audit prose, or maintain competing change streams.

## Entry contract

Each entry contains a globally stable event ID; farm context; monotonic farm position; authoritative owner; aggregate type, ID, and committed version; action; operation, correlation, and causation IDs; actor; occurred/recorded timestamps; schema version; and a minimal non-secret payload.

The payload is an event contract, not a record dump. Consumers re-read authorized authoritative records when required. Sensitive values, credentials, provider tokens, attachment bytes, and unrestricted personal data never enter generic journal payloads.

## Commit and ordering

- Journal entries and immutable history append in the same database transaction as the authoritative mutation. The application service writes those records explicitly so operation, correlation, causation, source, and client metadata remain attributable.
- Positions are strictly increasing within a farm partition and never reused.
- Multiple entries from one operation are contiguous in commit order but consumers group by operation ID rather than assuming a fixed count.
- Database commit order is journal order. Domain `occurredAt` may be earlier for offline/import facts and does not reorder the stream.
- Cross-farm global order is undefined. Installation-owned platform events use an explicit installation partition.
- A rollback exposes neither state nor entries. A replayed operation appends nothing.

## Consumption and checkpoints

Consumers read `position > checkpoint` in ascending pages and persist a named per-partition checkpoint only after their own effects are durable. Delivery is at least once. Consumers deduplicate by event ID and make effects idempotent; the journal does not promise exactly-once external delivery.

- A correction appends a new version, declares `source_kind=correction`, and uses causation to point to the prior operation; it never rewrites the original fact.
Consumers may lag or rebuild independently:

| Consumer | Uses journal for | Own durable state |
|---|---|---|
| Backup | Incremental selection and manifest high-water mark | Backup catalog/manifest |
| Sync | Authorized outbound change selection | Peer cursor/conflict state |
| Notifications | Delivery request creation | Delivery attempts/receipts |
| Reporting | Projection invalidation/update | Report projection version |
| Search | Index update/delete | Index generation/cursor |
| Repair | Detect/complete explicitly repairable effects | Repair job/result |
| Diagnostics | Health/lag evidence | Bounded diagnostic metrics |

Checkpoint movement is monotonic and cannot exceed the journal high-water mark. A consumer that needs to rewind creates a new generation/cursor instead of silently moving the production cursor backward.

## Replay, retention, and compaction

Replay executes consumer logic, never original commands or provider side effects. A projection rebuild uses a declared snapshot plus entries after its snapshot position. Schema upcasters are versioned and deterministic; unsupported entries stop the consumer with `migration.required`.

Raw entries remain until every required consumer has checkpointed beyond the retention boundary and required backup/sync/offline recovery windows have elapsed. Compaction requires:

1. a verified authoritative snapshot at a recorded journal position;
2. all required consumer checkpoints at or beyond the boundary;
3. retained immutable audit/correction evidence under its separate policy;
4. no active export, backup, import, or sync lease requiring the range;
5. an audited compaction manifest.

Compaction never changes surviving positions or event IDs. Audit history is not deleted merely because a projection journal range is compacted.

## Failure behavior

An append failure rolls back the mutation. Consumer failure leaves its checkpoint unchanged and retries under the background-job policy. Poison entries move the consumer job to human-visible dead letter after bounded retries; consumers do not skip silently. Lag, oldest unconsumed position, dead letters, and journal storage health are diagnostic signals.
