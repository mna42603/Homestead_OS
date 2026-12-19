# Live user-workflow acceptance — in progress

The previous roadmap handoff did not prove every function or every calendar side effect. This follow-up uses the Browser skill to operate the real installed service with synthetic records through visible UI controls. It does not seed domain records through fixtures or bypass the forms. Physical devices remain a separate gate.

## Current status — incomplete; additional live workflows tested

This pass created real synthetic entries through the installed UI in Tasks/Calendar, Garden, Livestock, Property, Inventory, setup and Homeschool. Several scheduling, authority, live-refresh and usability defects were fixed. It does **not** establish that every function works.

At the manual event deletion check, Chrome's native confirmation stalled browser control. Accepting it through the supported browser tool timed out; subsequent page inspection also timed out. The owner dismissed the confirmation. Live inspection confirmed **QA veterinary appointment (copy)** was deleted and the original remains on September 19 at 11:30. Testing resumed; remaining gates are still pending.

Latest validation: production build passed; network boundary passed; **813 frontend tests passed, 3 skipped**; subsequent export archive and mapping/recurrence checks passed **11 tests**. Rust workspace **66 passed**. Saved SQLite integrity is **ok**. A consistent synthetic database snapshot is retained at `artifacts/user-acceptance-checkpoint-20260915.db`. Supplemental read-only audit verifies education collection counts and persisted maintenance/education dates. This snapshot and audit do not count as a UI backup/restore pass.

Latest UI is copied only to the isolated installation (build17). The original roadmap4 ZIP is unchanged and lacks these fixes. No replacement package or release is claimed ready.

### Exact remaining gates

- Resume native deletion confirmation; finish manual Task create/edit/recurrence/checklist/assignment, event recurrence, generated-record deletion protection, filters and tablet/keyboard/phone layouts.
- Complete Garden archive/restore/dependency handling, occupancy moves, perennial specimen records, response-plan acceptance and recalculation combinations.
- Complete livestock group count/transfer/split/merge/promotion, animal profile/weight, incubation/hatch/offspring, housing movement, meat production/corrections, additional clinical/withdrawal types and sales preparation.
- Complete asset edit/retire/restore/dependency protection, usage-based maintenance, shared document/receipt uploads/downloads, accountant export and mapped-location workflows.
- Complete scoped account/role testing, remaining education import/correction cases, actual single-ZIP browser export and readable report inspection, weather/configured-provider and notification/search checks.
- Complete app-managed backup/restore and service restart using this full user-created dataset; then rebuild and validate a replacement second-PC package. Physical second PC and phone/tablet remain user-run gates.
## Live environment

Isolated installation: `artifacts/user-acceptance-f53a1c52e55b4b7d9a32d6d52e77e272`. Started from roadmap4, then updated only this installation's UI while fixing reproduced bugs. `artifacts/current-user-acceptance.json` tracks its current port. Original browser origin `http://127.0.0.1:50205` retains a conflicting policy copy created by the defect below; no browser data was discarded and the startup bypass was not used.

## Initial observations (later retests and fixes follow)

| Workflow | User actions and observed result |
| --- | --- |
| Owner | Created `Synthetic User Tester` via first-owner form. Account works. Participant roster incorrectly calls the owner Historical / No farm membership; investigation pending. |
| Timed Calendar event | Created QA veterinary appointment, edited time via native keyboard, confirmed 11:30 on September 15. Browser automation's time-field fill alone did not trigger React state; native keyboard confirmed app accepts time. |
| Event Plan | Created QA harvest gathering with QA prepare harvest table on September 15, monthly template. Calendar showed one event and one preparation task. Completed preparation from Calendar: history names the user and calendar origin. Reused plan for September 16: separate task and event appeared on that date. |
| Growing area | Created QA vegetable bed with measurements deferred. Save succeeds. List describes missing measurements as 0.0 sq ft; should distinguish unknown. |
| Crop plan | Created Lettuce plan, selected exact dates with explicit override: seed September 15, hardening September 16, establishment September 17, harvest September 20. Preview promised 4 Tasks + 4 Calendar items. Calendar contained all 8 entries on the correct days. Completed seed task from Calendar; history preserved actor. |
| Crop guidance gaps | Selecting Lettuce retained Indoor seed start, and guidance claimed vegetative propagation. Timeline emitted Recommended undefined through undefined when no recommendation existed. Investigate/fix. |
| Individual animal | Enabled Cattle and Chickens in Livestock settings; created female QA Daisy. Visible count and animal card updated. |
| Flock intake | Created QA laying flock: 12 chickens, 12 females, synthetic supplier, September 15 acquisition, first care reminder September 16. Count and group card updated. Form requires Source snapshot without visibly marking it required. Calendar follow-up verification pending. |
| Private health | Saved synthetic vaccination for QA Daisy with QA Daisy follow-up September 17. Subsequent reload reproduced policy conflict below. Fresh-client persistence and calendar/privacy verification pending. |

