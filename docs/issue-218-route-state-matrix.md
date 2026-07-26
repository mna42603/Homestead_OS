# Issue #218 V1 route and state matrix

Status: validated on the cumulative stabilized branch. The matrix records executable and browser route evidence, with dynamic state coverage supplied by the named automated tests.

## Severity policy

- Blocker: data loss, unsafe access, or a route that prevents core V1 use.
- High: a dead route/action, inaccessible required action, misleading readiness, or unusable mobile control.
- Medium: a contained consistency or usability defect that can be corrected safely in this story.
- Low: cosmetic or non-blocking follow-up.

## Route and state matrix

| Route family | State / reproduction | Required result | Viewport evidence | Severity | Disposition / executable evidence |
| --- | --- | --- | --- | --- | --- |
| Global shell and Overview | Fresh profile, completed onboarding, navigation, search, add-task composer, disabled and unauthorized capability | Hashes resolve, navigation follows eligibility, controls keep shared focus/disabled treatment | Chrome route checks at all required viewports plus DOM tests | Blocker/High | No blocker found. `App.test.ts`, `navigationEligibility.test.ts`, `controlSystem.test.ts`. |
| Onboarding | Empty, validation error, Enter submit, optional location skip, quick add, selected/unselected modules, logo removal, completion/reopen | Three steps remain resumable; errors stay on step; canonical people created once; finished user reaches overview | DOM form tests; touch sizing through shared contract and existing CSS | High | No blocker found. `OnboardingPage.test.tsx` covers each listed state. |
| Global Settings | Profile, land, weather, users, backup, network tabs; disabled/unauthorized capabilities | Setup route and tab stay reachable; no stale hash; native fields retain labels/focus/errors | Chrome direct-route matrix at all required viewports; DOM route normalization and CSS audit | High | No blocker found. `navigationEligibility.test.ts`, settings registry tests, and shared-control tests. |
| Module Settings | Garden, Livestock, Property; loaded, configuration closed, deep-linked section, keyboard tabs, not needed, defer, restore, needs attention | Readiness overview opens; one configuration entry starts collapsed; actions persist truthfully and restore | 60 live section-route checks plus DOM readiness tests | High | #230 reconciliation passed: stable tabs, primary readiness actions, shared Property links, and no overflow. |
| Tasks | Empty, filters, modal create/edit/detail, completed/archive, restricted asset/location context | Filters and forms remain reachable; destructive state is explicit; selected asset/location remains authorized | DOM/component and repository tests; 44px filter rule | High | No blocker found. `TaskAssetLocationUI.test.tsx`, `taskAssetLocation.test.ts`, task repository tests. |
| Calendar | Empty and populated weeks, filters, create/edit/detail, archive/restore/delete, task handoff | Event actions work and task route handoff remains valid; event deletion is explicit | DOM/component tests; 44px toolbar/item rule; responsive route sweep | High | Fixed medium nested week-board overflow: responsive 7/2/1-column layout removes non-wide horizontal scrolling. |
| Garden | Empty, create/edit/copy, archived/restore, dependency reassignment, protected permanent deletion | Required area actions remain named/reachable; dependent history cannot be orphaned | DOM tests; modal and control contract CSS | High | No blocker found. `GardenPage.test.tsx`, `growingAreaLifecycle.test.ts`, `GardenLocationPicker.test.ts`. |
| Livestock | Empty catalogs, individual/group creation, count adjustment, migration and unauthorized states | Canonical Livestock route opens; former Poultry hashes canonicalize; form actions remain reachable | Domain/UI tests; shared 44px controls | High | No blocker found. `livestockAcceptance.test.ts`, `livestockGroups.test.ts`, housing/health/breeding/production tests. |
| Property | Empty/populated assets, create/edit, map link, retire/restore, protected deletion, maintenance | Asset and location lifecycle actions use correct roles and history remains protected | DOM/repository tests; shared form/control CSS | High | No blocker found. `AssetWorkspace.test.tsx`, `taskAssetLocation.test.ts`, `landModel.test.ts`. |
| Backup and restore | Unavailable destination, save/test/create, cancellation, preview, retention/repair, restore/rollback | Operations give safe primary/secondary/destructive hierarchy and do not present a silent destructive action | Client tests and focused DOM/type coverage | Blocker/High | No blocker found. `backupClient.test.ts`; production/demo builds pass. |
| Identity and permissions | Bootstrap/login, service unavailable/retry, account create/deactivate, participant/membership states | Account actions have accessible names; deactivation is explicitly destructive; unavailable service does not mutate state | DOM and identity tests | High | No blocker found. `identityAcceptance.test.ts`, `identityManagementModel.test.ts`, `identityModel.test.ts`. |
| Weather and Farm Map | Provider choices, secret reveal, save, missing location/map baseline, map tools | Named secret visibility control, honest missing-location state, no false readiness | Component/client tests and shared form CSS | Medium | No blocker found. `weatherClient.test.ts`, `landMapService.test.ts`, `landModel.test.ts`. |
| Degraded, migration, historical | Corrupt storage, blocked data platform, disabled modules, legacy onboarding/Poultry migrations, archived records | No destructive overwrite; history remains readable; routes communicate unavailable state | Repository/migration tests and shell state logic | Blocker/High | No blocker found. Settings, identity, livestock, land, backup, and onboarding migration tests run in the full suite. |

