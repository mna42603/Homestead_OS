# Installed recovery transfer readiness

Scope: follow-up acceptance for #66 and #69. This extends the September 13 desktop/daily-work evidence with a second isolated Windows installation and real shared-document contents.

Later follow-up: [recovery safety and request lifetime](RECOVERY_SAFETY_2026-09-14.md) adds partial-recovery safeguards, long-operation waiting, pending-write close protection and a larger document fixture.

## Defect found and corrected

The first packaged drill restored a backup successfully according to the API, including document bytes, but a fresh frontend showed no completed livestock, garden or maintenance work. Full restore had remapped the database partition to the destination farm ID while retaining the source farm inside stable record IDs. The frontend reads those records by their stable source prefix.

Full replacement now preserves the backed-up farm identity, record IDs, payloads, history and document links. The destination retains its installation identity. Local farm references, including backup destinations and active context, change inside the same deferred-foreign-key transaction. The existing encrypted safety backup provides the reverse transition: rollback restores the destination's previous farm and bootstrap account. Selected-module restore retains its existing behavior.

Full restore previews now count shared-document blobs as well as legacy attachments. Previously a backup containing a shared document could display zero attachments.

## Reduced effort and explicit decisions

Restore offers completed backups already known to this installation, fills the saved path, and revalidates the archive before applying it. Manual paths remain available for transferred backups. Conflict choices start blank and must be selected deliberately. Restore and rollback buttons require the credentials they actually need.

## Repeatable installed drill

Run `scripts/test-windows-recovery-transfer.ps1 -PackageDirectory <unpublished package directory>` from a development checkout. It allocates two new app/data directories and loopback ports, generates an ephemeral synthetic password, and stops both services in its cleanup path. No existing homestead data is used.

The drill proves:

- owner, manual task, livestock care, garden stage and maintenance completion persist;
- a document linked to a task is included in an encrypted backup;
- a wrong passphrase is rejected;
- full restore returns original task payload, document hash and downloadable contents;
- rollback returns the later document version and task edit;
- a fresh installation accepts the backup and its original owner can sign in;
- rollback restores the destination's prior farm and temporary owner;
- a second transfer works, and a separate fresh-client process sees all daily-work history without duplicated completions.

Initial failure evidence: `artifacts/recovery-transfer-first.log`. Passing fixed-service evidence: `artifacts/recovery-transfer-fixed.log`. These runs use two installations on the same Windows 11 host, not two physical computers.

## Validation

- Frontend: 189 files / **616 tests passed**; two installed tests skipped in the normal suite and executed separately by the acceptance harness. Network-boundary check passed. Log: `artifacts/recovery-frontend-regression.log`.
- Rust: **55 tests passed**, `cargo fmt --check` and strict Clippy passed. Logs: `artifacts/recovery-rust-regression.log`, `artifacts/recovery-clippy.log`.
- Production TypeScript/Vite build, native launcher compile, package scan and diff whitespace check passed. Existing bundle-size and upstream compatibility warnings remain.
- Final unpublished package: `artifacts/recovery-final/HomesteadOS-0.1.0-acceptance.20260914.recovery2-windows-x64.zip`.
- ZIP SHA-256: `2396A9B026B4BA0A3B053F46FE2AB401349A5C66A675164061CA57486147D75F`.
- Native final-package acceptance passed rendered first-owner controls, normal shutdown, reopening and child cleanup after simulated launcher crash. Log: `artifacts/recovery-final-desktop.log`.
- Final-package transfer acceptance passed all three installed phases: source daily-work creation, document-bearing recovery/rollback/repeated transfer, and separate fresh-client daily-work verification. Log: `artifacts/recovery-final-transfer.log`.

## Remaining limits

This is not a public-release sign-off. Clean Windows 10/11 machines, missing/offline WebView2 installation, human usability/accessibility, low disk, actual cross-schema/interrupted migration and signing/distribution remain unproven. Large-backup response times and selected-module recovery with shared documents need dedicated acceptance. The current new-installation API requires no canonical records and only its bootstrap owner; recovery after normal onboarding can use the explicit full-replacement flow.

No release was published and no customer records were accessed.