## Reproduced defects and current fixes

1. **Livestock first-use controls stale:** Add routine stayed disabled after first animal despite showing that animal in selector. Housing selector omitted new animals/groups. Fix derives a valid care target on each render, refreshes housing subjects, and subscribes parent counts to livestock changes. Seven focused tests passed before broader testing.
2. **Livestock shared-authority leak:** Health/production methods passed the livestock adapter into shared permission/settings/identity methods. Those methods then treated it as raw browser storage, creating a competing policy and reading stale settings. Reload stopped with a migration collision. Fix unwraps the live domain adapter at shared-authority boundaries, preserves injected test stores, and adds regression tests. Fresh-browser repeat acceptance pending.

## Remaining live workflow matrix

- Tasks: manual dated/undated, assignment, checklist, recurrence, edit/reschedule, completion/correction/reopen, archive/restore, protected deletion, Calendar synchronization.
- Calendar: event edit/date move, archive/restore/duplicate/delete, recurrence, filters, tablet mode, Event Plan lessons/reuse/history isolation.
- Garden: plan edit/recalculate/cancel/dedup; occupancy/moves; specimens; risk observations/mitigation; custom plants, planting sources/results/corrections; area copy/archive/restore/delete.
- Livestock: first-animal live refresh; care create/edit/disable/enable/delete and all output kinds; health entry/follow-up/privacy/withdrawal; breeding dates/incubation/hatch/offspring; group counts/transfer/split/merge/promotion; movement; egg/meat production/corrections; animal profile/history; sales-ad preparation.
- Property: assets, edit/history, maintenance calendar/usage triggers, task completion/history/readings, expenses/receipts/links, archive/dependency protection, mapped locations.
- Inventory: item creation for supported quantity types/units, receive/use/adjust/transfer/reserve/release, balances/history, links and absence of unintended calendar entries.
- Homeschool: enable module, learners/relationships, household profile, resources/reusable plans, school year/term/course, reviewed schedule Tasks/Calendar, reschedule, completion/progress/attendance/evidence, competencies/recommendations/export.
- Setup/support: editable profile/module choices, account/participant membership and scoped roles, search/notifications, local weather entry where supported, document upload/download, backup/restore with this user-created dataset.
- Final: reload/service restart, recheck calendar dates/counts/history, relevant regression/full checks, package and exact coverage report. Do not claim unrun matrix rows passed.

## Additional observations through 11:43 local

- Replacement-flock intake now retains hatch range and first-care input. Created five-bird QA replacement flock with March 1–5 hatch range and September 18 inspection. Calendar inspection opens with the correct due date; new group immediately appears in housing choices. Regression covers saved hatch range and idempotence. Original QA laying flock was created before fix and its omitted reminder is not retroactively claimed repaired.
- Health follow-up persisted across fresh client and reload, contains privacy-safe text, and supports submit → reject (reason retained) → resubmit → approve. History retained two attempts and both decisions.
- Daily care source resynchronization reproduced a next-occurrence date reset. Fix selects the original occurrence deterministically, preserves later occurrence dates, and disables/re-enables future work while retaining completion history. New QA daily feed completed September 15, next September 16 remained correct after returning to Livestock; disable removed future occurrence and re-enable restored it. Original pre-fix QA Daisy water remains evidence of the bad dates.
- Cattle breeding with explicit 280-day duration from December 10, 2025 created September 16 birth-window information and preparation Task.
- QA production flock: ten female chickens with Eggs/Meat/Breeding purposes. Eight eggs saved with seven clean/one dirty and four retained/two sold/two household. Summary showed 8 and 80% laying rate; note correction increased immutable corrections to one without altering counts. Quantity correction is not exposed in this form.
- QA coop created via full asset editor. QA coop sanitation weekly plan generated Task and event September 15. Completed both checklist items through Calendar; completion history stayed September 15 and source plan/next Task advanced to September 22. Source maintenance history appeared.
- Confirmed synthetic expense $24.50, linked QA coop and QA coop sanitation; transaction history, expense count and total correct.
- Inventory created Count, Mass, Volume and Length items plus QA supply shed. 10 kg opening → 10,000 g; use 2 kg → 8,000 g; transfer 3 kg from shed to unassigned preserved total and showed shed 5,000 g. Counted shed 4 kg → total 7,000 g. Use 50 kg rejected and total unchanged. Count purchase 20 → 20 count; production 2,500 ml → 2.5 liters; opening 120 in → 10 ft, waste 1 ft → 9 ft, disposal 2 ft → 7 ft. Transfer-in path submitted, result pending next inspection.

