# Readiness work and functional test coverage

This work follows the local-installation roadmap and issues #59, #214, #217, and the account/data-platform readiness work. Mike's priority is to reuse known information and reduce the effort required to record real work. No real household records were changed by acceptance tests, and no release was published.

## Changes across roadmap items 1–4

| Item | Changes | Evidence |
| --- | --- | --- |
| 1. Account and data safety | Browser migration refuses collisions with installed records. Startup can retry or explicitly retain the browser copy while using installed records. Failed saves stay in an ordered queue; retries reuse operation IDs and block fallback writes. Account creation/deactivation request the password confirmation required by the service. Owners can create another owner and use the existing elevated recovery API; all users can change their own password. | Runtime and migration regressions; real installed role, password, session, and recovery checks. |
| 2. First-day experience | A growing area can start with its environment and name. Measurements and conditions are explicitly deferred, not fabricated. Existing short animal/asset/task paths remain covered. Account service guidance describes reopening the application. | All available growing-area types exercised; mobile create/save/reload; onboarding save/reload; native launch checks. |
| 3. Less repeated entry | A manual expense's single allocation follows its total. Asset selection supplies the expense asset and clears incompatible maintenance links. Maintenance-history choices respect the chosen asset. Manual expenses no longer require an OCR-specific confirmation. Existing task completion continues to create linked livestock/garden/maintenance history once. Document lists use the correct record filter. | Browser manual expense persistence; installed daily work and linked history; scoped document, unlink/archive, backup and fresh-installation recovery checks. |
| 4. Correctness and usability | Operational date defaults use local dates. Absent/invalid/old observations do not imply safe conditions. Old forecasts do not produce outdoor-work recommendations. Mixed weather units are normalized. Phone garden navigation wraps. Saving and failed-save feedback is visible. Document-loading failures offer retry instead of claiming an empty record. | Weather and date regressions; browser phone scaling, keyboard, focus, setup layout, and entry workflows. |

## Functional coverage map

“Covered” here refers to the named automated checks. It does not mean every possible combination or physical device was tested. The accompanying CSV records individual frontend test results, including skipped tests and static contracts.

| Area | Entry and options exercised | Editing/removal and history checks | Scope |
| --- | --- | --- | --- |
| Accounts | Owner bootstrap; all five account roles; password change; second-owner recovery | Deactivate each secondary role; old sessions rejected; self-deactivation blocked; lower-role account-list access rejected | Installed service plus UI component tests |
| Setup | Onboarding progression, repeat/resume, location/acreage choices, module/settings eligibility; mobile profile save/reload | Logo/removal and settings behavior covered by existing contracts; actual image-input device workflow still needs manual acceptance | Repository/component/browser coverage |
| Tasks | All configured task categories; creator/assignee context; source-driven daily work; checklist/verification rules | Edit/archive/restore/delete unused tasks; completed-history protection; duplicate completion rejection; failed-write retry | Repository, browser, installed persistence |
| Calendar | All event categories; standalone event creation; event plans; recurrence/reminder and visibility contracts | Edit/archive/restore/delete standalone records; generated/linked-event protection; keyboard cancel/focus | Repository and browser |
| Garden | Every nondeprecated growing-area type with explicitly unknown measurements; planting, commitment, spacing, succession, timing, risk and recalculation suites | Edit/archive/restore/delete unused areas; dependency-protected deletion; completed work retained | Repository, mobile browser, installed lifecycle and transfer |
| Livestock | All species and catalog breeds; every origin and identifier type; existing individual/bulk intake, group, health, breeding, housing, care and production suites | Group and record corrections/voiding covered by domain suites; linked daily-care completion verified installed | Domain/component/browser plus installed daily work; exhaustive UI option combinations remain unverified |
| Property | All 58 asset types; all ownership and lifecycle catalog options; manual expense total reuse; maintenance plans/meters/reminders | Fresh unused assets delete; edited/history-bearing assets resist deletion; retire/restore; expense link corrections | Repository, browser and installed service |
| Documents | Correct record-scoped listing; upload, download, replacement; wrong/unavailable service state | Unlink one record without removing another link; archive; full backup/restore and version rollback | UI regression plus installed service |
| Inventory | All four quantity types, thirteen unit choices, and nine stock actions through browser forms and the actual service. Transfers now save a balanced pair; observed counts derive their adjustment from reviewed stock. Selected items supply valid units. | Archive/restore a zero-stock item; reject item and ledger deletion; preserve immutable transactions; duplicate submission guard | Browser, installed service, and existing receipt/reservation/reversal/permission suites |
| Homeschool | Seven progress models, four confidence choices, four attendance states, five evidence kinds, profile creation and editing; saved learner names and local dates reused | Graduation/reactivation and append-only corrections; portfolios and fresh-installation persistence; existing resource/plan lifecycle suites | Browser plus installed records/recovery; deeper combinations of curriculum, resources and integrations still need independent acceptance |
| Weather | Empty, stale, invalid/future timestamps, mixed units; existing provider and consent tests | Local history retention and unavailable-provider behavior | Automated fixtures; no external weather-provider calls made |
| Backup/install | Isolated package install, account/work persistence, disconnected destination, damaged copies, encrypted full restore, fresh installation transfer | Attachment rollback, native close/reopen and service cleanup; prior interrupted-restore and package lifecycle evidence retained | Same-computer isolated installations; not clean-machine or physical power-loss proof |

