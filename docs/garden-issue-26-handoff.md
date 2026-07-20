# Garden #26 handoff to #27

Status: implementation and automated validation complete; rendered browser/mobile review remains pending because no browser target was connected.

## Completed scope

- Added a versioned offline bootstrap catalog for animal, insect, mite, nematode, weed, fungal, bacterial, viral, vector, beneficial-organism, nutrient-disorder, and abiotic-stress concepts.
- Added stable mitigation IDs and explicit cultural, mechanical, physical, biological, organic-compatible, conventional, exclusion, sanitation, habitat, and monitoring approach vocabulary.
- Runtime catalog validation rejects malformed entities, duplicate IDs, and dangling crop, variety, region, risk, source, and look-alike relationships.
- Guidance filters deterministically by crop/variety, growth stage, growing environment, season, installed region, selected risk, and configured practice.
- Incompatible options remain visible with exclusion reasons and complete safety metadata.
- Observations, suspected identifications, and confirmed identifications are separate states; confirmation requires a recorded source.
- Guidance describes benefits, tradeoffs, contraindications, missing inputs, confidence, limitations, regional scope, sources, content-pack version, and rule version without claiming a diagnosis.
- Product-dependent options do not infer products, rates, target claims, re-entry intervals, pre-harvest intervals, or jurisdiction rules; the current label and local requirements remain authoritative.
- Field observations retain crop-plan, placement, growing-area, and specimen links where available.
- Draft responses create no operational work. Explicit acceptance creates idempotent linked Task, schedule, and Calendar records only through existing authorities.
- Completed field actions append actual notes while preserving the original observation and immutable recommendation snapshot.
- The Risks workspace provides help for every input, native keyboard controls, visible status text, and responsive two-column/one-column layouts.
- Catalog and flow are shared by production and demo builds; no network provider is required and no observation is transmitted externally.

## Primary files and reusable contracts

- `config/agriculture/garden-risks.yaml`: bootstrap risk/beneficial taxonomy and applicability
- `config/agriculture/garden-mitigations.yaml`: mitigation compatibility, benefits, tradeoffs, contraindications, safety, and follow-up metadata
- `config/agriculture/knowledge-sources.yaml`: source, owner/reviewer, review dates, license, and state metadata
- `src/agricultureConfig.ts`: validated catalog schemas, stable maps, and reference checks
- `src/gardenRisk.ts`: `recommendRiskGuidance`, `buildMitigationPlan`, `commitMitigationPlan`
- `src/gardenRecords.ts`: `GardenRiskObservation`, `GardenMitigationPlan`, v1-to-v2 document migration, historical record access
- `src/GardenRiskPanel.tsx`: evidence-first, acceptance-gated area workspace
- `src/gardenRisk.css`: responsive risk workspace styles

## Catalog, persistence, and migration effects

- Agriculture manifest gains `gardenRisks` and `gardenMitigations` resources while retaining the existing bootstrap import mechanism.
- Garden records remain under `hearthland.garden.records.v1`; the document schema migrates from 1 to 2 by preserving placements/specimens/plans and initializing `riskObservations` and `mitigationPlans` as empty arrays.
- Recommendation snapshots retain the exact input, missing information, confidence, evidence source IDs, regional scope, explanation, content-pack version, and rule version used at draft time.
- Stable dedup keys are `garden:mitigation:<plan-id>` and `garden:mitigation:<plan-id>:event`.
- Published catalog content and user operational records remain separate.
- The YAML bootstrap remains intentionally small; production indexed/paged/signed content-pack delivery remains owned by #134/#91/#123.

## Validation on 2026-07-20

- Focused catalog/domain/UI/migration tests: 8 passed.
- Full frontend: 42 files, 159 tests passed.
- TypeScript project check: passed.
- Production build: passed.
- Demo build: passed.
- Hosted-demo build: passed.
- Rust workspace: 3 tests passed.
- Rust formatting check: failed only on pre-existing formatting drift in `crates/core-api/src/main.rs`, `storage.rs`, and `weather.rs`; unrelated Rust files were not reformatted.
- Responsive behavior: CSS has verified 900 px and 600 px collapse rules; rendered mobile inspection is pending because browser-control discovery returned no available target.
- Accessibility: native labels/selects/inputs/buttons/details, visible focus-capable controls, live status/error regions, non-color compatibility text, and help descriptions are covered by component rendering; a rendered assistive-technology/browser audit remains pending.
- Production/demo bundles report the existing greater-than-500-kB chunk advisory; all builds complete successfully.

## End-to-end scenarios now available

1. Choose a crop plan, stage, practice, installed region, and suspected risk; save dated field evidence without asserting diagnosis.
2. Compare compatible and incompatible options with reasons, benefits, tradeoffs, contraindications, uncertainty, and complete safety metadata.
3. Draft a response with no side effects, accept it once, and receive one linked Task/schedule/Calendar set even after repeated acceptance.
4. Record actual completion notes while preserving the original observation, identification state, and recommendation snapshot.
5. Continue working fully offline from the installed catalog; external providers are neither required nor invoked.

## Known boundary for #27

- #27 must run the hard migration, browser/mobile, accessibility, demo-parity, performance, and integrated Garden acceptance gate across #22 through #26.
- Qualified subject-matter review of agricultural claims is still required before distributing the provisional editorial content pack; automated schema validation does not replace it.
- Browser-dependent validation remains the only unavailable check in this handoff environment.
