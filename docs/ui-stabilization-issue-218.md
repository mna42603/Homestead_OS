# UI stabilization acceptance matrix - issue #218

Status: **accepted on the cumulative stabilized branch**

This matrix records reproducible agent-owned evidence from the final #218 audit. It covers direct routes at every required viewport; dynamic degraded, loading, authorization, migration, and historical behavior is covered by the named automated tests.

## Scope and browser evidence

- Branch: `agent/issue-42-livestock-acceptance`
- Browser route matrix: 12 routes at 320x800, 390x844, 768x1024, 1024x768, and 1440x900 (60 checks)
- Automated evidence: Vitest jsdom render, interaction, routing, persistence, authorization, migration, and client tests

## Acceptance matrix

| Area / route | Evidence and result | Disposition |
| --- | --- | --- |
| Onboarding, identity, location, and module selection | Three-step flow, validation, Enter handling, optional location, canonical participant creation, replay/resume, and module availability are covered by `OnboardingPage.test.tsx`, settings workflow tests, and the full suite. | Pass |
| Global shell, Setup, and module Settings | `#garden/settings`, `#livestock/settings`, and `#property/settings` retain the collapsed readiness overview and route correctly. Setup tabs now wrap at the sidebar-constrained tablet width. | Pass |
| Overview, Tasks, Calendar, Garden, Livestock, Property, Backup, Users, and Weather | All 12 direct routes resolved at all five required viewports. No route mismatch, horizontal overflow, or raw JSON parse error was found. | Pass |
| Responsive grid fixes | Weather-history and Livestock stat grids use shrink-safe `minmax(0, 1fr)` columns. Garden climate controls switch before the sidebar makes the page too narrow. | Pass |
| Backup degraded service response | Vite now proxies `/api` to the documented local API. If a response is malformed or HTML, the client reports a clear local-service error rather than exposing a JSON parser exception; regression covered in `backupClient.test.ts`. | Pass |
| Display text | Corrected double-encoded punctuation in active Overview, Garden, and Livestock copy. | Pass |
| Degraded, migration, and historical states | Full-suite tests cover disabled modules, legacy onboarding/Poultry migration, blocked data platform, corrupt storage, authorization, and protected history. | Pass |

## Defects fixed during #218

- Setup navigation clipped the Network tab when the tablet sidebar reduced content width.
- Weather and Livestock stat cards could force horizontal overflow at narrow widths.
- Garden climate and review controls changed layout too late for the sidebar-constrained desktop/tablet view.
- Development `/api/*` requests could receive Vite HTML and surface `Unexpected token '<'` to Backup users.
- Active UI copy contained double-encoded punctuation such as `Here's`.

## Final validation

- `npm.cmd run test` - 81 files passed, 376 tests passed
- `npm.cmd run typecheck` - passed
- `npm.cmd run build` - passed
- `npm.cmd run build:demo` - passed
- `npm.cmd run build:demo:hosted` - passed
- `git diff --check` - passed
- Chrome direct-route matrix - 60 checks passed; no hash mismatch, horizontal overflow, or raw JSON parser alert

## Current cumulative revalidation

- `npm.cmd run test` - 84 files passed, 383 tests passed
- `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run build:demo`, `npm.cmd run build:demo:hosted`, and `git -c safe.directory=C:/Users/mikes/Homestead_OS-issue32 diff --check` - passed
- Chrome direct-route matrix - 13 routes at five required viewports, 65 checks passed; no stale hash, horizontal overflow, or raw API parser alert
- Browser console audit found Vite/React development diagnostics and one Chrome extension connection message. The message text is absent from the application source, so it is not recorded as an application defect.
- The local Rust API now launches through the supported `npm.cmd run api:start` helper and was healthy during this audit.

## Limitations and deferred items

- Production and demo builds retain the pre-existing Vite advisory for a JavaScript chunk above 500 kB after minification. It is non-fatal and deferred as performance follow-up.

## Reviewer walkthrough

1. Start with `#setup/profile` and complete the three onboarding steps, including an optional location skip and one selected module.
2. Open `#garden/settings`, `#livestock/settings`, and `#property/settings`; verify each starts on Readiness overview and opens Configuration only on demand.
3. Visit Overview, Tasks, Calendar, Garden, Livestock, Property, Backup, Users, and Weather; exercise primary, secondary, and destructive controls where present.
4. Repeat at 320x800, 390x844, 768x1024, 1024x768, and wide desktop. Confirm reachable focus, visible labels/errors, and no horizontal clipping.
## Post-#230 acceptance reconciliation

- Revalidated the standardized Garden, Livestock, and Property & Equipment Settings sections introduced by #230: 12 deep-link section routes at five viewports (60 checks) restored the intended selected tab and panel with no body overflow or raw parse-error UI. Arrow-key navigation updated focus, selected tab, and the URL hash.
- The final route sweep exposed Calendar's nested horizontal week-board scroller at non-wide viewports. It was corrected with a seven-column wide layout, two-column tablet layout, and one-column phone layout; the obsolete shared mobile overflow override was removed.
- Current final checks: `npm.cmd run test` (81 files / 376 tests), `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run build:demo`, `npm.cmd run build:demo:hosted`, and `git diff --check` all pass. The Vite >500 kB advisory remains non-fatal.
