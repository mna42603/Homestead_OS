# Issue 325 visual UAT ledger

Accepted ref: `7fd8f2b` plus the visual-UAT evidence commit. Environment: Windows, Node v24.13.1, Playwright 1.62.1 Chromium, 2026-08-04. The ledger combines visual snapshots, computed document-width checks, keyboard/focus journeys, and component/state coverage; no conclusion is based on screenshots alone.

## Primary route visual pack

`browser-tests/critical.spec.ts` records and compares 48 committed full-page screenshots: Overview, Homestead Setup, Tasks, Calendar, Livestock, Garden, Property, and Weather history; each at 390x844, 768x1024, and 1366x768; for both production and browser-local demo. Every capture asserts that the actual document width does not exceed the viewport. Hosted demo has a truthful access-locked composition check rather than an equivalent editable application view.

## Route, state, and control result

| Area | Result | Evidence |
| --- | --- | --- |
| Shell, Overview, Search, notifications, feedback, What’s New | Pass | primary route pack; browser focus, Escape, search/no-result, notification, chooser, walkthrough, reduced-motion paths |
| Setup and module Settings | Pass | direct hashes, tabs/keyboard/history, onboarding save/reload, production/demo pack |
| Tasks and Calendar | Pass | direct/quick creation, lifecycle, filters, empty/filtered recovery, focus restoration, responsive pack |
| Garden and Livestock | Pass | readiness/setup, editor cancellation, keyboard tabs, responsive pack |
| Property, assets, expenses, documents | Pass | add asset, expense links, linked-task Back restoration, recovery inventory |
| Weather, map, providers, updates | Pass with truthful unavailable/offline boundaries | weather unavailable/empty/stale state coverage; update-center encoding repair; demo disclosure gates |
| Backup/restore, accounts, membership | Pass | state inventory, account setup/cancel and offline/retry semantics, focused component coverage |
| Demo and hosted-demo | Pass | demo disclosure/reset/feedback cancellation; all demo primary-route captures; hosted composition boot/console/network check |

## Defects found and fixed

- Duplicate creation controls in Tasks, Calendar, Garden, and Assets made empty-state actions compete with page-header primary actions. Fixed in `ad1e774`; every screen now has one clear creation action and still explains the state.
- Update Center displayed encoding-corrupted separators/dashes. Fixed in `7fd8f2b`.
- Decorative transformed elements can extend outside their own client box without increasing `documentElement.scrollWidth`; the visual UAT uses the actual document-overflow measurement, not that false-positive geometry heuristic.

## Validation

- `npm test`: network boundary passed; 166 files / 522 tests passed.
- `npm run typecheck`: passed.
- `npm run test:browser`: production, browser-local demo, and hosted-demo builds; 33 browser tests passed / 57 intentional project-scoped skips.
- #325 visual pack generation: production and demo 48 snapshots passed; hosted-demo intentionally skipped by this editable-route pack and covered by its composition test.
- The primary full-page visual pack permits at most 100 differing pixels. This is a bounded cross-run Chromium anti-aliasing allowance: an unchanged demo Weather capture varied by at most 78 pixels (0.01% of the image), while intentional Settings layout changes were recorded as new snapshots.
- `git diff --check`: passed.

## Known environment limitation

The interactive local browser bridge timed out while opening a local tab in this session. No manual-browser result is claimed. The reproducible Playwright production/demo visual pack, screenshot artifacts, DOM document-width checks, console/error audits, and full browser journeys are the recorded acceptance evidence.