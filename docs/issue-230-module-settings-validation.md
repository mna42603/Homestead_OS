# Issue #230 module Settings validation

Status: implemented and validated on the cumulative branch.

## Shared structure

Garden, Livestock, and Property & Equipment use module-scoped hash routes with a shared readiness header, grouped readiness rows, one focused tab panel, and one primary completion action only after a section is opened.

- Deep links include `#garden/settings/areas`, `#livestock/settings/species`, and `#property/settings/receipts`.
- When a section editor is open, the configuration panel and Save settings render above the Readiness overview, and each overview row shows a Configure › action. Deep links and overview-row clicks move focus to the editor heading.
- Livestock starts with `Choose species`; Garden starts with `Choose growing method`; Property starts with `Configure locations`.
- Optional readiness can be marked Not needed or Do later, then restored without deleting settings, records, or history.
- Property Assets and Receipts tabs link to the existing Property authority; no duplicate record store or form is created.

## Validation

- `src/SettingsWorkflows.test.tsx`: 5 focused readiness, action, persistence, tab, and deep-link tests — pass.
- `src/App.test.ts`: 11 route and module Settings guard tests — pass.
- Browser: desktop Livestock Settings rendered the Not started readiness panel and routed `Choose species` to `#livestock/settings/species`; at 390px the selected tab remained visible and `scrollWidth === clientWidth` (375px).
- Full frontend suite: 81 files / 376 tests — pass.
- `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run build:demo`, `npm.cmd run build:demo:hosted`, and `git diff --check` — pass.

## Handoff to #218

The final audit must retain the shared readiness overview, deep-linkable tab behavior, safe disabled/unauthorized route state, and Property links to the authoritative asset and receipt workflows.