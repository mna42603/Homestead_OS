# #297 browser acceptance harness

Run `npm.cmd run test:browser` to build the production composition, serve it locally, and execute the Chromium browser checks.

The suite uses a synthetic browser-local homestead fixture and clears browser storage before each journey. It never connects to production services, credentials, or user data. Console errors and uncaught page errors fail a journey.

Current matrix coverage:

- Overview and Tasks at 320×800, 390×844, 768×1024, 1024×768, 1366×768, 1440×900, and 1920×1080.
- Overview Task-or-Event chooser at 390×844 with Escape and focus-return assertions.
- What’s New replay at production preview with Back, Next, Escape, and focus-return assertions.

Artifacts are retained on failure under `test-results/` and `playwright-report/`; both are intentionally ignored. The production preview server is started by Playwright after a fresh build. Demo and hosted-demo projects, zoom/scaling coverage, and the remaining module journeys are being added in subsequent #297 commits.