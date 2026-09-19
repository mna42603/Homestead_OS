# Farm workflow simplification roadmap

Updated September 18, 2026. Owner-approved implementation scope following local UAT.

## Product outcome

Plan once, assign the work, and record completion once. Homestead OS should maintain related Calendar entries, farm records, supplies, and the next occurrence without duplicate entry. Preserve factual history and require a preview when a change affects committed work.

| Order | Workstream | Done means | Status |
| --- | --- | --- | --- |
| 1 | Assigned work and reliable completion | Server authorizes the signed-in assignee; checklist/time are validated; task and linked schedule commit together; repeat requests do not duplicate history; errors leave no partial completion. | Implemented, including Garden and equipment maintenance; assigned Garden/maintenance browser acceptance passed; physical acceptance pending |
| 2 | Change a farm plan once | Garden previews date changes/cancellation, identifies protected completed/overridden work, updates eligible Tasks/Calendar and occupancy, and retains decision history. | Implemented; local scenario passed |
| 3 | The right next task | Recurring care, maintenance, planting and follow-ups produce one next occurrence; verification and reopen preserve history and prevent duplicate future work. | Implemented for supported task completion; source workflows use atomic owner saves |
| 4 | Supplies alongside work | Show stock history and availability; reserve/release by task; completion consumes confirmed supplies once; cancellation releases unused reservations. | Implemented; reservation/use/release checks passed |
| 5 | Faster daily management | Compact phone navigation, authorized record search and visible reusable event-plan lessons reduce navigation and repeat entry. | Implemented; local phone-width checks passed |

## Desktop/mobile speed and farm scale

Owner-requested priority: support ten years of records, a large market garden and large herds. Review and optimize startup, sign-in, current Tasks/Events/Calendar, search, large histories, browser memory, and backup/restore. Load daily coordination before expenses and plant/animal libraries. Validate realistic 100,000-record and 1-million-record fixtures; the existing 5,000 flat-record test is smoke coverage only.

The initial measured baseline and ordered work are in [performance and scale review](PERFORMANCE_SCALE_REVIEW_2026-09-18.md). First actions: static asset compression/caching, independent module readiness, bounded current-work/history queries, and query-plan-guided indexes. These must preserve authorization, source links and atomic saves. Real second-PC/phone results remain required.

## Acceptance scenarios

1. A restricted family/worker account completes an assigned checklist task from Tasks and Calendar. Another user's task, forged actor, stale version, duplicate retry, and denied source action cannot create partial writes.
2. Move a future crop stage: preview shows old/new dates; apply changes its task and event once. Completed stages retain dates/history. Cancellation distinguishes future work from historical evidence and occupied space.
3. Complete recurring work, retry, verify, reject and reopen. At every stage there is at most one eligible next occurrence and dates follow the existing recurrence authority.
4. Two jobs reserve the same stock. Available quantity cannot go negative. Completion/rollback/retry preserve immutable movements and task linkage.
5. Find a task/animal/asset/plan by name without exposing restricted records. Complete common work at phone width. Save and read an event-plan lesson before reuse.

## Delivery rules

Use the existing authorities and local SQLite transaction/journal boundary. No new cloud providers or autonomous physical actions. Recommendations remain proposals until accepted. Test each implementation with isolated synthetic data, then run current-build UAT; automated checks alone do not close UAT. Real second-PC/phone latency remains a separate physical-device check.

Regression work is tracked under existing quality issue #59 (dependency #58). Baseline evidence and outstanding non-roadmap defects: [QA/UAT ledger](QA_UAT_2026-09-16.md).

## September 17 implementation

- Server-controlled completion accepts work evidence, checks the signed-in assignee, and saves task/schedule/next recurrence/supply use together. It covers manual, livestock/poultry, event, homeschool, Garden stage, and equipment maintenance work. Assigned equipment details use a narrow server view, with current snapshots and required meter readings. Restricted clients cannot submit arbitrary Task, Calendar, or Scheduling patches. Restricted record reads remove private work and manager notes.
- Owner source workflows use a shared atomic transaction wrapper. Reopening a recurring task archives its next schedule too; completing it again restores the same next occurrence instead of leaving an archived successor or creating a duplicate.
- Accepted garden plans expose reschedule and cancellation previews. Owners can explicitly include manually selected future dates. Completed, actual, historical dates remain protected. Eligible Tasks, schedules, events, planned occupancy and decision history save together.
- Inventory shows on-hand, available and reserved stock, recent movements, task reservations, and release controls. The server prevents overreservation, records reserved use on completion, and releases unused stock on task archival/cancellation. Resolved reservations cannot reactivate.
- Phone navigation contains Overview, Tasks, Calendar and More. Search finds authorized records. Event Plan details display reusable lessons immediately after saving.

## Remaining acceptance and next build

1. The restricted completion extension is implemented: asset-linked maintenance, Garden stage actual dates, current asset/location snapshots, required meter readings, and atomic maintenance next work. Assigned Garden/maintenance browser acceptance passed September 18, including restricted completion, verification, reopen and source history; no broader module write permissions were granted. See [source-work validation](SOURCE_WORK_COMPLETION_VALIDATION_2026-09-17.md).
2. Expand current-build UAT across every source workflow and explicit retry/reopen case. The local acceptance scenarios below cover this increment, not the entire application or a release certification.
3. Run the physical second-Windows-PC and phone/tablet package checks with the owner, including remote startup timing and touch behavior. Browser viewport checks do not replace real devices.
4. UAT5 is prepared from clean commit `51dc98f`; 99 package hashes, payload scan, native desktop smoke, installed browser restart/recovery and synthetic volume checks passed. It includes the phone task-dialog fix. Use UAT5 for remaining device checks; certify a release candidate only after acceptance.

Evidence: [September 17 simplification validation](FARM_WORKFLOW_SIMPLIFICATION_VALIDATION_2026-09-17.md).

September 18 evidence and phone-dialog fix: [source-work browser acceptance](SOURCE_WORK_UAT_2026-09-18.md). Full-application and physical-device acceptance remain open.

## Execution stories

The owner approved and published [12 dependency-linked stories](performance-stories/README.md), GitHub #330-#341. PERF-01 (#330) is in implementation; SCALE-01 (#331) provides the realistic multi-year fixture foundation. Existing physical/offline platform gates remain separate.
