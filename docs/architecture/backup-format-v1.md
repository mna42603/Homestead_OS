# Backup format, destination, integrity, and encryption v1

Status: implementation contract for issue #64

The September 15 owner-recovery migration raises the archive data schema to 6. Older schema-5 archives migrate on restoration; older applications reject schema-6 archives. Domain record payloads retain their existing versions. Recovery-key verifiers are removed from sanitized snapshots, so a restored archive cannot resurrect a consumed or revoked recovery key. Full restore requires enrolling new recovery keys.

## Archive and manifest

The authoritative archive is a binary age-encryption.org/v1 file named backup-uuid.homestead.age. Its decrypted payload is a homestead-backup JSON bundle with format version 1. The encrypted manifest records:

- stable logical backup ID and creation time;
- application, data-schema, and minimum restore-schema versions;
- installation and farm partitions;
- full or incremental kind, with a required parent ID for incremental backups and no parent for full backups;
- an exclusive/inclusive change-journal range;
- sorted entry paths, roles, byte lengths, and SHA-256 checksums;
- complete status and the encryption contract.

Every bundle requires a sqlite-database entry. Entry paths are normalized relative paths; absolute paths, traversal, duplicate paths, unmanifested files, malformed data, future incompatible schema versions, invalid lineage, and incomplete status are rejected before a backup can be treated as valid.

Full backups cover journal position zero through their captured high-water mark. Incremental backups name the exact parent and cover positions after the parent's high-water mark through their own. Later retention and scheduling phases may materialize incremental payloads, but they must preserve this lineage contract and may never silently convert a broken chain into a full backup.

## Encryption and secrets

All bundle bytes, including the manifest, database, password verifiers, and attachments, are encrypted with the standardized age v1 format. Human passphrases use age's native scrypt recipient; Homestead OS does not define a cipher, nonce, KDF, or authentication construction. The implementation is pinned to the documented age crate.

Passphrases are request-only values, are never serialized into the manifest, and are not included in API responses or structured logs. V1 accepts 12–1024 characters; product guidance should encourage generated recovery phrases. The archive's explicit secret policy is:

- password verifiers: included only inside authenticated encryption so restored accounts remain usable;
- session tokens: deleted from the snapshot and the snapshot compacted before encryption;
- provider credentials: excluded and reconnected after restore;
- plaintext secrets: prohibited.

Decryption uses one generic failure response for corruption, incompleteness, incompatibility, and incorrect credentials so the API does not reveal secret-dependent detail.