### Additional fixes under validation

- Livestock adapter now propagates installed-authority write errors instead of silently creating browser fallback copies. Regression passed.
- Production form no longer selects an ineligible hidden flock; explains missing Eggs/Meat groups and housing prerequisites, disables invalid save.
- Property summary/expense asset selector subscribes to asset changes so full-editor saves appear without navigating away.
- First-start copy no longer incorrectly calls a fresh workspace recovered.
- Garden guidance now treats indoor seed start as a transplant method, retaining transplant stage and removing false vegetative warning. Missing timeline recommendation has a safe label; missing area measurements display as unrecorded. Timing/recalculation/spacing regression: 26 passed; live retest pending.
- Owner account cache synchronizes a missing owner membership only for the authenticated active owner, preserving any existing membership lifecycle. Focused account/inventory regression: 14 passed; added lifecycle preservation test, full suite running.
- Inventory clears old success/error messages before each save so failed attempts do not retain a misleading prior success.

This remains an IN-PROGRESS report. Unrun workflows above are not passes. Current UI build9 is copied only into the isolated test installation. No release or published candidate has been replaced.

Build9 verification: network boundary passed; 199 frontend test files passed, 3 skipped; 811 tests passed, 3 skipped. All four inventory balances survived a full page reload after production corrections and other shared writes. Transfer-in also preserved the 7,000 g total. No pending-save banner or migration conflict on reload.

## Live observations through 12:06 local

- Owner roster now active/assignable, with a membership-create audit; existing lifecycle preservation covered in regression. Created QA Learner, member relationship and guardian-dependent link to synthetic owner.
- Homeschool profile, learner, notebook resource, school year (September 15–December 18), term, reusable plan, course and two-session unit saved. Acceptance created exactly two Tasks and one begins-event. Calendar: September 15 completed session one and milestone, September 18 rescheduled session two (originally September 16). Re-review created no duplicates. Learner assignment and 20-minute duration correct.
- All seven progress models saved and read back after reload. Attendance, note evidence, 0.25 credit and portfolio saved. Added visible history because prior UI only showed counts. Mapping previously required raw IDs; now selects saved targets by name, and notebook mapping saved. Guidance check-in now selects named course. Profile/task completion and learning progress are separate records; Task completion alone did not automatically add a progress record.
- Reviewed pasted resource corrected title before acceptance. Created one lesson structure item, accepted two text-imported items, saved template and reused plan as distinct copy. Created learner-safe coop activity. Installed/disabled/enabled/removed locally authored empty synthetic metadata pack; no external provider content fetched.
- Export initially delivered only JSON while UI claimed JSON plus Markdown (browser multiple-download behavior). Changed to one ZIP with both files; downloaded ZIP verification pending. Original JSON file inspected and contains all nine education document sections.
- Garden area copy preserved configuration without copying plan/task/occupancy. Corrected fresh indoor seed-start guidance now includes transplant and contains neither false vegetative warning nor undefined dates. Original accepted plan retains its historical recommendation snapshot; its Start seed actual date correctly shows September 15 from Calendar completion.
- Declined a new draft: zero linked Tasks. Edited second area to 12 by 4 feet/full sun: 48.0 sq ft. Saved unclassified leaf observation. Created custom plant and ten-plant manual planting, supplier/lot v1, 8/10 germination, 2.5 lb harvest, observed issue. Correction workflow requires explicitly voiding original then adding replacement; after void and 3 lb replacement supplier total is 1.36 kg, germination 80%, one issue. Revised source to v2; v1 evidence remains attributed to v1 while v2 correctly has no results. Added explanatory correction text to avoid accidentally double-counting a replacement. Marked manual planting complete.

Remaining matrix remains active: broad lifecycle, map, documents, UI responsiveness, permissions, weather, final dataset backup and restart checks still need completion. No all-functions pass claimed.

### Calendar manual lifecycle observations before browser block

