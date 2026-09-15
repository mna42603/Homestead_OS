# Task workflow readiness: first implementation slice

Issue lineage: regressions and acceptance follow-up for #317 (Overview quick creation) and #326 (fast routine workflows), within the existing #312 product principles. This work does not reopen or claim completion of the entire historical queue.

Starting branch: `codex/reconcile-2026-09-07`, HEAD `ecc8360`. Review branch: `codex/task-workflow-readiness`. The starting checkout contained substantial uncommitted application, backend, catalog, and browser-evidence work. Those changes are preserved; this document describes only this slice. Existing open PRs #327, #291, #261 and #232 were inspected before implementation. Nothing was published or released.

## Problem and resulting behavior

The reviewed local compatibility session accepted an Overview task without a participant, but completion required a participant. Direct Tasks and field-work details also disagreed with the existing operation's permission rule for unassigned household work. Simple completion already had an authoritative history and schedule integration; the UI was not consistently using or explaining it.

- Overview and Tasks manual creation now use `createManualTask` in the existing task-operations module. It checks the active owner/adult creator, stores the canonical participant ID, defaults an omitted date to the local date and creates the linked schedule through existing services. It does not infer assignment from the creator.
- Signed-out creation is blocked with a sign-in route. Validation failures retain the Overview draft and display the error inside the form. The direct Tasks form re-reads current participant context when saving rather than relying on its earlier rendered account.
- Each task form retains an operation's record ID on retry and guards repeat submission after success. Existing repository ID and occurrence deduplication remains the authority.
- The task list and field panel query the same permission function used by task operations. Eligible unassigned household work is no longer incorrectly disabled in the detail panel. Missing identity has a visible explanation and sign-in action.
- Simple chores continue to complete through the existing operation, recording actor/history and updating the schedule without another logging form. Overview and Tasks route work with configured steps, verification or maintenance readings to its existing detail workflow. This is not a new checklist-evidence persistence system.
- Field completion notes and actual duration remain available in a closed optional disclosure. Required current meter readings remain outside that disclosure; prior readings are displayed as context, not assumed to be current readings.
- Quick-create offers an optional date override and names the known creator. It no longer stores the word `Today` as a clock time.
- Tasks, Calendar date conversion, and Overview upcoming-event filtering use the existing local-date helper. The Calendar interaction test now fixes the clock to a late Sunday evening and verifies the local date, preventing its previous UTC-Monday fixture from disappearing from the current week.

Server authorization, runtime storage selection, migration rules, domain history ownership, and the demo's isolated data model remain governed by their existing services. These frontend changes do not certify those production boundaries.

## User effort evidence

| Workflow | Before | After |
|---|---|---|
| Signed-out quick task | Enter title, save an unattributed task, attempt completion, encounter sign-in failure | Sign-in requirement is visible before save; no new task is accepted without its creator |
| Ordinary quick task | One required title; default date stated but no date override; creator omitted | One required title; creator reused; local Today default; optional date override |
| Eligible household work in details | Completion could be disabled despite operation permission | Permission matches the operation; one completion action for uncomplicated work |
| Completion logging | Notes and time fields always exposed | Zero required logging inputs for uncomplicated work; notes/time remain optional; history and schedule update through completion |
| Maintenance with a required reading | Overview attempted direct completion and could produce a validation error | Opens existing work context and reading entry before submission |

These are code and interaction-test observations, not timed usability-study results. Optional fields have not been deleted, estimated durations are not treated as actual durations, and prior readings are not fabricated as completed work.

## Validation

- Full frontend suite after the Calendar fix: 188 files / 610 tests passed, including the network-boundary check.
- New workflow regression file: 7 tests covering creator denial/attribution, local date, retry deduplication, retained instructions, completion history/schedule, shared household permission and sign-in recovery.
- Focused Calendar/date/workflow run: 3 files / 13 tests passed.
- Production, browser-local demo and hosted-demo compilation passed during this slice. These targets use the same task components; no demo-specific bypass was introduced.
- `cargo fmt --check` passed; `cargo test --workspace` passed: 55 tests.
- `git diff --check` passed after correcting mixed source line endings.
- Existing React test `act` warnings and Vite bundle-size/configuration warnings remain; successful compilation is not a performance acceptance claim.
- Final task-form retry-guard validation: 7 focused files / 37 tests passed; final production and hosted-demo builds passed, including TypeScript compilation. The local-demo build passed before the final retry-guard addition; its shared code is covered by the final builds and focused tests.

Live visual verification was attempted but the application browser tab could not be inspected reliably after the prior blocked reload. No updated screenshot, real-device, authenticated-host, installer or clean-machine acceptance is claimed. Full production persistence/restore evidence still needs the installed runtime test journey; passing Rust unit tests alone does not close that gate.

## Next dependency-ordered work

Follow-up: [installed owner acceptance](INSTALLED_OWNER_READINESS_2026-09-13.md) now covers the packaged service with synthetic owner/task data through repair, restart and reinstall. It also records the fixed fresh-session context defect. Native UI and clean-machine acceptance remain open.

1. Verify this slice in an authenticated local-host installation and through the actual installer/first-owner path. Repeat create → complete → restart → retrieve history, including expired-session and unavailable-service cases.
2. Resolve the remaining Calendar/other-module creation-state inconsistencies and make account/migration state actionable across the shell.
3. Apply the same known-context and complete-once standard to the highest-frequency livestock care, garden work and property maintenance journeys, with measured inputs and linked-record evidence.

The production/public-testing readiness assessment remains open. This slice is an implementation step, not a launch approval.