The implementation follows the [age crate's age/v1 and passphrase guidance](https://docs.rs/age/0.12.1/age/).

Security validation runs RustSec against the lockfile. Age's optional SSH support causes Cargo to lock the advised rsa 0.9 package even though the core API disables default features and has no active dependency path to rsa; cargo tree must continue to prove that absence. The audit therefore ignores only RUSTSEC-2023-0071 as inactive. The active i18n-embed-fl build dependency currently carries the RUSTSEC-2026-0173 unmaintained warning through proc-macro-error2; it is compile-time localization machinery, not backup cryptography, and remains tracked for an upstream age update.

## Destinations and atomicity

FolderDestination is the V1 destination interface for ordinary folders, removable drives, mounted NAS paths, and folders synchronized by an external cloud client. These are local filesystem destinations, not network adapters.

The destination must already exist and be an absolute directory. Creation writes a hidden, unique partial file with create-new semantics, flushes it, then renames it to the final name on the same destination. Existing final or staging names are never overwritten. Failed writes remove the partial file. Future online destinations must implement a separate adapter contract and equivalent stage/finalize guarantees.

## Local API and verification

- POST /api/backups creates a full encrypted backup for the active farm.
- POST /api/backups/verify decrypts and verifies an existing age archive without restoring it.

Both operations require an authenticated owner or manager with active-farm membership. Creation uses SQLite VACUUM INTO for a consistent file snapshot, then attaches the snapshot on the same connection to purge sessions and compact deleted bytes before encryption. Active attachment metadata must resolve to readable files or creation fails without finalizing an archive.

Verification authenticates the ciphertext, parses the manifest, enforces compatibility and lineage, and recomputes every entry length and SHA-256 checksum. Truncated, corrupted, incomplete, incorrectly credentialed, or structurally unsafe archives are rejected.

## Destination management and run history

Issue #65 adds farm-scoped destination and run records without changing the archive format. An owner or manager can save and test an existing local folder, removable drive, mounted NAS path, or folder managed by an external cloud-sync client. The probe performs a create, flush, and delete cycle and records availability, free bytes, time, and a safe error message. It does not create missing folders, mount media, or call a cloud vendor API. Windows drive-letter and UNC paths and macOS /Volumes/... paths use the same mounted-filesystem contract.

Each manual full backup has a stable run ID and persisted phase (planned, snapshotting, encrypting, inalizing, erifying, or a terminal state), progress, destination, timestamps, final archive path, and encrypted-archive manifest summary. History therefore survives a UI reload. Runs found in an active phase during service startup become interrupted; they are never presented as complete. Cancellation is cooperative and prevents finalization when observed. A finalized archive is marked complete only after it has been read back, decrypted, and fully verified; failed verification removes that archive.

The service rejects an unavailable destination before snapshotting and requires at least 64 MiB to begin. It tests again before finalization and reserves 16 MiB beyond the encrypted archive size. V1 always includes the sanitized SQLite database and every active attachment; a missing active attachment fails the run. Session tokens and provider credentials continue to follow the secret-exclusion rules above.

Destination preflight failures remain in backup history with a specific unavailable/low-space code. The saved destination status is refreshed by the attempt so reconnecting and testing the same destination provides a retry path without recreating its settings. Restore reports an unavailable archive separately from failed decryption/integrity verification.

## Verified restore and rollback

Restore is a manager-only, preview-then-apply workflow. Preview decrypts and verifies the archive, writes its SQLite entry to a unique temporary workspace, applies known migrations there, and runs quick-check, foreign-key, attachment-count, schema, and active-owner authorization checks. Incorrect credentials, corruption, future-incompatible schema, invalid links, and backups without an active owner are rejected before live data changes.

Modes are explicit:

- full replaces canonical settings, accounts, memberships, properties, records, history, journal, attachments, and diagnostics for the single active farm while retaining the target installation identity and operational backup/restore history; the backed-up farm identity travels with stable record IDs, payloads and history, and local farm references are updated in the same verified transaction;
- new-installation uses the same deterministic replacement only when the target contains no canonical records and at most its bootstrap owner;
- selected restores only named canonical record owners. Divergent stable IDs and source-identity collisions are classified during preview, and every conflict must say use-backup or keep-current. No default merge exists. Selections linked to shared documents in either the archive or current installation are rejected at preview and rechecked in the write transaction; full replacement is required until selected-document recovery is implemented.

Apply reopens and revalidates the original archive, requires its stable backup ID as confirmation, and creates a finalized, read-back-verified encrypted safety backup at a tested destination before entering the database transaction. Database changes use one deferred-foreign-key transaction. Active attachment files are staged under the data directory and only selected/restored paths are committed. Completion requires zero foreign-key violations, zero missing active attachments, and at least one active owner membership.

The persisted recovery report records schema movement, restored record and attachment counts, kept conflicts, integrity results, and the safety archive path. Rollback is a separate confirmed operation that restores that safety archive and repeats the same integrity checks. Passphrases remain request-only for preview, apply, and rollback.

## Scheduling, retention, diagnostics, and repair

Issue #67 persists farm-scoped manual, daily, weekly, and on-exit policies with an explicit local time, UTC offset, destination, keep-last count, and optional weekly/monthly retention tiers. Due-slot and retention calculations are deterministic. A policy evaluation records due and missed state and raises a deduplicated diagnostic when overdue. The current host has no packaged background lifecycle or secure credential service; scheduled execution therefore reports foreground-manual-until-desktop-background-service. Homestead OS never stores a passphrase to simulate unattended execution. The existing backup background-job owner remains the integration boundary for the future #53 desktop child capability.

Retention is preview-then-confirm. It considers only complete, retained archives at the policy destination; automatic restore safety backups are always excluded. Keep-last-N is applied first, followed by one representative per week for eight weeks and one per month for a year when tiering is enabled. Apply rechecks every archive is a direct .age child of the saved destination before deletion, records missing files separately, preserves run history, and audits the completed maintenance result.

Health reports use aggregate counts for SQLite quick-check and foreign keys, destination state, missed schedules, active/incomplete runs, missing and orphan attachment records/files, incomplete staging writes, and storage usage. Recursive scans do not follow symlinks. Repair is also preview-then-confirm and can only mark missing attachment metadata or remove known non-authoritative staging, cache, and log files. It cannot delete canonical records, record history, attachment evidence, complete backups, or unknown orphan files.

The versioned JSON support-bundle preview contains application/platform versions, an opaque installation fingerprint, aggregate health, diagnostic-code counts, backup-state counts, and only the user-selected aggregate categories. A user may add a support case ID and reproduction note; notes containing credential or path indicators are redacted before preview. Download remains a local browser action after review: Homestead OS never uploads the bundle. It intentionally excludes filesystem paths, account/person names, record payloads, credentials, passphrases, attachment contents, and log contents.

## Standards-based remote backup

Issue #68 adds an S3-compatible adapter without changing the encrypted archive or making remote availability part of local-backup success. Only complete, retained local .age archives are eligible. Provider errors mark the remote operation interrupted while leaving the local archive and local retention state unchanged.

Setup accepts a credential-free HTTPS origin and relies on the AWS SDK's default TLS certificate validation. Access keys and optional session tokens are written to the operating-system credential store through the cross-platform keyring interface; the database stores only an opaque credential reference. Credentials are never placed in backup archives, API responses, support bundles, source configuration, or structured logs. Connection testing checks bucket access and performs a temporary write/delete permission probe.

Uploads use S3 multipart operations. The upload ID and completed part metadata are persisted, so retry lists server-side parts and sends only missing part numbers. A complete object with matching homestead-sha256 metadata is treated idempotently. Every new part carries a SHA-256 checksum, completion uses ordered part metadata, and Homestead OS reads the completed object back and compares its full SHA-256 digest with the local archive before recording success. These behaviors follow the official [S3 multipart upload contract](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html) and [S3 checksum guidance](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity-upload.html).

Remote retention is preview-then-confirm and is independent from local retention. It considers only .age objects under the configured prefix, deterministically keeps the requested newest set, and always excludes automatic ackup-safety- restore archives. Apply revalidates every planned key against the destination prefix and safety exclusion immediately before deletion.

Homestead OS does not recommend a storage provider. Guided setup tells operators to verify a candidate service's current S3 compatibility, multipart and checksum behavior, pricing, terms, region, and supported platforms directly with that service before relying on it.