Moved QA veterinary appointment from September 15 to September 19; retained 11:30 and assigned Synthetic User Tester. Duplicate created separate `(copy)` event. Archive removed it from active view; archived filter showed it after refresh. Restore returned it to active view. Delete opened native confirmation; outcome remains unverified because browser control stalled. No recurrence or tablet acceptance inferred from these actions.

### Supplemental persistence audit

`artifacts/user-qa-persistence13.json`: seven education progress models, one attendance/evidence/credit/portfolio each, three resource structure items, two independent resource plans, one competency mapping and one check-in. Database contains completed maintenance Task/event September 15 and next Task/event September 22; education completed session September 15 and open rescheduled session September 18. ZIP-generation regression opens the produced archive and verifies exactly two files with readable report and original JSON data. Actual browser ZIP download remains pending.


## Resumed user acceptance — September 15 afternoon

- Manual Task: created QA weekly gate inspection, September 15, high priority, 15 minutes, owner assigned, QA coop asset, weekly recurrence, one-day reminder, instructions/safety note and two checklist steps. Calendar placement correct. Completed both steps from Calendar; history records actor and calendar origin. Next occurrence appears September 22. Tablet day view and person filter show exactly the assigned chore.
- Group lifecycle: acquired two birds (total 30), transferred two between flocks, promoted one to QA Ruby, split one and merged three remaining replacement birds. Total stayed 30, with two individuals and 28 group-managed; merged source is zero and disabled. QA Ruby weight 4.5 lb and note saved.
- Meat production: three-bird weight sample 12 lb shows 4.00 lb average; feed use five lb appears in summary. Target processing September 24 saves but creates **no Calendar output**: open scheduling gap. Mortality 100 rejected without negative counts; valid two reduced cohort 15→13, correction to one restored 14 and retains two total production corrections.
- Breeding: poultry parent picker incorrectly offered a cow; fixed picker and domain validation to require matching species/lifecycle. Removed blanket mammal duration default; explicit duration is required. Live retest offers QA Ruby only for poultry and rejects missing duration. Regression rejects mismatched parent without creating records/tasks/events.
- Hatch: August 26 + explicit 21 days ±1 gives September 15–17 window. Created ten-egg batch, candling eight fertile/two removed, lockdown, seven hatched, 70% displayed. Created QA seven chick cohort. Repeating cohort generation is rejected because no hatch remainder remains. Batch UI currently dates stages to today; historical set/stage date entry remains a usability gap.
- Property: QA irrigation pump immediately appeared in total and expense selector. Ten-hour maintenance threshold triggers work at reading ten; completion advances next threshold to twenty with reading/history retained. **Delete unused incorrectly deleted this referenced synthetic asset.** Fixed dependency check to consult maintenance plans/history/readings, tasks, calendar and livestock links, plus shared document check in installed UI. Original deleted asset remains evidence; no hidden restoration or reseeding was performed.
- Protection retest: created QA protected pump and September 18 maintenance. Delete unused now returns protected and retains asset. Retirement retains identity/history and disables work; restore returns September 18 Task to Calendar. Linked maintenance count now derives actual plans (latest display retest pending).
- Location/movement: created logical QA poultry yard without real coordinates, saved alias/description; moved production flock there with QA coop asset. Named location/housing and immutable Unassigned→QA poultry yard history displayed. Aerial map remains untested because no address/provider configured.
- Export: user confirms only the original 16:58 JSON exists. Build17 adds a visible Download Homeschool ZIP link after preparation, retaining one archive with JSON/report. Actual ZIP download/readback remains unverified. Browser security policy blocks chrome://downloads; no workaround attempted.
- Build17 passed; focused asset/breeding tests 96 passed. Full frontend suite: **818 passed, 3 skipped**; network boundary passed; Rust formatting passed (Rust code unchanged since 66 passing workspace tests). No all-functions pass or replacement package readiness is claimed.

- App-managed full encrypted backup completed and verified at 100%; restore validation with an incorrect passphrase failed as expected. Correct passphrase produced a temporary-workspace preview of 135 records, zero attachments, schema 6 to 6, no ambiguous conflicts. Restore **was not applied**: current synthetic account password is unavailable after browser-session resets. Account administration and a new backup under a known test account are the next steps. The temporary backup passphrase also did not survive the later browser reset; this encrypted archive is test evidence, not a deliverable recovery copy.
- Browser interaction stalled again around discarding restore preview/navigating to Users & access. No JavaScript dialog was reported. Owner asked to check for a native Save As/download prompt; cause remains unconfirmed. Do not count these pending actions as passes.
- A consistent local SQLite checkpoint of the current synthetic test installation is retained at `artifacts/user-acceptance-checkpoint-build17.db`, integrity ok. It is independent of the app-managed encrypted-backup test and is not a substitute for UI restore acceptance.


