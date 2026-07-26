# Issue #217 onboarding acceptance handoff

Status: acceptance evidence complete on the cumulative branch.

## Focused evidence

- `src/OnboardingPage.test.tsx`: 8 tests for Step 1 field errors and Enter submission, canonical owner replay, household/dependent/worker quick-adds, skipped and complete location paths, a single Street/City/State/ZIP/acreage form, module catalog semantics, module eligibility, and logo placeholder recovery.
- `src/onboardingFlow.test.ts`: 2 tests proving account-free canonical participants, stable owner/membership replay, legacy-owner reuse, and deny-by-default access for quick-added helpers.
- `src/App.test.ts`: 11 tests covering incomplete-onboarding route recovery, setup-safe navigation, module Settings routes/deep links, and disabled/unauthorized Settings explanations with enable-later readiness preservation.
- `src/SettingsWorkflows.test.tsx` and `src/settingsWorkflow.test.ts`: 9 tests covering readiness groups, keyboard/deep-linked tabs, deferred/not-needed restoration, scoped authority persistence, authorization, and legacy Settings migration.
- `src/navigationEligibility.test.ts`: 5 tests covering module enablement, authorization, client navigation parity, canonical deep links, and unavailable modules.

## Timing and browser walkthrough

Start: `#setup/profile`; valid farm and owner; location intentionally skipped; one selected ready module.

End: `#overview` after exactly three screens: Farm/logo/users, Location/acreage, and Module selection. No detailed module configuration or review screen is inserted.

Agent browser evidence: desktop Enter activation advanced Step 1 to Step 2 exactly once; optional Step 2 advanced to Step 3; Finish setup reached `#overview`. At a 390px viewport, both onboarding and scoped Livestock Settings had `scrollWidth === clientWidth` (375px content width), with the Settings deep link preserving its selected `Species & breeds` tab. The browser console contained only Chrome-extension connection noise; no application-originated error was observed.

## Readiness and location acceptance

Garden, Livestock, and Property Settings routes begin with a textual readiness overview rather than a wall of forms or percentage meter. Each section supports Complete, Not needed, Do later, Needs attention, and Restore while persisting through the shared Settings authority. Location remains one optional traditional form; ZIP appears once, ZIP enables regional weather guidance, and complete address plus acreage enables fuller map context without inventing legal boundaries.

## Validation

- Focused acceptance matrix: 36 tests across 6 files — pass.
- Full frontend suite: 81 files / 376 tests — pass.
- `npm.cmd run typecheck` — pass.
- `npm.cmd run build` — pass.
- `git diff --check` — pass.

The production build retains the existing non-fatal Vite advisory for a JavaScript chunk over 500 kB after minification.

## Handoff to #220

The next story is #220, UI Control Standardization. Preserve the shared control roles and the module readiness surfaces; inventory and normalize actual application controls without creating a parallel persistence or design authority.