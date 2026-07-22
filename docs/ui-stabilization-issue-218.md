# UI stabilization acceptance matrix — issue #218

Status: **in progress — not accepted**

This matrix records only reproducible evidence collected on 2026-07-22. It deliberately does not mark onboarding or UI stabilization complete while required responsive viewport evidence is unavailable from the active browser surface.

## Scope and environment

- Branch: `agent/issue-42-livestock-acceptance`
- App: local Vite server at `http://127.0.0.1:5173`
- Browser evidence: connected browser, desktop viewport `1920 × 911`
- Automated UI evidence: Vitest jsdom render and interaction tests
- Required mobile viewport set: `320 × 800`, `390 × 844`, `768 × 1024`, `1024 × 768`, and a wide desktop view

## Acceptance matrix

| Area / route | State and reproduction | Expected result | Evidence | Disposition |
| --- | --- | --- | --- | --- |
| Onboarding — step 1 | Submit empty farm/owner fields; use Enter once valid | Field-level errors identify the field; Enter advances exactly once | `src/OnboardingPage.test.tsx` | Pass — automated |
| Onboarding — identity | Submit owner plus optional household quick-adds, then replay | One canonical owner participant/membership; optional canonical participants; no duplicates | `src/OnboardingPage.test.tsx` | Pass — automated |
| Onboarding — location | Supply one ZIP; supply full street/city/state/ZIP and acreage | ZIP appears once; partial location stays incomplete; full location is saved; acreage persists | `src/OnboardingPage.test.tsx` | Pass — automated |
| Onboarding — module catalog | Select ready module and inspect Coming Soon cards | Garden/Livestock/Property/Weather selectable; Farm business/Homeschool visible but non-selectable; no Poultry top-level | `src/OnboardingPage.test.tsx` | Pass — automated |
| Setup shell / `#garden` | Start with incomplete progress and navigate directly to `#garden` | Route returns to `#setup/profile`; only setup navigation shown; normal search withheld | `src/App.test.ts` | Pass — automated |
| Setup shell / `#setup/profile` | Load incomplete profile in connected browser | Setup-safe sidebar and completion status render; no normal module links or horizontal overflow | Connected browser DOM inspection at `1920 × 911` | Pass — desktop |
| Scoped settings | Visit `#garden/settings`, `#livestock/settings`, `#property/settings` | Canonical route/access behavior retains module scope; shared authority is used | `src/navigationEligibility.test.ts`, `src/SettingsWorkflows.tsx` acceptance coverage | Pass — automated |
| Responsive setup and catalog | Repeat setup steps and catalog controls at 320, 390, 768, 1024, and wide viewports | No clipping/overflow; controls usable by keyboard/touch; state picker usable; Coming Soon remains non-selectable | Active browser has no viewport-emulation capability; in-app browser surface unavailable | Blocked — evidence not collected |
| Cross-route UI sweep | Validate enabled/disabled/deep-link routes, empty/loading/error/retry states at required viewports | No broken controls, dead ends, misleading state, or hidden essential actions | Depends on responsive viewport sweep | Blocked — evidence not collected |

## Verification commands

- `npm test -- src/App.test.ts` — pass (5 tests)
- `npm run typecheck` — pass
- `npm run build:demo` — pass
- `npm run build` — pass

The demo and production builds emit the existing Vite advisory for a JavaScript chunk over 500 kB after minification. It is non-fatal and is not treated as acceptance evidence for responsive UI behavior.

## Completion gate

Issue #218 must remain open until the five required viewport runs are performed and the blocked matrix rows are converted to concrete pass/fail evidence. Any discovered severity-1 or severity-2 issue requires a fix and repeat verification before stabilization can be accepted.