### Owner-approved synthetic account repair

The owner explicitly approved resetting only `user_tester` after the temporary password was lost and no recovery key existed. A fresh SQLite rollback snapshot was verified before the repair. The transaction retained the account/participant ID and all 135 canonical data records byte-for-byte, replaced the password verifier, revoked two old sessions and recorded a security event. The first transaction rolled back on audit-outcome validation; the corrected transaction committed successfully. SQLite integrity passed. Normal browser sign-in succeeded afterward. This administrative test-environment repair is **not** evidence that the product can recover an owner without an enrolled key or another owner.

A recovery key was then enrolled through the application UI. Synthetic credentials and the key are saved in the ignored local `artifacts/private-user-acceptance-login.json`, restricted to this Windows user and SYSTEM, without printing credentials in logs. The user can open that local file to access the test installation. No production account or farm records were used.


### Full restore drill after account repair

Created a new verified encrypted backup under the repaired account (archive c6beaff6). Its passphrase is retained with the private synthetic login file. Created QA restore rollback marker through Tasks after the backup: active count 15. UI restore preview showed 135 records and zero attachments. Applied full replacement through the UI with password confirmation and automatic safety backup. Sessions were revoked; normal sign-in with the repaired credential succeeded; active count returned to 14. Weekly gate inspection and protected-pump tasks remain visible. Recovery report says complete, 135 records, zero attachments, zero kept conflicts. The safety backup is retained under restore-b5c52100. Browser controls timed out during rollback; rollback is **unverified**, not passed. Full restore revoked the enrolled recovery key as designed; the obsolete key was removed from the private access file. Password access remains available. A fresh key should be enrolled after completing the restore/rollback drill.


### Browser resumed: rollback and restricted-account checks

- Completed the pending rollback through the UI using the saved synthetic credentials. Recovery report now shows **rolled-back / rollback**, 137 records, zero attachments. Signed in again and reloaded: active Tasks returned from 14 to 15, including **QA restore rollback marker**. Weekly gate inspection and coop sanitation remain September 22, protected-pump inspection September 18, and the second learning session September 18.
- Enrolled a fresh owner recovery key after rollback, saved it in the existing private local access file, verified its Windows ACL remains restricted to the user and SYSTEM, and dismissed the key in the UI. Attachment-bearing restore remains untested in this live pass.
- Created synthetic `qa_limited_learner` (child; Tasks and Calendar participation only), added active member status and owner guardian relationship. This test account uses the same private synthetic password as the owner fixture; no production credentials are involved.
- Reproduced restricted sign-in attempting shared identity/policy writes and blocking its own account page. Fixed restricted account cache writes, kept service-issued permission migration transient for restricted installed sessions, exposed My account in the header, and limited setup tabs to self-service for restricted accounts. Live retest: child sees only its own account, Sign out, Tasks/Calendar; no management controls or paused-save banner. Returned to owner successfully.
- **Release blocker: restricted-account cold startup/reload fails** because DataPlatformRuntime initializes every data owner while the API correctly denies ungranted owners. Do not bypass authorization or silently use the preceding owner's cached data. Startup loading and account-switch cache isolation need a coherent scoped-read design and privacy tests before this passes. Current UI task visibility after a same-tab account switch is not proof of fresh-client authorization correctness.
- Added and live-tested **Sign out and use another account** on Startup paused. It successfully returns to sign-in and allows the owner to recover normal access with 15 Tasks. This is an escape from the failure, not a fix for restricted startup.
- Build19 passed. Account/navigation/policy regressions: 17 passed. Full frontend suite after those fixes: 821 passed, 3 skipped (200 files passed, 3 skipped); network boundary passed. Subsequent StartupRecovery tests: 2 passed. Rust code unchanged from 66 passing workspace tests. No replacement package or full user-acceptance sign-off.


### Scheduling follow-up and pending browser prerequisites

