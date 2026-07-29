# Shared local document and file authority — V1

Document originals are stored below the configured Homestead OS application data
directory, not in browser local storage or IndexedDB. SQLite owns document,
version, blob, and record-link metadata; the filesystem owns only content-addressed
original bytes. The browser is an authenticated client, not a file authority.

## Contract

- A document has a stable ID, immutable numbered versions, an archive-only
  lifecycle, privacy class, category, safe caption, source date, and farm scope.
- A SHA-256 blob is deduplicated by content hash. The original is written to a
  temporary sibling and renamed before metadata commit; incomplete writes are
  not accepted as active originals.
- V1 accepts bounded PNG, JPEG, PDF, and UTF-8 text originals only after a
  matching file signature check. Thumbnail/preview generation is deliberately
  unsupported in this phase; no derived artifact is represented as an original.
- Stable document links point to authorized V1 owner/record IDs. Links retain a
  safe snapshot and are archived rather than silently deleted.
- File metadata, download, list, archive, and storage-usage endpoints require
  an authenticated active-farm member. Non-managers must select an owner they
  are permitted to view; create requires participate/manage permission and
  archive/storage review requires a manager.

## Integrity and recovery

The document-blob path is included in the encrypted backup manifest through the
same staged restore path used for existing attachments. A full restore returns
both SQLite metadata and originals. Backup rejects a missing active original;
usage/recovery diagnostics report missing and orphaned blob state. Original
bytes are not put in audit/security history, browser settings, diagnostics, or
privacy exports.

The legacy browser `documentStorage` module is a compatibility reader only and
uses the authenticated `/api/documents/{id}` route. New originals must enter
through the local document API.
