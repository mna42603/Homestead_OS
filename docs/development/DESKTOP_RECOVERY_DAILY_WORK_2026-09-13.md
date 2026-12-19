# Desktop, recovery, and daily-work readiness

User-authorized scope: native local installation/first run; backup, restore and failed-update recovery; livestock, garden and property maintenance with minimum repeated entry. This continues the Windows #76/#81 acceptance scope and the prior installed-owner/task slices. No release was published and no production credentials or existing homestead records were used.

## Delivered behavior

### Native install and first run

The package now includes `Install.exe` and `app/HomesteadOS.exe`, compiled as Windows x64 applications with the Microsoft WebView2 SDK. The setup window installs for the current Windows account, preserves existing data, creates a Start menu shortcut, and validates then stops the service. The desktop launcher starts the selected installation's loopback service, loads the bundled interface, routes a new installation to owner creation, and stores its WebView profile under the selected data root. No Vite, Node or Rust is required in the package runtime.

The launcher limits navigation to its own origin, disables host objects and developer tools, and denies unsolicited WebView permissions/new windows. A named mutex prevents two desktop windows for the same data root. It monitors service exit and provides retry guidance. An OS job terminates the owned service if the launcher crashes after startup. Ordinary close waits for the application's queued data-platform writes before stopping the child.

The Rust API serves only the bundled `ui` folder adjacent to its executable; the SQLite/data directory is not a static document root. Existing authenticated document and recovery APIs remain authoritative.

