# Disaster recovery runbook

Status: acceptance procedure for issue #69

This runbook covers the authoritative Homestead Host service and web bundle on Windows and macOS. It does not authorize in-place experimentation on the only good database or backup archive.

## Non-negotiable safety rules

1. Stop the Homestead Host before copying or replacing its application-data directory.
2. Never restore over the only good copy. Copy the selected encrypted .age archive to a separate tested local volume, record its SHA-256 digest, and make the drill copy read-only where the platform permits.
3. Verify the drill copy before changing primary storage. A failed verification, unknown format, incomplete manifest, incompatible schema, or incorrect passphrase uses the same non-revealing failure message and stops the drill.
4. Preserve the original application-data directory by renaming it with a UTC timestamp. Do not delete it until the restored host has passed every exit check and the retention period has elapsed.
5. Use a newly created empty destination for automatic restore safety backups. Do not point safety backup creation at the source archive.
6. Disconnect real remote-provider credentials from a drill. Use a dedicated test bucket and least-privilege credentials when the remote portions are exercised.

Record the application version, operating system version, package/build identifier, archive ID, archive SHA-256, source and target schema versions, operator, start/end timestamps, and every check result.

## Recovery procedure

### 1. Establish a trusted archive

- Test the local destination. If it is missing, reports low space, or resolves to an unexpected mount, stop without writing.
- Verify the encrypted archive through the restore preview. Do not infer validity from a filename, object metadata, or a successful download alone.
- For NAS or remote storage, copy the verified archive to a tested local recovery folder before restore. Provider recovery must never be required for the local restore transaction to finish.

### 2. Isolate failed primary storage

- Stop the host.
- Rename the application-data directory to a timestamped quarantine name on the same volume when possible.
- If the primary database is corrupt or an update/migration was interrupted, do not edit it in place. Retain it as evidence and start the current package with a clean application-data directory.
- Confirm the clean installation contains only its bootstrap owner and no canonical farm records before selecting new-installation restore.

### 3. Preview, safety-back up, and apply

- Preview the verified archive and review schema movement, farm identity, record/attachment counts, conflicts, and authorization checks.
- For a populated installation, explicitly resolve every conflict. There is no default merge.
- Supply a tested safety destination. Apply creates and verifies a separate encrypted safety backup before the database transaction begins.
- Confirm using the stable backup ID shown by preview. A failed safety backup or failed integrity check stops apply.
- Keep the host offline from other clients until apply, attachment commit, quick-check, foreign-key checks, and active-owner checks complete.

### 4. Exit checks

- Sign in as an active owner and confirm a manager-only backup query succeeds; confirm a non-manager is still denied.
- Confirm record counts and representative record history match the preview report.
- Open representative attachments and verify their recorded hashes and source links.
- Run health diagnostics: SQLite quick-check is ok, foreign-key violations and missing active attachments are zero, and no active backup/restore run remains.
- Generate a support-bundle preview and inspect the selected categories, any case ID, and reproduction note before downloading or sharing it. It may contain aggregate counts and an opaque installation fingerprint, but no paths, names, payloads, credentials, passphrases, attachments, or log contents; Homestead OS never uploads it.
- Restart the same package twice. Migrations must remain applied exactly once, and the restored counts, links, history, and authorization must not change.
- Create and verify a new encrypted backup to a different tested destination before releasing the host for normal use.

## Required drill matrix

| Drill | Procedure and expected result | Automated evidence |
|---|---|---|
| Clean installation | Restore into a bootstrap-only installation; integrity and owner authorization pass. | restore::tests::clean_install_restore_preserves_history_source_links_and_attachments |
| Corrupted primary storage | Quarantine the damaged directory, start clean, preview a copied archive, and restore without modifying the quarantined copy. | Clean-install drill plus generic corruption rejection tests |
| Interrupted migration/update | Preserve the old directory, run the current package against a clean target, restore, restart twice, and confirm migration count and records are stable. | Clean-install drill and repeated migration tests |
| Lost destination / low space | A missing or unexpected mount and insufficient space stop before finalization; returning storage exposes the unchanged archive. | backup::tests::destination_probe_reports_unavailable_paths_and_space_boundaries and lost_destination_recovers_without_overwriting_the_only_good_copy |
| Incorrect or lost credential | Incorrect archive credentials reveal no secret-dependent detail. Lost remote credentials require reconnection; local archives remain usable. | backup::tests::incorrect_credentials_and_corruption_are_rejected and remote credential-boundary tests |
| Corrupt or incomplete archive | Preview or verification stops before live writes and uses the generic validation response. | Backup corruption, incompleteness, lineage, and unsafe-path tests |
| NAS/cloud unavailable then restored | Provider failure leaves the local archive unchanged; retry resumes missing multipart parts or reuses a fully read-back-verified object. | Folder loss drill and remote resume/idempotency tests |
| Repeated restore/migration | A repeated selected, full, or new-installation restore is deterministic; migrations remain applied once. | Restore repeatability tests and migration assertions |
| Attachment/source-link integrity | Active attachment files exist and provenance fields and record history survive. | Clean-install drill |
| Authorization/redacted diagnostics | At least one active owner survives; repair preserves authoritative history; support output contains only approved aggregates. | Restore and backup-operation authorization, repair, and redaction tests |

## Platform acceptance

The Disaster recovery acceptance workflow runs on current GitHub-hosted Windows and macOS runners. Each platform installs the locked frontend dependencies, runs the focused client tests, builds the production web bundle, runs all Rust tests and strict Clippy, builds the release core service, and uploads the service, web bundle, and runbook as a recovery candidate.

A platform is not accepted from compilation alone. Its matrix job must finish successfully, and any manual destination/provider drill must be attached to the release record with the evidence fields listed above. A real provider recommendation is outside this runbook; capability, cost, terms, region, and platform support must be verified directly with the selected service.