- Fixed inactive care eligibility: merged and closed livestock groups now disable future generated work. The live merged replacement flock no longer appears on September 18. Active Tasks changed from 15 to 14 because that obsolete task was archived, not deleted.
- Added one informational Calendar processing target per cohort, using the existing source synchronization contract. New targets and corrections reuse the same event identity. Added processing-date validation and a date correction field. Opening Livestock reconciles existing saved production records. Live Calendar now shows **Target processing: QA production flock** on September 24 while recurring gate inspection and sanitation remain September 22.
- Build20 passed and 20 focused livestock tests passed. Full frontend validation is in `artifacts/user-qa-full20.log`; final result is recorded below when available.
- Homeschool export presents its ZIP download link, but the browser download event timed out. Actual archive download/readback remains unverified.
- Selected the synthetic protected pump and attempted a plain-text original upload through the documented file chooser. Chrome rejected setFiles with Not allowed. The browser documentation requires enabling Allow access to file URLs for the ChatGPT Chrome Extension. No attachment was confirmed uploaded; attachment-bearing live restore remains pending.
- Automatic approval review rejected the proposed restricted-account bootstrap implementation and required explicit approval of its security-sensitive data scope. No source changes from that rejected action were applied. Approval request: retain existing server authorization, load only permitted module records, return a read-only self-identity/membership and navigation view, and clear the preceding account view on switches. Other scheduling work continued independently.

Build20 final validation: full frontend suite **825 passed, 3 skipped** (200 files passed, 3 skipped), network boundary passed, production build passed, and git diff check passed. Rust code is unchanged in this checkpoint.

### Approved scoped startup and account isolation

The owner explicitly approved the scoped startup fix after automatic review required a decision. The API context response now reports owner access derived from existing authorization and supplies restricted accounts with read-only projections of their own identity/membership and navigation settings. Raw record and write authorization remain unchanged. Restricted startup does not migrate browser snapshots or hydrate denied modules. Projection writes and denied document reads are rejected before optimistic mutation or queuing.

Account changes immediately unmount the old view and reload the JavaScript context; signed-out installed sessions render only sign-in/recovery. Sign-out flushes pending writes before revoking the session and retains the session if saving fails. Imported domain context IDs are preserved within the independently authorized storage partition.

Live build22/23 checks passed: restricted cold sign-in and refresh; own-account view with no administration controls; owner-to-learner and learner-to-owner switches; signed-out view without prior navigation or Tasks; 14 active Tasks preserved. Calendar initially crashed while reading an ungranted Garden document. Calendar now skips ungranted module details; final live retest rendered the week and opened the September 19 11:30 QA veterinary event. Other participant names remain unavailable in the self-only projection. This resolves the earlier restricted-startup blocker; it does not constitute a complete restricted-operation or module acceptance pass.

Validation: production build23 passed; frontend 829 passed, 3 skipped; Rust workspace 68 passed; cargo fmt check and Clippy with warnings denied passed. Logs: artifacts/user-qa-build23.log, artifacts/user-qa-full23.log, artifacts/user-qa-rust23.log, artifacts/user-qa-clippy23.log. A verified SQLite checkpoint was retained before the scoped-startup change. No replacement installer or device package was published. Attachment upload/export readback, remaining module workflows, and physical-device acceptance remain pending.


### September 16: attachment upload resumed

After the user enabled Chrome extension file access, the synthetic upload reached the service and exposed a real asset-link defect: the UI submitted Property as the record owner, while canonical asset records belong to Accounting. Updated asset attachment listing/upload and protected-delete lookup to use Accounting; existing server authorization is unchanged. Removed the redundant legacy Documents count, which reported zero despite the authoritative shared-document list containing an original.

Live build24: uploaded qa-attachment-restore.txt to QA protected pump; UI reported Original stored with this record and displayed its Download control. Refresh retained the link. Read-only inspection of the synthetic installation verified exactly one active link with Accounting owner, and the stored blob SHA-256 matched the original fixture bytes. Browser Download was clicked but the download event timed out; user confirmation of the save is pending. Do not count downloaded-file readback or attachment-bearing restore as passed.

Validation: focused document/asset suite 7 passed; full frontend 830 passed, 3 skipped (202 files passed, 3 skipped); network boundary and production build passed. After removing the stale count, all 3 AssetWorkspace tests and the production build passed again. Logs: artifacts/user-qa-attachment24.log, artifacts/user-qa-full24.log, artifacts/user-qa-asset24.log, artifacts/user-qa-build24.log. Rust unchanged from the prior 68-test passing checkpoint. No replacement device package or release published.

Download follow-up: the user confirmed saving qa-attachment-restore.txt. Verified the 120-byte file in Downloads against the original synthetic fixture using SHA-256; exact match. Upload, persisted link after refresh, and downloaded-original byte integrity now pass. Attachment-bearing backup/restore remains pending.
