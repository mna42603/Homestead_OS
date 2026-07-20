# Garden #27 hard acceptance handoff

Status: passed on 2026-07-20. This gate covers the integrated result of #22, #23, #118, #24, #25, and #26.

## Acceptance result

- Growing-area create, copy, edit, archive, safe delete, capacity, environment, map placement, current/planned occupancy, and history share stable records.
- Annual crops, cover crops, orchard/berry perennials, propagation methods, individual specimens, placement scopes, coordinates, and catalog spacing flow through the same planner.
- Recommended, selected, predicted, observed, and actual dates remain distinct. Local date-only arithmetic covers spring and fall DST boundaries.
- Accepted plans create linked Task, schedule, and Calendar records through existing authorities. Repeated acceptance and recalculation do not duplicate outputs.
- Succession and cover-crop planning handles early/late predecessors, zero or positive offsets, winter kill, mixture constraints, planting green, delayed establishment, next-crop changes, and leave-open choices.
- Recalculation updates eligible future guidance while preserving completed history, observations, actual dates, explicit overrides, and manual corrections.
- Risk observations distinguish observed evidence, suspected identification, and sourced confirmation. Mitigation remains advisory until explicitly accepted.
- Production, browser-local demo, and hosted demo use the same Garden services and versioned catalogs. The core workflow remains offline-capable.

## Issue and revision boundaries

- #22 foundation: merged in `fa39aea` (PR #163).
- #23 timing calculations: merged in `eece268` (PR #164).
- #118 and #24 through #27 integration: `0f5eb9e99c2df993ed08acc51d9bda7cf98cff1d` on PR #167.
- Current `main` catalog-package additions were merged into PR #167 as `3e99c3f8ea0b8074b3438443cc463bb4c45ca340`; the merge was clean and did not alter Garden runtime files.
- The remaining stories share planner, record, catalog, and CSS authorities, so the final owner-review corrections are intentionally one tested integration commit rather than artificial file-level splits. Story-specific handoffs remain in `docs/garden-issue-24-handoff.md`, `docs/garden-issue-25-handoff.md`, and `docs/garden-issue-26-handoff.md`.

## Versions, schemas, and fixtures

- Agriculture manifest: schema `3`, dataset `2026.07.19.4`.
- Growing-area storage: `hearthland.garden.growing-areas.v2`, schema `3`; legacy v1 migration remains supported.
- Integrated Garden records: `hearthland.garden.records.v1`, document schema `2`; v1 records gain empty `riskObservations` and `mitigationPlans` without losing placements, specimens, or plans.
- Demo dataset: schema `3`, seed `2026.07.20.1`.
- Demo Garden fixtures include a growing area, crop plan, placement, lifecycle work, aphid observation, and draft scouting response. Reset restores these deterministic IDs; export includes only allowlisted demo records.
- Added/extended catalogs: crops, varieties, growing-area methods, planting spacing, cover behavior, timing, risks, mitigations, and knowledge sources/provenance.

## Exact validation evidence

- `vitest run`: 43 files passed; 164 tests passed.
- `tsc -b`: passed.
- `vite build`: passed; 2,268 modules transformed.
- `vite build --mode demo --outDir dist-demo`: passed; 2,268 modules transformed.
- `vite build --mode demo-hosted --outDir dist-demo-hosted`: passed; 2,268 modules transformed.
- `cargo test --workspace --quiet`: 3 passed, 0 failed.
- `cargo fmt --all -- --check`: fails only on pre-existing formatting drift in `crates/core-api/src/main.rs`, `storage.rs`, and `weather.rs`. This work did not modify those files.
- Demo migration/reset/export: 12 demo authority tests passed, including schema 1 growing-area migration, schema 2 Garden-risk migration, idempotent migration, deterministic reset, allowlisted export, and future-schema refusal.
- Edge desktop audit at 1440 by 1000: no horizontal overflow; all audited controls named.
- Edge mobile audit at 390 by 844: viewport and document width both 390 px, no horizontal overflow, zero unnamed controls. The floating feedback action collapses to a 48 px labeled icon so it does not hide Garden actions.
- Evidence: `artifacts/garden-acceptance/desktop-risks.png` and `artifacts/garden-acceptance/mobile-risks.png`.

The builds retain the existing greater-than-500-kB bundle advisory. Vitest logs retain existing React `act(...)` environment warnings; all assertions pass.

## Reviewer walkthrough

Desktop:

1. Open Garden and create an outdoor bed, greenhouse, controlled environment, orchard, or berry area. Review required/optional help, capacity, and map coordinates.
2. Select an area. Plan a crop or perennial, review the explained recommendation, change a selected date, preview occupancy, and accept once.
3. Confirm Plans, Occupancy, and Specimens show the linked records. Reopen/accept or recalculate and confirm no duplicate work and no rewritten actual/manual dates.
4. Add succession or cover-crop follow-on work. Exercise immediate, delayed, recommended, planting-green, and leave-open paths.
5. Open Risks, record field evidence, compare compatible and excluded responses, draft a response, then accept it and inspect linked Task/Calendar work.
6. Copy, archive, restore, and remove an area; dependencies must prevent destructive deletion.

Mobile:

1. Repeat creation, planning, and Risks at a 390 px viewport.
2. Verify the page stays within the viewport, controls remain touch-sized, help opens above the active pane, and the compact feedback button does not cover form actions.

## Demo and feedback

1. Run `pnpm build:demo` and `pnpm exec vite preview --outDir dist-demo --host 127.0.0.1 --port 4176`.
2. Open `http://127.0.0.1:4176/#garden`, acknowledge the demo disclosure, and use Reset before a repeatable walkthrough.
3. Use Export to verify the allowlisted browser-local snapshot. Reset must restore seed `2026.07.20.1`.
4. Stable feedback targets include `page.garden.root`, `page.garden.primary-action`, `garden.area-list`, `garden.area-card`, `garden.area-detail`, `garden.plan-workspace`, `garden.location-picker`, `garden.timing`, `garden.form`, and `garden.recommendations`.

## Remaining review notes

- No in-scope functional blocker remains.
- Agricultural claims and provisional catalog content still require qualified subject-matter editorial review before broad distribution; the UI states evidence, limitations, and label/local-rule authority.
- A hardware touch-device pass and screen-reader pass remain useful manual confirmation, but keyboard naming, status/error semantics, responsive rendering, and browser geometry were verified.
- Branding, favicon, address normalization, hardiness lookup, and Land Map corrections were included because they were explicitly requested during the Garden review. No other unrelated module is claimed complete.