## Remaining release gates

- A sole owner who loses their password still cannot recover through the supported second-owner path. Another owner must be established while access is available. No local-authentication bypass was added.
- Selected-module restore involving shared documents remains explicitly blocked; full restore is the supported path.
- The ordinary automated suites and expanded catalog matrices do not prove every UI option combination. Deeper curriculum/resource combinations, device file inputs, and live optional integrations still need independent hands-on acceptance.
- Clean supported Windows machines, a physical second computer, large realistic datasets, removable/network storage interruption, physical power loss, and independent household usability/accessibility testing remain release gates.
- Installer signing/distribution and the commercial release decision are not part of this unpublished local build.

Public testing should use a clearly labeled candidate with these limits. Paid readiness still requires public testing with no unresolved serious defects; the automated counts alone do not establish that condition.

## Reproducing the checks

Run the frontend suite with two workers and a JSON report, the Rust workspace tests, formatting, and strict Clippy. Build a new immutable acceptance version with `scripts/build-windows-installer.ps1`. Run `scripts/test-windows-recovery-transfer.ps1` and `scripts/test-windows-desktop.ps1` against that package. The recovery harness creates new synthetic installation directories and stops its services afterward.

## Validation and candidate

- Final full frontend regression: **793 passed across 196 files**, three installed tests intentionally skipped in the ordinary run. A final account-focus/deactivation regression adds one case, giving **794 unique passing cases** in the [coverage CSV](OVERNIGHT_TEST_COVERAGE_2026-09-14.csv). **68 are static contract cases**, not interaction tests. Logs: `artifacts/overnight-complete-frontend.log`, `artifacts/overnight-account-final.log`; machine-readable results: `artifacts/overnight-complete-test-results.json`, `artifacts/overnight-account-final-results.json`.
- Rust workspace: **60 passed**. Formatting and strict Clippy passed. Logs: `artifacts/overnight-rust.log`, `artifacts/overnight-clippy.log`.
- Production and both demo compositions built locally. The final package passed the release payload scan (46 files), with its inventory and SBOM generated. No public release was created.
- Browser focused acceptance: **7 passed**, covering both new entry flows, all setup tabs at four viewport widths, account-dialog cancellation, phone scaling, onboarding persistence, and growing-area help/cancel. Log: `artifacts/overnight-browser-final.log`. An earlier mobile overflow finding was corrected by wrapping garden workspace tabs.
- Final candidate two-installation acceptance passed: every account role, permission rejection, password change, elevated owner recovery, revoked sessions, synthetic task/asset/area lifecycles, document unlink/archive, encrypted full recovery, version rollback, and fresh-client verification. Disconnected destinations and damaged/truncated archive copies also passed. Both managed services were stopped afterward.
- Final native acceptance passed: application startup, bundled UI, rendered first-owner page, close/reopen, child-service shutdown, and child cleanup after a launcher crash. This remains same-host WebView2 evidence, not clean-machine acceptance.

Candidate: `artifacts/overnight-complete/HomesteadOS-0.1.0-acceptance.20260914.overnight4-windows-x64.zip`.

SHA-256: `131973A24D05027DE61F49BA9C73BD647B2D85460E55097F704B6877C3883474`.

Final package logs: `artifacts/overnight-complete-build.log`, `artifacts/overnight-complete-installed.log`, `artifacts/overnight-complete-desktop.log`.

The broader production browser pass completed 33 cases initially; two assertions were corrected (UTC versus local day, and an ambiguous status locator), and both passed their focused rerun. Two demo-only cases were skipped in the production project. Logs: `artifacts/overnight-browser-broad.log`, `artifacts/overnight-browser-corrections.log`. The expanded Inventory and Homeschool option matrices passed; education exports produced both JSON and Markdown, and both module layouts were checked at phone width. Logs: `artifacts/overnight-coverage-browser-v2.log`, `artifacts/overnight-coverage-browser-final.log`, `artifacts/overnight-inventory-phone-final.log`. The last log proves the toolbar overflow correction after the otherwise-passing Inventory matrix.

## Additional defects found by option testing

The Inventory form previously retained the first item's unit after changing items. It also offered transfer and count operations without the paired transfer records or reviewed/observed balances required by the service. The form now limits units to the selected item's quantity type, supports named storage locations, saves transfers atomically, and calculates a count adjustment from what the user actually observed. The same entry builder is exercised by browser forms and the actual installed service. Duplicate submissions are guarded while a save is pending.

Five Homeschool selectors previously displayed participant IDs. They now reuse the saved learner names while retaining stable IDs in records. Learning records default to the local date. The installed fixture covers learner creation/editing, graduation/reactivation, all progress/evidence/attendance choices, a correction preserving the original, and a portfolio, followed by fresh-installation recovery verification.
