# Garden #118 and #24 owner-review handoff

Status: implementation and automated validation complete; owner browser review pending before #25.

## Review route

Run the Vite application and open `http://localhost:5173/#garden`.

1. Select an existing growing area or create one.
2. Open **Plans**, choose **Plan a crop**, and create a direct-sown crop.
3. Review recommended/predicted ranges, frost markers, exact selected dates, optional germination check, placement, occupancy warning, and generated-work preview.
4. Move the plan earlier/later with buttons and keyboard arrows, then edit an exact date.
5. Select or decline a companion and verify it remains optional.
6. Accept the plan and confirm one placement, actionable Tasks/schedules, and informational Calendar entries are created once.
7. Reopen the accepted plan and confirm selected dates, recommendation snapshot/version, warnings, overrides, and linked work remain visible and locked.
8. Repeat with a transplanted crop to review seed-start, hardening, transplant, expected harvest, and bed-release stages.
9. Use **Occupancy** to review current/planned/history records and **Specimens** with a perennial plan to review stable specimen identities and coordinates.
10. At a narrow/mobile viewport, repeat plan creation, timeline pan, earlier/later controls, exact-date editing, and acceptance.

Branding recovery can be reviewed at `http://localhost:5174/#setup`: upload a PNG, JPEG, WebP, or SVG logo and verify that the locally derived primary/complementary palette appears and previews immediately.

## Completed contracts

- Stable planting-area placement, occupancy, lifecycle-history, and perennial-specimen records.
- Explicit manual/device/map-derived coordinates with source, accuracy, capture time, and coordinate history.
- Guided crop/variety/propagation/placement planning and advisory recommendation snapshots.
- Recommended/predicted, selected, manually overridden, and actual dates remain distinct.
- Form-first planning plus optional visual timeline, keyboard/button shifts, exact date entry, frost references, and day/week/month scale choices.
- Advisory overlap/capacity and agronomic warnings do not block explicit user-directed dates.
- Optional companion plans remain independently identifiable and require acceptance.
- Accepted plans create idempotent placements, specimens, Tasks, schedules, and Calendar records through shared authorities.
- Informational predictions create Calendar information without inventing Tasks.
- Task completion records a local-date actual field date without rewriting guidance or selected dates.
- Optional follow-on cover-crop choice is explicit; leaving an area open creates nothing.
- Browser-local demo includes direct-sow, transplant, occupancy, and perennial specimen fixtures.
- Every Garden-ready plant now has structured spacing/capacity fields, confidence, source IDs, and explicit override precedence; low-confidence and rootstock-dependent values warn instead of fabricating certainty.
- Fruit, sap, and nut-tree demo records exercise mapped orchard placements and stable perennial specimen identities.
- Logo-derived palette scanner recovered from the archived July 14 implementation and adapted to the six-color application theme.

## Persistence and migration effects

- Garden records use `hearthland.garden.records.v1` with stable plan, placement, specimen, and stage IDs.
- `GardenPlanStage.outputType` is optional for backward compatibility; missing values migrate behaviorally as actionable.
- Existing selected dates, actual dates, history, overrides, Tasks, and Calendar records are preserved.
- No second Garden-specific Task, Calendar, map, document, or audit authority was introduced.

## Validation

- Focused #118 spacing/lifecycle/commitment tests: 4 files, 14 tests passed.
- Full frontend tests: 36 files, 142 tests passed.
- TypeScript project check: passed.
- Production build: passed.
- Demo build: passed.
- Hosted-demo build: passed.
- Rust workspace tests: 3 passed.
- Rust formatting check: reports unrelated pre-existing formatting differences in `crates/core-api`; no unrelated reformat was applied.
- Browser automation: pending because the browser-control service reported no connected browser target on 2026-07-19.

## Deliberately deferred

- #25: full succession chain, cover-crop lifecycle/mixtures, soil-health objectives, ripple preview, and future-only recalculation.
- #26: pest, disease, beneficial-organism, and mitigation lifecycle backed by versioned knowledge/provenance.
- #27: final migrations, cross-time-zone date acceptance matrix, accessibility/mobile QA, and epic gate.
- Production-grade companion relationship knowledge remains dependent on #26/#134; current candidates are explicitly conditional and disclose missing evidence.