## Control-system adoption

#220 established `controlClass()` roles and tokenized 44px standard/touch controls. This audit confirms representative adoption in onboarding, Settings, Tasks, Calendar, Garden, Livestock, Property/assets, backup/restore, accounts, remote backup, locations, and Weather Settings. Native text, numeric, date/time, select, and textarea fields share the global border, radius, padding, disabled, invalid, and focus contract.

## Defect dispositions

- High: module Settings routes lacked a real-shell regression even though route normalization existed. Added `src/App.test.ts` coverage for all three module Settings hashes and their collapsed readiness view (`c45b700`).
- Medium: no additional safe in-scope defect was reproduced by the current DOM/repository audit or 60-route live browser matrix.
- Deferred low: the pre-existing production/demo Vite advisory for a JavaScript chunk above 500 kB remains a performance follow-up; it does not affect route correctness.

## Reviewer walkthrough

Desktop and mobile browser walkthrough when an interactive browser is available:

1. Start at `#setup/profile`; complete the three onboarding steps, including an optional location skip, a selected module, and a logo removal.
2. Open `#garden/settings`, `#livestock/settings`, and `#property/settings`; confirm each begins with only the readiness overview, opens Configuration on demand, and supports Not needed, Do later, and Restore.
3. Visit `#tasks`, `#calendar`, `#garden`, `#livestock`, `#property`, `#setup/backup`, `#setup/users`, and `#weather-history`; exercise one primary action, one cancel/secondary action, and one destructive action where present.
4. Repeat at 320x800, 390x844, 768x1024, 1024x768, and wide desktop; check no horizontal/nested overflow, reachable keyboard focus, visible labels/errors, and 44px touch targets for primary actions.

## Current validation

- Focused route/readiness: `npm test -- src/App.test.ts src/SettingsWorkflows.test.tsx src/OnboardingPage.test.tsx src/controlSystem.test.ts`.
- Full frontend suite, TypeScript, production build, demo build, and `git diff --check` are rerun at final acceptance.

## Current cumulative revalidation

- `npm.cmd run test`: 84 files and 383 tests passed.
- `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run build:demo`, `npm.cmd run build:demo:hosted`, and `git -c safe.directory=C:/Users/mikes/Homestead_OS-issue32 diff --check` passed.
- Browser route matrix: 13 direct routes at 320x800, 390x844, 768x1024, 1024x768, and 1440x900 (65 checks). Every requested hash resolved; no body/document horizontal overflow and no raw API parse-error UI was observed.
- Browser console contained only Vite/React development diagnostics plus Chrome's external extension connection message. The connection-message text is absent from the application source and is not an application console error.
- The local Rust API is healthy on `127.0.0.1:4173`; the supported `npm.cmd run api:start -- --Check` launcher recognizes it without requiring a manual Visual Studio developer shell.
