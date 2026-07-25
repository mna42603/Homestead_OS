# Issue #217 onboarding acceptance handoff

Status: implementation and automated acceptance complete on the cumulative branch.

## Focused evidence

- `src/OnboardingPage.test.tsx`: 8 tests covering owner-only continuation, field errors and Enter submission, canonical owner replay, optional household/dependent/worker quick-adds, no-location completion, a single Street/City/State/ZIP/acreage form, module catalog rules, module eligibility, and logo removal.
- `src/App.test.ts`: direct normal-route recovery during incomplete onboarding; only setup-safe navigation is present and normal search is withheld.
- `src/SettingsWorkflows.test.tsx`: scoped module Settings opens with a textual readiness overview, keeps configuration collapsed until its row is opened, and persists Not needed / Do later / Restore actions.
- `src/settingsWorkflow.test.ts`: legacy Settings documents migrate losslessly when the readiness field is absent, then persist readiness through the existing Settings authority.

## Readiness model

Scoped Garden, Livestock, and Property Settings now begin with a single Configuration row and capability-oriented status. The row can be completed, deferred, marked not needed, or restored. The state is saved in the existing authoritative Settings document; it does not delete records, block unrelated workflows, or create a second browser-local authority.

## Timing walkthrough data

Start: fresh local context at `#setup/profile` with no profile or onboarding progress.

Data: `Cedar Ridge`, owner `Avery Owner`; optional location left blank; Garden selected.

End: `#overview` after exactly the three onboarding screens.

Automated interaction coverage confirms the three transitions and persistence. Connected-browser responsive timing could not be recorded because the active browser binding exposes no viewport control; this is documented as an evidence limitation rather than a fabricated 390px result. The three-screen path has no module-configuration or review screen and remains sized for the requested short first-run walkthrough.

## Validation

- Focused onboarding/Settings/navigation suite: 25 tests across 5 files — pass.
- Full frontend suite: 79 files / 363 tests — pass.
- `npm run typecheck` — pass.
- `npm run build` — pass.
- `npm run build:demo` — pass.
- `git diff --check` — pass.
- No lint script is configured.

Production and demo builds emit the existing non-fatal Vite advisory for a JavaScript chunk larger than 500 kB after minification.

## Handoff to #220

The next story is #220, UI Control Standardization. Start it from this cumulative branch, inventory the actual shared controls first, and retain the scoped readiness overview as an adoption surface rather than adding a parallel design system.