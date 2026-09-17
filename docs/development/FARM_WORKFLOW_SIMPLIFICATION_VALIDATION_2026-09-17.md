# Farm workflow simplification validation — September 17, 2026

This is a local implementation increment under quality issue #59. It does not close full-application UAT or authorize release publication.

## Automated verification

- Frontend suite: **853 passed, 3 opt-in integration tests skipped** across 206 passing files. The previous installed acceptance suite remains separate evidence; the skipped tests were not rerun as part of this increment.
- Rust workspace suite: **78 passed**.
- Production frontend build, Rust formatting, Clippy with warnings denied, and the network-boundary check passed.
- Subsequent small Garden/Calendar/mobile changes passed focused checks; the final runtime event-name adjustment was verified with runtime tests.
- New coverage exercises atomic staging rollback, final-state batching, stale garden previews, explicit manual-date changes, recurring reopen/restoration, server checklist and assignment denial, stale versions, replay identity, transactional rollback, monthly anchors, one next occurrence, one stock movement, competing reservations, cancellation release and restricted work visibility.

Logs are local under `artifacts/simplification-*.log`; they are not shipped product assets.

## User-interface acceptance using synthetic data

Used the isolated acceptance service on loopback port 57353, with synthetic owner/learner accounts and QA records. Production farm data was not used. A stopped-service database copy was preserved as `Data/pre-simplification.db` in the isolated acceptance directory before updating its executable/UI.

| Scenario | Observed result |
| --- | --- |
| Reserve stock at an empty location | Clear insufficient-stock error; no reservation saved. |
| Reserve 2 QA egg cartons from QA supply shed | On hand stayed 20; reserved became 2. |
| Search by task name and open the result | Opened QA restore rollback marker directly in its work form. |
| Complete the reserved task | UI showed completed. Read-only SQLite verification found task + schedule + reservation + consumption in the **same operation**. One completion, one fulfilled reservation. |
| Restricted learner submits an incomplete checklist | Server rejected it without completion. |
| Restricted learner checks both steps and submits assigned task | Completion succeeded without Scheduling permission or a generic record patch. |
| Restricted privacy regression | Fixed a preexisting private-task title exposure. After signing in again, the private health task was absent from the list and search returned no match. |
| Preview garden reschedule | Showed two movable future dates; actual seed-start and historical hardening dates were preserved. |
| Apply garden reschedule | Establishment moved Sep 17 → Sep 24; expected harvest Sep 20 → Sep 27. One operation contained garden document, 2 Tasks, 2 schedules and 2 Calendar events. Seed actual remained Sep 15. |
| Preview and confirm garden cancellation | Archived the two eligible future stages together with their schedules/events; plan became cancelled and its unstarted placement became removed. Actual and historical stages remained as previewed. |
| Reusable Event Plan lesson | Existing lesson visible; a new synthetic lesson appeared immediately after saving. |
| Phone-width navigation at 390 × 844 | Overview/Tasks/Calendar/More fit one row with 60px targets; More opened the full menu. No document-width overflow observed. Found and corrected a cramped Garden header. |

## Limits and next acceptance work

- Restricted asset-linked maintenance/Garden completion remains blocked pending dedicated source commands. Owner source completion now uses atomic staged saves, but each complex source still needs current-build end-to-end acceptance.
- Garden cancellation protects historical dates; any overdue unfinished historical stage remains visible for a manager to resolve explicitly.
- Existing invalid/unlinked legacy schedules fail completion with a repair message; the command does not silently invent missing links.
- Device emulation is not physical phone/tablet or second-PC testing. Remote startup measurements and updated package acceptance remain open.
- This increment is installed only in the isolated QA service and retained in the local source branch. The earlier UAT3 archive is not updated by these edits.
