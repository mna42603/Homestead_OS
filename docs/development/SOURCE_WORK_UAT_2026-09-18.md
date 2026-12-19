# Source-work browser acceptance - September 18, 2026

Quality issue #59. Synthetic data in the isolated loopback QA installation. This records automated browser acceptance through real forms, not a physical-device or full-application UAT sign-off.

## Environment

The user removed the legacy automation-server override and reported successful Chrome extension/native diagnostics. This session still had no Browser tool, and Windows Computer Use returned `spawn EPERM`. The repository-installed Playwright Chromium worked with a separate browser profile. No live Chrome session, external provider, or production farm records were used.

## Results

| Scenario | Result |
| --- | --- |
| Create equipment mapped to an existing QA farm location | PASS: `QA UAT4 meter equipment` persisted with the QA tool-shed location. |
| Create 25-hour plan with Task and informational event | PASS after save/refresh; source links visible in Task details. |
| Restricted assignee operational context | PASS: asset/location/checklist/required hours appear; no acquisition costs or source editor shown. |
| Empty meter submission | PASS: rejected with a required-reading message. |
| Checklist and 25-hour completion | PASS: Task completed, owner history recorded reading 25, next threshold 50. |
| Maintenance reopen | PASS: original Task reopened; next Task/Schedule/event archived. Calendar displayed only the original occurrence and informational event. |
| Maintenance recompletion | PASS: restored one next Task, its schedule, and its event. Read-only SQLite audit found exactly two generations with matching Task/Schedule links, not extra successors. |
| Verification-required maintenance | PASS: worker submitted reading 30; owner history did not advance before approval. |
| Reject, resubmit, approve | PASS: needs-rework and rejection reason persisted; worker resubmitted; approval added history and advanced the 10-hour plan to 40. Refresh retained it. |
| Fresh accepted Garden plan | PASS: four selected stages generated four Tasks and four informational events, with one new primary placement. |
| Restricted Garden completion from Calendar at 390px | PASS: selected seed-start Task completed with `calendar` surface in history. |
| Garden actual-date propagation | PASS: seed-start actual became September 18; the three unfinished actual dates remained unrecorded. |
| Garden reopen/recompletion | PASS: original actual date survived reopen; restricted worker recompleted from Calendar. |
| Task dialog containment | FAIL then FIXED: at 390px, dialog started at x=20 and extended to x=410. Responsive width now uses available container width. Passed at 320, 390, 768 and 1366px. |

## Test-harness corrections and limits

An early probe closed its browser while the app displayed its pending-save warning. That interrupted maintenance creation after the Task had saved but before its schedule link finished. Completion correctly refused the incomplete link. The existing Sync control repaired it. Subsequent runs wait for the saving status to clear and refresh before asserting persistence. The initial missing schedule is not evidence of a fully saved creation failure. Plan creation remains susceptible to interrupted multi-write saves; consider an atomic creation boundary as a follow-up.

The phone layout fix is installed in the QA UI. The prior UAT4 ZIP predates that CSS change. The first-day installed-browser suite now checks the open dialog bounds, and its sign-in helper explicitly returns to My account after the app redirects to Tasks.

Local evidence is under ignored `artifacts/source-work-*.cjs`, `artifacts/uat4-maintenance-record-audit.json`, and `artifacts/uat4-*.png`. The probes are stateful diagnostic scripts, not a fresh-fixture regression suite. Screenshots were inspected. No credentials are included in this document.

## Still required

- Full current-build acceptance across every remaining module/action in the existing QA ledger, including its explicitly open defects.
- Physical second-Windows-PC and phone/tablet tests, real remote startup measurements, and provider-backed cases.
- Longer-term improvements observed: actionable Garden instructions currently repeat internal IDs/advisories; initial verification wording can say `not required` before a required submission; recurring maintenance needs a plan-level assignee editor.

These results close the assigned Garden/maintenance completion walkthroughs; they do not turn pending rows in earlier ledgers into passes.

## Final validation and UAT5 package

- Frontend production build and network-boundary check passed.
- Full frontend suite with two workers: **856 passed, 3 opt-in tests skipped**, 207 passing files. The initial unrestricted run was stopped after producing no results; the two-worker run completed in 190 seconds.
- Livestock care, Event Plan work and Homeschool session work completed through real Task forms. Read-only SQLite inspection confirmed each linked schedule had matching task identity and completed state. The daily livestock routine generated its next dated occurrence.
- Installed first-day/restart browser suite passed both phases: first owner, profile, logo upload/removal, task completion, recovery key/password recovery, fresh browser, and 1366/768/390/320px dialog bounds.
- The first installed run exposed an outdated test assumption: the list completion button opens the work form. The test now clicks **Complete work** and passed on a fresh installation.
- Native desktop smoke passed startup, bundled UI, first-owner page, owned-service shutdown and crash cleanup.
- Synthetic API volume: 5,000 records; write 3,129ms, paginated read 567ms, backup 7,000ms, restore/digest verification 14,057ms. Replay passed, stale write rejected, full restored digest matched, integrity OK. These are local synthetic timings, not remote UI measurements.
- UAT5 ZIP: `artifacts/uat5-windows-candidate/HomesteadOS-0.1.0-acceptance.20260918.uat5-windows-x64.zip`.
- Package application source: clean commit `51dc98fe2c0b6c826dda0bec8afcc074e616b7fb`. A subsequent installed-test correction changes test code only.
- SHA-256: `60ECFB814E58CB47B28DF3E556E8783FFF47D2963919DC0C192865DB64FD836D`.
- Payload scan and all **99** manifest hashes passed. UAT5 supersedes UAT4 for the phone dialog fix. Unpublished; physical-device acceptance remains outstanding.

Rust code was unchanged in this pass; the previous 92-test Rust/Clippy results remain applicable. No new Rust run is claimed.
