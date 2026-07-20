# Garden #25 handoff to #26

Status: implementation and automated validation complete; rendered owner/browser review remains pending because no browser target was connected.

## Completed scope

- Stable succession occurrence IDs are assigned once from the plan identity and preserved on later saves.
- One planting-area chain orders cash crops, cover crops, gaps, same-day handoffs, and overlaps without collapsing the entire farm into one timeline.
- The visual chain is optional/progressively disclosed; direct date fields remain authoritative and no drag-only interaction was introduced.
- The existing add-next form supports another crop, a repeated crop, a cover crop, or leaving the area open.
- Accepted cover crops now expose a separate `Add next planting after a cover crop` flow with crop, exact date, and termination-strategy inputs.
- Cover-to-cash handoffs preview termination timing and warnings before explicit confirmation.
- Cover crops preserve distinct recommendation, selected, actual sowing, germination prediction, emergence observation, winter state, termination readiness/start/completion, verification, and following-crop readiness records.
- Intentional winter kill creates informational prediction without fabricating a manual termination Task or date.
- Mechanical preplant intervals and planting-green/same-day strategies remain distinct.
- Soil-health goals are preserved from component catalogs; guidance explains benefits, tradeoffs, missing inputs, and evidence without a universal companion score.
- Rotation warnings currently use explicit crop-group identity and disclose that shared pest/disease-family evidence is not configured yet.
- Recalculation is preview/apply/cancel, future-only, and preserves actual dates, historical dates, completed work, manual overrides, and user-overridden Task/Calendar dates.
- Guidance windows may refresh around a locked selected date without moving the selected date.
- Obsolete untouched future Task/Calendar work is archived through existing authorities; repeated apply/accept operations do not duplicate work.
- High-risk dates and overlaps remain advisory and user-directed.

## Primary files and reusable contracts

- `src/gardenCoverCrop.ts`: `buildCoverCropLifecycle`
- `src/gardenRecalculation.ts`: `previewGardenPlanRecalculation`, `applyGardenPlanRecalculation`, `cancelGardenPlanRecalculation`
- `src/gardenSuccession.ts`: `buildPlantingAreaChain`, `successorGuidance`
- `src/GardenSuccessionTimeline.tsx`: optional one-area chain visualization
- `src/GardenNextPlanting.tsx`: preview-first cover-to-cash handoff
- `src/gardenRecords.ts`: `CoverCropLifecycle`, `GardenRecalculationDecision`, `successionOccurrenceId`, expanded stage IDs
- `src/gardenCommitment.ts`: legacy three-stage cover plans upgrade to the explicit lifecycle before commitment

## Persistence and migration effects

- Existing `hearthland.garden.records.v1` documents remain readable.
- New plan fields are optional for backward compatibility and materialize on save/commit.
- Legacy cover plans are expanded without changing stable plan/stage identities where a matching legacy stage exists.
- Accepted recommendation snapshots remain intact; each later recalculation decision is appended to `recalculationHistory`.
- No duplicate Task, Calendar, schedule, placement, map, document, or persistence authority was introduced.

## Validation on 2026-07-20

- Full frontend: 40 files, 154 tests passed.
- TypeScript project check: passed.
- Production build: passed.
- Demo build: passed.
- Hosted-demo build: passed.
- Rust workspace: 3 tests passed.
- Rust formatting check: failed only on pre-existing formatting drift in `crates/core-api`; unrelated Rust files were not reformatted.
- Browser/mobile visual check: pending; browser-control discovery returned no available browser targets.
- Production/demo bundles report the existing large-chunk advisory; builds complete successfully.

## Known boundary for #26

- Rotation guidance deliberately reports missing shared pest/disease-family evidence. #26 must add versioned pest, disease, beneficial-organism, and mitigation knowledge without turning advisory agronomy into a guarantee.
- #26 must reuse Garden plan/placement/specimen IDs, existing Task/Calendar authorities, observations, and the recommendation/decision-history model.
