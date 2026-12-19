# Recovery safety and request lifetime

Follow-up to #66/#69 and [transfer acceptance](RECOVERY_TRANSFER_2026-09-14.md).

Later follow-up: [interrupted recovery and workspace capacity](INTERRUPTED_RECOVERY_2026-09-14.md) adds restart recovery reports, failed-operation rollback, server-enforced reauthentication and workspace free-space checks.

## Changes

Backup creation, restore preview, restore apply and rollback no longer inherit the ordinary ten-second browser timeout. These service operations return only after verification; cancelling the browser's wait is not cancellation of the service operation. Routine API reads retain their bounded timeout. Explicit caller cancellation is respected, including requests already cancelled before submission.

The local API tracks mutations awaiting responses. Normal desktop close flushes queued canonical writes and refuses to stop the service while another tracked mutation is pending. Its message explains that saving or recovery may still be running. This covers normal close, not forced termination or power failure. Recovery displays a waiting message and locks its input fields during the operation.

Selected-module restore previously copied canonical records and legacy attachments but omitted the shared-document authority. It now rejects selections linked to shared documents in either the backup or current installation, with an explicit full-replacement recovery path. The same check runs inside the write transaction to catch links added after preview. This prevents silent partial recovery; it does **not** implement selected-module document recovery.

The restore picker now consumes the backup page's current history. A backup completed on that page becomes selectable immediately without a reload or retyping its path.

## Validation

- Frontend: **190 files / 624 tests passed**, two opt-in installed tests skipped in the ordinary suite. Network-boundary check passed. Log: `artifacts/recovery-safety-frontend.log`.
- Rust: **56 tests passed**, formatting and strict Clippy passed. Logs: `artifacts/recovery-safety-rust.log`, `artifacts/recovery-safety-clippy.log`.
- Request tests simulate fifteen-second verified responses for backup, preview, apply and rollback, checking pending mutation state before and after completion. Routine read timeout, already-cancelled submission and server-rejection cleanup are tested. These simulated response delays are not a large-database performance benchmark.
- Transaction tests reject document links in the source or destination before changing the selected record. Installed acceptance also checks that rejected partial recovery preserves the edited task and document version.
- Production build, native compilation and package scan passed. Existing bundle-size/compiler compatibility notices remain.
- Native package smoke test passed rendered first-owner controls, normal close, reopening and crash cleanup. The pending-mutation refusal is unit-tested at the request-state boundary; a human attempt to close during a real backup has not been verified.
- Package: `artifacts/recovery-safety/HomesteadOS-0.1.0-acceptance.20260914.safety-windows-x64.zip`.
- ZIP SHA-256: `3DFDA90C110AABA289579A63D5236FDBE168B3BFDEB5F55A06C11656577016B9`.

The installed recovery fixture now contains a roughly 640 KB synthetic text document, close to the 700 KB V1 per-file limit. It checks downloaded contents and hashes, restored/rolled-back versions, transfer and a separate fresh client's completed daily work.

Final installed drill: **all three phases passed** (source creation; larger-document recovery, partial-recovery rejection, rollback and repeated transfer; fresh-client daily work). Log: `artifacts/recovery-safety-transfer.log`. Native smoke log: `artifacts/recovery-safety-desktop.log`. Final diff whitespace check passed.

## Remaining gates

Selected-module recovery with shared documents remains unsupported. Large multi-document/multi-year datasets, low disk, lost media, network-drive stalls, forced shutdown during restore, clean supported Windows machines, human accessibility/usability and signed distribution still need acceptance. Removing an inappropriate ten-second deadline does not provide durable background jobs or prove those failure cases.

All installed fixtures are isolated. No customer data was accessed and no package was published.
