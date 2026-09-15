# Interrupted recovery and workspace capacity

Follow-up acceptance for #69, building on [recovery safety](RECOVERY_SAFETY_2026-09-14.md).

Later follow-up: [destination loss and damaged-archive acceptance](STORAGE_FAILURES_2026-09-14.md) verifies disconnect/reconnect, failed-attempt history and preservation of a good backup while rejecting damaged copies.

## Problem and behavior

Restore could record an operation as applying, then stop before producing its successful report. Startup recovered backup run states but ignored restore states; the report endpoint omitted failures without a report, and rollback accepted only completed restores. A verified safety archive could therefore exist without a usable recovery action.

Startup now marks unfinished restores failed and retains the safety archive reference. Failed reports explicitly show that completion was not verified, with unknown counts instead of invented zero counts. The recovery panel shows the failure and offers rollback when a safety archive is recorded. Rollback decrypts and verifies that archive before applying it.

Restore and rollback claim their operation state before proceeding; failures after the claim are marked failed. Interrupted rollback follows the same recovery path. Rollback now enforces password reauthentication in the service, matching the existing interface requirement. Attachment staging during rollback occurs before the database replacement.

Recovery checks free space in the homestead data volume before creating its validation workspace and before staging attachments. It budgets two copies of the relevant bytes plus a 16 MiB reserve. Capacity can change after a check; filesystem errors still fail the operation and preserve the recorded safety archive. This preflight is not a guarantee against disk exhaustion by another process.

## Repeatable drill

Run:

```powershell
./scripts/test-windows-recovery-transfer.ps1 -PackageDirectory <candidate> -InterruptedRestore
```

The harness creates a new isolated installation with a synthetic owner, completed daily work and a roughly 640 KB document. It creates a verified backup, edits the task and document, and performs a restore with a verified safety archive. It then stops its service and uses a narrowly scoped test helper to stage the persisted state of an interrupted restore. The helper accepts only this harness's artifact directory and checks synthetic record identity before touching the fixture database.

After restarting the installed service, the drill checks that the failed report is visible, rollback without password reauthentication is rejected, password confirmation permits rollback, the earlier task edit and document version return, and a separate fresh client can still read completed daily work. This is a deterministic restart-state drill, not an actual mid-write process kill or power failure.

## Validation

- Frontend: **190 files / 625 tests passed**; three installed tests skipped in the ordinary suite and exercised by opt-in harnesses. Network-boundary check passed. Log: `artifacts/interrupted-frontend.log`.
- Rust: **58 tests passed**, formatting and strict Clippy passed. Logs: `artifacts/interrupted-rust.log`, `artifacts/interrupted-clippy.log`.
- Installed restart-state drill passed failure visibility, rejection of rollback without elevation, verified safety-backup rollback, restored document version and fresh-client daily work. Log: `artifacts/interrupted-installed.log`.
- Ordinary restore/rollback/transfer and fresh-client daily work passed on the same candidate (`artifacts/interrupted-transfer-regression.log`). Native first-owner rendering, normal close, reopening and crash cleanup passed (`artifacts/interrupted-desktop.log`). Final diff whitespace check passed.
- Production build, native compilation and package scan passed. Existing Vite bundle-size and compiler compatibility notices remain.
- Candidate: `artifacts/interrupted-recovery/HomesteadOS-0.1.0-acceptance.20260914.interrupted-windows-x64.zip`.
- ZIP SHA-256: `F067CD993D6EC76609D47B7B48169CE6DC22FF61A61B31C1F3E506C780EA4613`.

## Remaining limits

Physical disk-full, lost-media, multi-year dataset, forced termination during file commit, clean-machine and human usability/accessibility tests remain release gates. No production data, release credentials or external publication are involved.