The setup checks WebView2. When an offline runtime installer is supplied through the existing build option, setup can install it; otherwise it reports the missing prerequisite without creating an owner or changing records. The SDK download is pinned to version `1.0.3800.47` and a SHA-256 digest. Its license accompanies the package. Implementation references: [Microsoft WinForms/WebView2 guide](https://learn.microsoft.com/en-us/microsoft-edge/webview2/get-started/winforms) and [runtime distribution guidance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution).

### Recovery and upgrade

Installed acceptance now creates an encrypted backup using the real API, changes saved work, rejects an incorrect backup passphrase without changing records, restores the original work, rolls back that restore to the later edit, and restores the backup again. Every stage verifies the database result independently of a browser cache. Subsequent login, repair and reinstall verify the domain records remain intact.

Testing exposed that the restore UI had no account-password confirmation despite the API requiring elevated session authorization. The UI now confirms the current account password before apply/rollback, uses masked inputs for both account and backup credentials, and reloads after replacement so the old in-memory model cannot keep editing stale data.

Package replacement stops the service, creates and hash-verifies a safety snapshot of SQLite/root files and document originals within the local data root, and only then replaces binaries. Failed startup restores the verified snapshot and previous binaries/port. Snapshots remain under `backups/pre-update-*`; they are local rollback copies, **not encrypted portable backups**, and should not be moved outside the protected data directory. A known schema downgrade is rejected. Acceptance uses both a deliberately invalid executable and a valid next-version fixture on the current schema; it does not prove an unspecified future schema migration.

### Daily work and reduced entry

| Journey | Reused context | Completion result |
| --- | --- | --- |
| Livestock care | Animal/group name, recorded location, configured care instructions and routine IDs | One attributed completion and completed schedule; later routine edits preserve the completed occurrence |
| Garden planting | Accepted crop plan, placement, selected date and stage | Completion records the actual local date while retaining the selected date |
| Property maintenance | Asset, instructions, configured parts/tools, interval and schedule | One maintenance-history record and one next occurrence; estimates are not copied into actual time |

Ordinary completion needs no second log form. Notes and actual time remain optional. Configured checklist steps require explicit confirmation; the confirmed step text is saved in completion history. Missing confirmations are rejected by the shared operation, so alternate UI surfaces cannot silently bypass the work steps. Required meter readings remain actual user input and are not guessed.

## Acceptance and reproducibility

Late-evening acceptance also verifies that maintenance completion/advancement and upcoming care use local calendar dates. This fixes the prior UTC slicing that could record tomorrow's maintenance date while task and garden history recorded today.

`scripts/test-windows-package-lifecycle.ps1` builds an isolated unpublished package and runs desktop rendering/shutdown, synthetic owner/domain work, encrypted recovery, repair, failed-update rollback, same-schema upgrade, uninstall retention and reinstall. Each owner/domain verification uses a fresh Vitest process and fresh browser storage. Credentials remain ephemeral and are not written to the report.

`scripts/test-windows-desktop.ps1` installs the exact package in another isolated directory, opens the actual WebView2 first-owner page, confirms rendered password/owner controls, closes normally, then reopens and simulates a launcher crash to check child cleanup. This is automated rendered-page evidence, not a human usability or accessibility review.

`scripts/new-windows-sandbox-acceptance.ps1 -PackageDirectory <built package>` prepares a Windows Sandbox configuration with networking and clipboard disabled, a read-only package mount and an isolated writable result directory. The packaged clean-machine script uses only Windows/PowerShell and the native executable; it does not use repository dependencies.

Test host: Windows 11 Home x64, build 26200; installed WebView2 Runtime 152.0.4191.66. Windows Sandbox was not available, and the Windows UI-control tool could not connect to its native pipe. **A clean-machine pass, Windows 10 pass, human first-owner interaction review, display-scaling/accessibility pass and missing-runtime installation pass are not claimed.**

## Validation results

- Final full frontend suite: **188 files / 615 tests passed**, with the two installed tests intentionally skipped in ordinary unit runs and executed by the package harness. Network-boundary check passed. Log: `artifacts/desktop-regression-final.log`. This includes the final close-flush and local-date changes.
- Rust: **55 tests passed**; `cargo fmt --check` and `cargo clippy --workspace --all-targets -- -D warnings` passed. Existing upstream future-compatibility notice remains. Logs: `artifacts/desktop-rust-tests.log`, `artifacts/desktop-clippy.log`.
- Production TypeScript/Vite and native launcher compilation passed. Vite bundle-size warnings remain; these are not performance acceptance results.
- Final package: `0.1.0-acceptance.20260913235320`, under `artifacts/owner-acceptance-62edceb373e44988b3cf90aab7859722`. ZIP SHA-256: `F3030327040C9B0F2CDEFA5CCF6233A3977A6856F1F5772FB8BA187746E75D77`.
- Native acceptance on this package passed bundled first-owner rendering, normal close, reopening and child cleanup after a launcher crash. The self-test uses the actual WebView2 control and bundled UI.
- Final package lifecycle passed all six installed Vitest phases: initial owner/domain creation; encrypted restore/rollback; repair verification; broken-update recovery verification; valid next-version fixture verification; reinstall verification. The task, animal care, garden actual date, maintenance history, next occurrence and owner attribution survived. Log: `artifacts/desktop-complete-acceptance-final.log`; machine-readable result: the package artifact directory's `acceptance-result.txt`.
- Prepared clean-machine configuration: `artifacts/clean-windows-7d291196a7a1443a9508739fd9953d53/HomesteadOS.wsb`. It has not been executed on this Windows Home host.
- Final diff whitespace check passed. All test data and artifacts are isolated below `artifacts/`; none was published.

## Remaining release gates

Update: [September 14 transfer acceptance](RECOVERY_TRANSFER_2026-09-14.md) adds document-bearing restore/rollback and recovery between two isolated installations, and fixes the fresh-client identity defect found by that drill. Physical second-computer testing remains outstanding.

Run the prepared package on clean supported Windows machines, including missing/offline WebView2, Windows 10, standard-user permissions and scaling. Exercise an actual supported schema-version upgrade and interrupted migration, insufficient disk space, attachment-bearing recovery, and recovery onto another computer. Validate signing and distribution with the approved release credentials before publishing. The package remains an unpublished engineering artifact, not approval to accept customer money or records.
