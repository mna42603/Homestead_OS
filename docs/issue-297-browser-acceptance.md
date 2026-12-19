# #297 browser acceptance harness

Run `npm run test:browser` to build production, browser-local demo, and hosted-demo compositions, serve each locally, and execute Chromium browser checks.

The production fixture clears browser storage before every journey and supplies only a synthetic homestead profile. No production service, credential, or user record is used. Browser-local demo exercises its own disclosure/reset lifecycle. Hosted-demo is intentionally tested as the truthful access-locked composition. Application console errors, page errors, unexpected failed HTTP responses, and external-origin requests fail the applicable checks; the only exception is the documented hosted preview access probe.

Current coverage:

- Responsive production shell containment and Back navigation across 320x800, 390x844, 768x1024, 1024x768, 1366x768, 1440x900, and 1920x1080.
- Primary navigation Enter activation, canonical hash, active state, focus, Back, and Forward for Tasks, Calendar, Livestock, Garden, Property, and Weather.
- Overview Task-or-Event chooser, both creation forms without mutation on cancel, and focus return.
- Calendar direct event create/cancel/focus return plus a manager-authorized standalone event save, detail open/close, and item focus restoration at 768x1024.
- Manager-authorized Task lifecycle: current-date direct creation, open/detail dismissal, completion audit detail, and completed-list/reopen control; plus Property Add asset dialog and linked-expense save, Accounts Add account dialog, Livestock species setup followed by individual-animal editor cancellation with trigger-focus restoration; and Property asset-detail to linked Tasks navigation with browser-Back restoration of the selected asset. These use a deterministic mocked local data-service context, identity, and owner account; no real local service or data is used.
- Mobile Search match/no-match, destination activation, Escape dismissal, and query preservation behind What’s New; plus Notifications open/dismissal and overdue-work action, read state, and route-panel closure; responsive Setup keyboard navigation; onboarding minimum-profile save/reload; and final-content clearance above the fixed mobile navigation.
- Garden Settings deep-link/tab keyboard/history behavior plus growing-area dialog, field-help Escape dismissal, cancel, and focus return at 390x844.
- What’s New replay, missing-anchor fallback, completion persistence, reload, focus return, and keyboard operation under reduced-motion preference.
- Browser-local demo disclosure acknowledgement, destructive-reset confirmation gating/cancel, and distinct consent-gated feedback cancellation.
- Production, browser-local demo, and hosted-demo boot/console/network composition checks.

Artifacts are retained on failure under `test-results/` and `playwright-report/`; both are intentionally ignored. Playwright starts preview servers from the freshly built artifacts.

The bounded committed visual set in `browser-tests/critical.spec.ts-snapshots/` supplements interaction assertions with: phone shell, phone Create chooser, phone What’s New card, tablet Garden Settings, desktop onboarding form, and phone Livestock setup-incomplete state. It is produced and compared by the `retains the bounded #297 visual acceptance set` production browser test.

Final recorded environment and gates (2026-08-04): Node `v24.13.1`; Playwright `1.62.1` Chromium. `npm run test:browser` passed with **28 passed / 50 intentionally project-scoped skips** after rebuilding production, browser-local demo, and hosted-demo. `npm test` passed with **165 files / 519 tests**, including the network-boundary check. `npm run typecheck` and `git diff --check` passed. The Playwright specs are intentionally excluded from Vitest and run only through `npm run test:browser`.

Known bounded limitations:

- The authority-aware fixture is deliberately scoped to manager-only browser journeys and mocks only documented local endpoints; it does not attempt real persistence or data-mutation coverage.
- Chromium DevTools emulates 125% and 150% device-pixel-ratio metrics plus 200% page scale. The suite also exercises the effective 195px CSS viewport produced by 200% scale: it verifies no horizontal overflow and activates the Overview Create action with a real pointer. Native Windows display settings remain outside this headless runner, so platform-level visual review is retained for final UAT.
