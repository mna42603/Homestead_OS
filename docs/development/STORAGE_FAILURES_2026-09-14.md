# Backup destination loss and damaged-archive acceptance

Follow-up to #65/#69 and [interrupted recovery](INTERRUPTED_RECOVERY_2026-09-14.md).

## Changes

A saved destination is now probed and its status persisted when a backup is attempted. Previously, disconnecting it could leave the UI showing its earlier available state, while the failure happened before a run was recorded. Failed attempts now remain in history with destination-unavailable or destination-low-space codes and an actionable message. A later test/retry reuses the same saved destination.

Restore distinguishes an unavailable file from a damaged archive or incorrect credential. An unavailable file asks the user to reconnect its destination or choose another saved backup. Authenticated decryption still rejects damaged ciphertext, truncated files and wrong passphrases before any restore changes.

The backup form guards repeated clicks while a creation request is pending, and clears the started message when creation fails. The passphrase remains in the field for the user's retry; it is not persisted to storage.

## Installed drill

The recovery harness runs `scripts/test-installed-storage-failures.mjs` after creating its synthetic owner and daily work. This helper accepts only the new harness-owned artifact directory. It creates a verified backup, moves only its own destination folder to simulate disconnection, verifies the failed attempt and destination status, then reconnects the same folder and creates another verified backup with the same destination ID.

The helper writes damaged and truncated **copies**, confirms restore preview rejects them, compares the original archive checksum, and verifies current task records remain unchanged. It then validates the original archive again. The good archive is never edited or overwritten.

This is a local-folder availability drill. It does not simulate a physical USB disconnection, SMB/network filesystem stalls or power loss.

## Validation evidence

- Final full frontend run: **191 files / 626 tests passed**, three opt-in installed tests skipped in the ordinary suite. Command: `npm.cmd run test -- --maxWorkers=2`. Network-boundary check passed. Log: `artifacts/storage-failures-frontend-final.log`.

- Rust: **59 tests passed**; formatting and strict Clippy passed. Logs: `artifacts/storage-failures-rust.log`, `artifacts/storage-failures-clippy.log`.
- The backup form regression passed repeated-click prevention, accurate failure messaging and retained retry input.
- Installed destination loss/reconnect, failed-attempt history, damaged/truncated rejection, preservation of the verified copy and unchanged task records passed. Full restore, document rollback, transfer and fresh-client daily work also passed. Log: `artifacts/storage-failures-installed.log`.
- Native candidate smoke passed rendered first-owner controls, normal close, reopening and child cleanup after a simulated crash. Log: `artifacts/storage-failures-desktop.log`.
- Production build, native compile, package scan and diff whitespace checks passed. Existing bundle-size and compiler compatibility notices remain.
- Candidate: `artifacts/storage-failures/HomesteadOS-0.1.0-acceptance.20260914.storage-windows-x64.zip`.
- ZIP SHA-256: `CA627647EDEEC94B987A853F754769D9B07C94687AFD3D60538DE5C3724131F9`.
- The first full frontend run had one five-second timeout in the unchanged demo-host owner-review test; it passed in isolation in 307 ms. Initial and focused logs are retained as `artifacts/storage-failures-frontend.log` and `artifacts/storage-failures-demo-focused.log`.

## Remaining limits

Physical disk-full and lost-media tests, network-drive behavior, large multi-year data, forced termination during commit, clean supported machines, human usability/accessibility and signed distribution remain release gates. No customer data was used and no release was published.
