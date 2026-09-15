# Live user-workflow acceptance — in progress

The previous roadmap handoff did not prove every function or every calendar side effect. This follow-up uses the Browser skill to operate the real installed service with synthetic records through visible UI controls. It does not seed domain records through fixtures or bypass the forms. Physical devices remain a separate gate.

## Live environment

Isolated installation: `artifacts/user-acceptance-f53a1c52e55b4b7d9a32d6d52e77e272`. Started from roadmap4, then updated only this installation's UI while fixing reproduced bugs. `artifacts/current-user-acceptance.json` tracks its current port. Original browser origin `http://127.0.0.1:50205` retains a conflicting policy copy created by the defect below; no browser data was discarded and the startup bypass was not used.

## Completed observations so far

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
