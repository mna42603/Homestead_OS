# Garden epic #21 final handoff

Garden is complete through the #27 hard acceptance gate on PR #167. The complete implementation, validation, walkthrough, schema, fixture, and known-check record is in `docs/garden-issue-27-handoff.md`.

## Delivered workflows

- Versioned plant, variety, method, spacing, cover-crop, risk, mitigation, and provenance catalogs.
- Lifecycle-safe growing areas, map placement, capacity, occupancy, history, and individual perennial specimens.
- Climate/environment-aware recommendations with visible assumptions, missing inputs, explanations, warnings, overrides, and future planting selection.
- Explicit, idempotent commitment into shared Task, schedule, and Calendar authorities.
- Succession, cover crops, soil-health goals, rotation checks, relative follow-ons, and history-safe recalculation.
- Evidence-first pest, disease, animal, beneficial, nutrient, and abiotic-risk planning with practice-compatible responses.
- Production/demo parity, deterministic reset/export, migration coverage, responsive/mobile rendering, help, stable feedback targets, and browser evidence.

## Boundary

PR #167 contains commit `0f5eb9e99c2df993ed08acc51d9bda7cf98cff1d` plus the clean synchronization merge `3e99c3f8ea0b8074b3438443cc463bb4c45ca340`. It completes #118 and #24–#27 on top of the already merged #22/#23 foundations. The parent should close when PR #167 is merged; until then this handoff is the review package, not a claim that unmerged code is on `main`.

Validation is 43/43 frontend test files and 164/164 tests, TypeScript passed, all production/demo/hosted-demo builds passed, Rust 3/3 passed, and desktop/mobile Edge geometry and control naming passed. The only red command is unchanged Rust formatting drift in three backend files outside this Garden change.
