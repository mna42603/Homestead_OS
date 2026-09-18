# Assigned Garden and equipment work â€” September 17, 2026

Scope: quality issue #59, following the farm workflow simplification roadmap. This is an internal acceptance build; interactive UAT and physical-device acceptance are not complete.

## Changes

- Assigned workers use the typed completion command for Garden and Property maintenance, including tasks linked to equipment. Generic Property/Garden/Calendar write permissions are unchanged.
- A work-context endpoint authorizes the current participant before returning only the linked asset/location snapshots and required meter kind/latest value. It excludes asset costs, serial numbers, unrelated property records, and maintenance history. The form waits for this context, offers retry, and discards responses after switching participants.
- Completion captures current equipment and location from their existing authorities: Accounting owns assets; Property owns locations and maintenance plans. Current and browser-migrated record types are supported. Transaction read guards reject a changed or removed snapshot dependency. Assignment snapshots remain historical.
- Accepted Garden stages record the client's local completion date with Task/Schedule changes in one transaction. The date must be a real date within one day of the server UTC date, allowing current local dates across time zones. Existing actual dates remain unchanged on reopen. Cancelled, missing, disabled, or mismatched stage links reject completion. Mitigation tasks validate their committed source without inventing treatment evidence.
- Maintenance validates the current plan generation and its equipment link. Required hours/mileage/usage readings are nonnegative and cannot decrease without a manager correction. A previously recorded reading for a reopened occurrence cannot silently change.
- Maintenance completion appends history, advances the plan, and creates its next Task/Schedule and optional informational Calendar event atomically. Retry returns the saved result. Reopen restores the same generation's records. Verification submissions save the reading but defer maintenance history and next work until the existing atomic manager approval workflow.
- Reopening maintenance also archives its generated next informational event; manually changed future events require review before reopening. Re-completion restores the same event.
- Preserve imported domain farm identifiers in source history and generated payloads; these identifiers can differ from the server's database farm-context identifier. Database queries still use the authenticated server farm boundary.
- Restricted completion results exclude next work assigned to someone else and all source documents. Manager responses also honor read permissions.

## Automated evidence

- Full frontend regression suite: 853 passed, 3 opt-in suites skipped, before the last focused UI additions.
- Focused field-work, maintenance, and task-readiness suites: 19 passed, including three new scoped-context UI tests and the maintenance event reopen assertion.
- Final full Rust workspace: 92 passed, including 23 completion/source-work tests.
- Frontend production build, Rust service build, formatting, network-boundary check, and Clippy with warnings denied passed during implementation.
- Tests cover checklist/stale-version/assignment denial; transactional rollback; replay; stock consumption; current narrow snapshots and changed dependency rejection; Garden actual preservation/cancellation/mitigation; required/decreasing/wrong-kind readings; maintenance generation, event linkage, verification deferral, seasonal leap dates, reopen reuse, imported domain identity, and changed future assignee privacy.

## Running QA installation

The isolated acceptance service remains at `http://127.0.0.1:57353/`. A stopped-service database copy named `pre-source-work-*.db` was saved before updating its executable and UI. The primary API installation was not replaced. Health reports `status: ok` and `database: connected`.

Read-only HTTP contract checks against three existing synthetic maintenance tasks: two active-equipment work contexts returned exactly the four projected fields; one task referencing an already-deleted equipment record returned 409. SQLite inspection confirmed that reference was deleted. It was not silently reassigned or repaired. These checks are not interactive UAT. Local evidence: `artifacts/source-work-context-smoke-results.json`.

## Acceptance still required at this checkpoint

Update: assigned Garden/maintenance browser acceptance was completed September 18; see [current evidence](SOURCE_WORK_UAT_2026-09-18.md). The historical connection failure below is superseded by the isolated Playwright path. Physical-device and full-application acceptance remain open.

The browser connection was lost and discovery returned no available browser. After the user reopened Chrome, retry revealed that the persistent runtime still referenced removed plugin version `26.721.41059`; installed version is `26.911.61220`. Selection failed on the removed documentation path and the previous browser binding remained unavailable. The user was asked to reload Codex and resume this conversation. No interactive acceptance pass is claimed for this increment.

After reconnection, enter fresh synthetic records through the application:

1. Create an asset, location, and hours-based maintenance plan with Task and informational Calendar output. Assign a restricted worker; confirm the worker can see only current operational details, enter the required reading, and complete from Tasks and Calendar.
2. Check owner-visible meter history, maintenance history, next threshold/date, and exactly one next Task/Schedule/event. Refresh; verify persistence. Repeat with verification approval, rejection, and reopen.
3. Accept a fresh Garden plan, assign its stage, complete as the worker, and confirm the actual date and Calendar task status. Retry and reopen without changing the historical actual.
4. Repeat broader source-workflow UAT against this build, including manual, animal care, events, homeschool, supplies, reschedule/cancel, and restricted search.
5. Run the unpublished package on the owner's second Windows PC. Run phone/tablet checks through the supported private connection. Neither automated tests nor desktop viewport checks replace these physical-device results.

## Prepared acceptance package

- Version: `0.1.0-acceptance.20260917.uat4`, built from clean source commit `1097c93ed45c7198cf11cd6cda44225a0a57c425`.
- ZIP: `artifacts/uat4-windows-candidate/HomesteadOS-0.1.0-acceptance.20260917.uat4-windows-x64.zip`.
- SHA-256: `7303A0A44CE8309C13BD858489CE877178394B4931D74921665C615067E47B06`.
- Release payload scan passed; all 99 manifest file hashes verified.
- `test-windows-desktop.ps1`: desktop startup, bundled UI, first-owner page, owned service shutdown, and crash cleanup passed in a separate synthetic installation.
- The running QA installation was updated to this optimized executable and bundled UI, then its health was checked again.
- Resume pointer: `artifacts/current-source-work-acceptance.json`.

This is an unpublished acceptance package. Native smoke tests do not close interactive UAT or second-PC/phone acceptance. Publishing or certifying a release remains outside this result.
