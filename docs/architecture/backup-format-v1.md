# Backup format, destination, integrity, and encryption v1

Status: implementation contract for issue #64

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
