# Critical workflow simplification review

Owner-requested September 20, ahead of Monday's whole-product demonstration. Related work: UX-01 / #340 and quality issue #59. This review preserves the open performance, recovery, and physical-device gates.

The later implementation and installed evidence are tracked in [the UI roadmap](UI_REFINEMENT_ROADMAP_2026-09-20.md). Its dated status supersedes the initial “next” actions in this audit.

## Review standard

A process should name its outcome, ask only for the information needed now, keep prerequisites and approvals beside the action, preserve entered work after errors, and make the next step obvious. Hide optional complexity only when doing so does not hide a required decision or a save failure. Configuration can autosave; creating a record, granting consent, accepting generated work, or completing work remains explicit.

## Process findings

These are source and existing-browser-evidence findings. The rows are not blanket UAT passes. New browser coverage is listed separately below.

| Process | Critical finding | Change in this round / next action |
| --- | --- | --- |
| Initial profile | Basics are short, but personalization, farming practices, and module preferences still share a long page when expanded. | Retain the optional sections and existing autosave. Next: prioritize the first useful task over completing a profile checklist. |
| Land Map setup | Address and acreage edits sent the user back to Profile; drawing controls appeared before there was an image to draw on. | Address, acreage, save state, approvals, and Load now share the map page. Hide drawing controls until imagery exists. Non-map locations are in an optional disclosure. |
| Growing location | Manual zone selection and lookup approval are together, but location information is distributed through Profile. | Next: let a lookup show and edit its exact input beside the lookup, with no hidden address precedence. Preserve manual-zone operation without service consent. |
| Weather | Location, provider consent, and enablement are now together, but advanced providers and credentials remain choices a beginner must interpret. | Next: show one suitable default path with advanced providers optional, preserving explicit consent and credential submission. Do not silently enable a service. |
| Quick task creation | Assigning a person required saving, finding the Task, and editing it elsewhere. | Optional due date and compact assignee selection now stay in the creation dialog. Name-only creation remains available. Expanded content scrolls inside the viewport. |
| Full Task planning | Instructions, assets, timing, recurrence, verification, and assignment serve different needs. Existing optional groups help, but uncommon choices still require vocabulary. | Next: show a plain-language preview of the resulting job and recurrence. Preserve required readings, checklists, verification, and explicit source overrides. |
| Calendar event / event work | A date on the calendar and work needed for that date are easy to confuse. More planning options already exist. | Keep the simple event path. Next: make adding preparation work an explicit optional continuation with a preview of generated Tasks. |
| Garden area / crop planning | Area, crop guidance, timing, stage selection, capacity, occupancy, and plan acceptance compete for attention. | Next priority: one selected area and crop, proposed dates, then review what will be created. Put diagnostics, advanced spacing, and lifecycle detail behind relevant disclosures. Do not auto-accept provisional dates. |
| Individual animals / groups | Individual creation already separates optional identity/origin/care detail. Group creation has counts, provenance, and identification choices that depend on the workflow. | Next: reveal fields by origin/workflow and show a concise group-count result before saving. Do not drop required source evidence or invent known birth dates. |
| Assets / equipment | Quick creation is shorter than the full asset workspace; similar creation paths offer different levels of detail. | Next: align both around type, name, and optional location, followed by an optional maintenance step. Preserve recorded ownership and cost history. |
| Maintenance planning | Instructions, reminders, calendar output, supplies, checklist, and duration appeared alongside basic timing. | Group reminders/calendar display and work-detail fields into two optional sections. Keep title, interval, next date, and approval requirement visible. Main source retains its newer plan-assignment control; the focused deployment retains its existing domain implementation. |
| Inventory item / starting stock | Creating an item leaves it at zero and requires opening stock entry and finding it again. | Added an explicit Save and add starting stock path. The new item and opening-balance action are selected automatically. Save item alone remains available. Stock is still an explicit ledger entry. |
| Inventory movement / locations | Separate location creation can interrupt entering a movement. | Next: inline creation of a missing location while retaining the movement draft, with one transaction boundary for transfer sides. |
| Expenses / receipts / export | Upload evidence, transaction facts, allocation, confirmation, history, and export coexist in a large workspace. | Next: a short manual-expense path, optional receipt evidence and allocation details, then a clear review. Keep confirmation and original evidence; do not imply automatic OCR or tax decisions. |
| Homeschool year / course / unit | Several creation forms closed even when a domain operation failed. Course/resource/year prerequisites still require planning vocabulary. | Failed forms now retain their entries and show the error; they close only on success. Next: guide missing prerequisites in place before opening an unusable course/unit form. |
| People / access / recovery | Security decisions have consequences that should not be hidden behind autosave. | Keep explicit actions. Next: a simple add-person journey with role meaning before detailed permissions. Real private network setup and device checks remain open. |

## Validation and deployment boundaries

- New tests exercise in-place map autosave without provider calls, preservation of unrelated profile fields, and planning failure followed by successful retry.
- Synthetic browser journeys cover desktop and phone widths: map location edit/reload, quick task assignment and date readback, new Inventory item handoff to starting stock, and balance readback after reload. No external service consent was granted.
- The full frontend suite passed 908 tests with 3 opt-in skips after the first batch. Final compact-assignment/map visibility adjustments require the subsequent build, focused tests, and browser evidence; do not attribute them retroactively to that full run.
- No Rust behavior changed in this round. Existing Rust results remain applicable.
- Main source and the focused local-site candidate remain separate. Never deploy the entire unfinished performance working tree over the user farm.
- This round does not finish every process or any of the twelve performance/QA stories. Garden planning, contextual prerequisites, advanced provider choices, expenses, and physical device work remain tracked above.

## Final evidence

- Full frontend: `artifacts/process-refinement-full-tests.log` (908 passed, 3 skipped).
- Final affected component checks: `artifacts/process-refinement-final-focused.log` (4 passed); earlier setup/planning/Inventory set: 17 passed.
- Final source type-check, source build, and focused candidate build: `artifacts/process-refinement-typecheck.log`, `artifacts/process-refinement-build.log`, `artifacts/process-refinement-candidate-build.log`.
- Final synthetic desktop/phone journeys: `artifacts/process-refinement-review/candidate-result.json`. These include an Inventory reload failure after item creation: no stock form opens against a different item. Map setup retains unrelated profile details. Provider calls were not made.
- Visual review caught and corrected primary modal actions inheriting a white background with white text. The shared primary-action rule now retains a dark background and readable foreground.
- Local-site rollback and apply evidence: `artifacts/process-refinement-applied.json` (1,543 existing UI files verified); installed read-only checks passed at 1280 and 390 px with zero farm writes and no page errors: `artifacts/process-refinement-live-result.json`. Only UI files were deployed. The API binary, database, credentials, and external-service approvals were not replaced.
