# Core data platform v1

Status: implementation contract for issue #91

## Authority

SQLite is the only production authority for farm records. The browser may retain a source snapshot during staged migration, but it is migration input or a compatibility cache—not a second database. Production mutations use the authenticated local API and a transaction operation ID.

Every record has a stable farm-scoped ID, one owner, a type, schema and record versions, lifecycle status, JSON payload, optional source identity, timestamps, and actor attribution. Every successful mutation appends history and a monotonic change-journal position in the same SQLite transaction.

## Ownership inventory

| Owner | Browser sources migrated by v1 | Canonical responsibility |
| --- | --- | --- |
| Context | hearthland.context.registry.v1 | installation, household, farm, property selection |
| Identity | hearthland.identity.v1, participant cache | accounts, participants, memberships, relationships |
| Settings | settings, homestead profile, weather config, map settings | farm-scoped configuration |
| Tasks | homestead.chores.v1 | actionable work and completion history |
| Calendar | hearthland.calendar.events.v1 | calendar events |
| Scheduling | hearthland.schedule.v2 | recurrence and source materialization |
| Audit | hearthland.audit.v1 | append-only audit facts |
| Garden | hearthland.garden.* | garden records and growing areas |
| Property | hearthland.land.* except map settings | land, areas, and map features |
| Livestock | homestead.livestock.* | animals and animal history |
| Homeschool | hearthland.homeschool.* | education records |
| Documents | hearthland.documents.* | document records and attachment references |
| Inventory | hearthland.inventory.* | inventory records |
| Accounting | assets, receipts, expenses, package history | financial source records and exports |

Cache, authentication-session, and demo-only keys are excluded. Any other Homestead/Hearthland key blocks migration until an owner is assigned; unreadable JSON and non-record values also block the whole plan.

## API and transaction contract

- Authentication is the existing bearer session authority; all record access is active-farm and membership scoped.
- Non-manager reads must name an authorized owner. Managers may query across owners.
- Lists use a stable-ID cursor and bounded page size. Writes use expected record versions.
- A transaction accepts one operation ID and one or more writes. Linked writes, history, journal entries, and the idempotency result commit or roll back together.
- Reusing an operation ID with identical input returns the saved result; different input is rejected.
- Source identity and record identity cannot be reassigned across farms or owners.
- Attachments store metadata and relative paths only. File content remains governed by the Documents/file contract.

## Browser migration

Migration is plan-first:

1. Inventory every browser key and resolve exactly one owner.
2. Parse all sources and compute SHA-256 content hashes.
3. Derive deterministic farm/owner/source IDs without mutating browser data.
4. Block the complete plan on unknown authority, invalid JSON, non-record payloads, duplicate IDs, or authorization failure.
5. Import with a deterministic run ID. The server preflights every item before writes.
6. Repeating identical content is skipped. Changed content updates the same stable records with new versions and migration history.

An interrupted run is deterministic to resume: transaction operation IDs and content hashes prevent duplicate records, while incomplete runs remain visible in diagnostics.

After a successful import, the browser records each source hash in a non-authoritative retirement ledger. Unchanged snapshots are ignored on restart. If retired browser bytes change, startup blocks rather than allowing the old store to overwrite newer SQLite versions.

## Compatibility and recovery

GET /api/data/contract reports the contract and schema version. GET /api/data/diagnostics runs SQLite integrity checking and reports orphan history, orphan attachments, history/version mismatches, incompatible future records, incomplete or failed migrations, journal position, and unresolved diagnostic facts. A degraded result must be reviewed before backup or synchronization.

POST /api/data/repair is manager-only and accepts a stable operation ID. It transactionally restores missing current-version history, marks orphan attachment metadata as missing, and closes interrupted migration runs as failed so a new run can start. Conditions that cannot be repaired without guessing—history ahead of a record, orphan non-delete history, or a future schema version—are preserved and recorded as diagnostics for manual review. Repair never deletes domain records and repeating it is safe.

Backup and sync consume the monotonic journal, stable record versions, content hashes, attachment metadata, and schema compatibility fields. They do not become competing record authorities.
