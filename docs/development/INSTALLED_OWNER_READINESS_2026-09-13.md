# Installed owner and retained-work acceptance

Later work: [desktop, recovery and daily-work implementation](DESKTOP_RECOVERY_DAILY_WORK_2026-09-13.md) supplies the native launcher and expands recovery/domain acceptance. The limitations below describe this earlier slice.

Follow-up to the Windows package lifecycle acceptance scope (#81 and dependencies #76–#80) and the task workflow readiness slice. This is unpublished local validation, not launch approval.

## Reproduced defects and fixes

- A fresh browser session generated a new default farm/settings document before authentication. Browser migration imported it over an established context; owner synchronization then failed with `The saved identity document belongs to another farm context.` The first create/complete phase passed, while repair plus a fresh session failed. Generated setup documents now carry exact-value provenance. When the corresponding authoritative document exists, unchanged generated defaults are retired as browser sources and the saved document is loaded. Edited values and legacy-derived settings are not classified as disposable defaults.
- Packaged startup accepted a generic healthy response without proving it belonged to the child process. It now rejects an occupied port and verifies the child owns the loopback listener.
- An inherited `DATABASE_URL` could override the chosen data directory. Packaged startup clears that override for its child and restores the caller environment afterward.
- Package replacement/removal accepted nested app/data roots and unrelated directories. Shared path checks reject filesystem roots, junction/symlink ancestors, overlapping roots, unrecognized installations and mismatched data roots. Explicit data-removal confirmation is checked before removing binaries; data removal requires a recognized installation.
- Stop verifies process start identity when recorded, and waits for exit before replacement. Installer rollback restarts the previous service. Build failure stops packaging instead of copying stale output.

## Repeatable acceptance

Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/test-windows-package-lifecycle.ps1` from the repository. It builds a new version under a unique `artifacts/owner-acceptance-*` directory, uses an available loopback port, and creates only synthetic credentials and work. Credentials remain in process memory/environment and are restored afterward. Existing user databases are not used. Artifacts and synthetic data are retained for inspection; owned services are stopped.

The harness exercises the real frontend services against the packaged Rust service in three separate Vitest processes:

1. Install; create first owner; synchronize identity; create a task with existing work instructions; complete it once; flush to SQLite.
2. Repair/restart; log in with fresh browser storage; retrieve the same task, owner attribution, completed schedule and one completion; reject duplicate completion.
3. Uninstall preserving SQLite; reinstall; repeat fresh-session retrieval and duplicate prevention.

It also verifies a Unicode/space data path, selected database location despite an invalid inherited override, restoration of caller environment, and occupied-port rejection. `scripts/test-windows-package-paths.ps1` independently checks invalid roots, containment and installation/data identity with synthetic fixtures.

## Validation evidence

- Final unpublished package: `0.1.0-acceptance.20260913225033`; ZIP SHA-256 `26BA27A7E157D1EF3D02F725194E0F7D5EF45F80479A9FAA3D2631E69761BDF4`.
- Artifact directory: `artifacts/owner-acceptance-51faff31750741c2afd4488c86c0fbc7`; `acceptance-result.txt` records all lifecycle checks passed. Full log: `artifacts/owner-journey-validation-final.log`.
- Production TypeScript/Vite build, current Rust release build, payload scan/inventory/SBOM, and all three installed journey phases passed.
- Path safeguard checks passed. Focused frontend regressions: 4 files / 27 tests passed.
- Final full frontend run: 188 files / 612 tests passed, plus the network-boundary check (`artifacts/owner-regression-validation-final.log`). The installed journey is intentionally skipped in ordinary unit runs and passed separately in all three lifecycle phases. One initial metadata-key expectation was corrected before this final run.
- Final `git diff --check` passed.
- No Rust source was changed in this slice; the previous slice's 55 passing Rust tests remain the unit-test baseline. No release, installer or deployment was published.

## Scope and open gates

This proves packaged-service persistence using the application's service/model code. It does **not** prove the native UI launch journey, rendered first-owner interactions, clean Windows installation, code signing, WebView2 provisioning, password recovery, expired sessions, unavailable-service recovery, or backup/restore. The documented native WebView2 launcher is absent from the current package; bundled UI files and a running API alone do not provide the promised customer launch experience.

The general legacy-browser migration conflict policy still needs review: the server can replace existing records when importing another browser source. This slice specifically prevents untouched generated setup defaults from replacing established setup. It does not authorize broad migration or repair of existing customer data.

Next gates: native launcher and first-run experience; backup/restore and upgrade rollback on a clean machine; authenticated UI acceptance including session loss; then the same complete-once, minimum-input acceptance for livestock, garden and maintenance.
