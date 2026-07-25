# Issue 230: Module Settings validation

## Delivered behavior

- Garden, Livestock, and Property & Equipment use one readiness header, a clear primary next action, and a compact readiness overview.
- Each module exposes deep-linkable setup sections through the URL hash, such as `#livestock/settings/species` and `#property/settings/receipts`.
- Sections use keyboard-accessible tabs and retain unsaved in-memory configuration while navigating between focused sections.
- Livestock leads with the `Choose species` action. Garden leads with growing-method selection. Property sends asset and receipt work to the established Property workspace rather than adding a second record authority.

## Validation completed

- Focused regressions: `SettingsWorkflows`, `App`, and navigation eligibility: 17 tests passed.
- Full frontend suite: 80 files / 370 tests passed.
- TypeScript build check: passed.
- Production, demo, and hosted-demo builds: passed.
- Live local-app route matrix: 12 Settings section routes across 1440, 1024, 768, 390, and 320 pixel widths (60 checks) passed. Every route restored the selected tab and panel; no horizontal overflow or raw JSON/parse-error UI appeared.
- Live keyboard check at 390 pixels: ArrowRight moved Livestock from `Species & breeds` to `Tracking & groups`, updated the selected tab and focus, and changed the hash to `#livestock/settings/tracking`.
- Live console check: no warnings or errors.

The existing Vite bundle-size warning remains non-blocking and predates this focused settings change.