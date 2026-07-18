# Homestead OS Codex Master Prompt
## Garden Scheduling, Plant Catalog, Companion Planting, Cover Crops, Crop Health, IPM, Provenance, and Source Ingestion

Continue development of Homestead OS by implementing the next Garden vertical slice and its supporting knowledge platform.

This prompt is authoritative for this work package. Inspect the repository first and adapt entity and service names to existing conventions. Reuse existing Farm Profile, Land Management, Garden, growing-area, Task, Calendar, recurrence, participant, authorization, archive, and generated-source synchronization infrastructure. Do not create competing taxonomies or parallel Task/Calendar systems.

The supplied `data/`, `schemas/`, and `sources/` directories are implementation inputs. Do not spend tokens rediscovering their contents. Validate them, map them to repository models, and preserve all source, license, version, and attribution metadata.

---

# 1. Required implementation sequence

1. Inspect existing repository models, repositories, services, UI conventions, migrations, tests, and configuration.
2. Produce a concise gap analysis and implementation plan.
3. Implement domain models and validated schemas.
4. Implement deterministic Garden scheduling services.
5. Implement recommendation-versus-commitment behavior.
6. Integrate accepted work with shared Tasks and Calendar.
7. Implement succession planting and non-destructive recalculation.
8. Add cover-crop planning and soil-health goal support.
9. Add plant taxonomy/catalog ingestion foundations.
10. Add companion and rotation relationship foundations.
11. Add Crop Health observation, diagnosis, scouting, IPM, treatment, and outcome foundations.
12. Add source registry, field-level provenance, licensing, citation, attribution, and catalog-release support.
13. Add representative seed data from this handoff package.
14. Add focused tests.
15. Run type checking, focused tests, full tests where practical, and production build.
16. Report concrete results, deferred work, licensing questions, and known data gaps.

Do not block the scheduling vertical slice on a complete continental plant or pest catalog.

---

# 2. Core architectural boundaries

## 2.1 Separate identity from agronomy

Maintain distinct concepts:

- `PlantTaxon`: accepted botanical identity.
- `TaxonSynonym`: scientific-name synonym.
- `PlantCommonName`: localized and regional common name.
- `CultivatedPlant`: practical garden/agricultural crop concept.
- `PlantVariety`: cultivar, hybrid, landrace, rootstock, strain, or user selection.
- `PlantUse`: produce, fruit, nut, herb, spice, flower, ornamental, medicinal, native habitat, pollinator support, cover crop, forage, living mulch, and other uses.
- `UserDefinedPlant`: stable user-created record that survives catalog updates.

A common name is not a stable identity. Never silently resolve an ambiguous common name.

## 2.2 Separate recommendations from commitments

Recommended windows and actions are not automatically Tasks.

Support:

- recommended window
- selected date
- accepted state
- override reason
- warning state
- explanation
- source citations
- calculation version
- input snapshot

Only accepted work creates actionable Tasks.

## 2.3 Separate observations, diagnoses, threats, treatments, products, and applications

Crop Health must distinguish:

- observation
- symptom
- sign
- candidate diagnosis
- confirmed diagnosis
- biological threat
- abiotic disorder
- mitigation strategy
- active substance
- commercial product
- product label/version
- treatment plan
- completed application
- outcome evaluation

Do not recommend a pesticide merely because a symptom exists.

## 2.4 Separate production preference from legal/certification eligibility

Do not use one `organic: boolean`.

Support production profiles such as:

- conventional
- certified organic
- organic practices, not certified
- transitioning to organic
- regenerative
- biological-first
- low-input
- no synthetic insecticides
- no synthetic fungicides
- no herbicides
- pollinator-priority
- livestock-safe-only
- user-defined restrictions

Certified eligibility must use jurisdiction, certification program, rule-pack version, exact product/formulation, exact labeled crop/site/pest/use, and certifier approval where required.

---

# 3. Garden scheduling vertical slice

## 3.1 Farm and land inputs

Use available:

- farm location and coordinates
- hemisphere
- elevation
- USDA hardiness zone
- expected last spring frost
- expected first fall frost
- frost-free season
- wet/dry season
- growing-degree days where supported
- chill hours where supported
- soil texture, pH, drainage, organic matter, compaction, nutrients
- irrigation
- growing-area type
- protection level
- configured season extension
- heating capability and enabled schedule
- supplemental light
- crop and variety requirements
- planting/propagation method
- days to maturity
- succession settings

USDA hardiness zone must never be the sole date authority.

Missing required inputs must produce warnings, not fabricated dates.

## 3.2 Growing environments

Reuse the existing taxonomy and support at least:

- open ground
- raised bed
- container
- unheated greenhouse
- heated greenhouse
- high tunnel
- low tunnel
- cold frame
- row cover/protected outdoor bed
- indoor seed-starting area
- hydroponic/controlled indoor where already supported

Capabilities should include:

- indoor/outdoor
- heated/unheated
- heating enabled
- heating schedule
- configured minimum temperature
- frost protection
- protection reliability
- spring/fall extension days
- active months
- supplemental light
- irrigation
- year-round capability
- capacity/area
- transplant destination support

Do not assume every greenhouse is frost-free or always heated.

## 3.3 Propagation methods

Support:

- direct sow only
- indoor seed start and transplant
- either direct sow or transplant
- vegetative propagation
- purchased transplant
- perennial establishment
- succession sowing

The crop plan must explicitly select the intended method.

Direct-sow-only crops must not receive indoor seed-start Tasks.

## 3.4 Crop-plan timing inputs

Support applicable fields for:

- crop plan ID
- plant and variety IDs
- growing area ID
- planting method
- propagation method
- target planting/transplant date
- target harvest window
- frost dates
- germination duration/range
- seedling growth duration/range
- hardening duration
- transplant buffer
- combined weeks-before-transplant where supplied
- days to maturity and basis
- crop temperatures
- frost and heat tolerance
- succession interval/count/end date
- fall scheduling mode
- overwintering state
- user overrides
- calculation version
- input snapshot

Catalog values are defaults. Crop-plan overrides must not mutate catalog records.

## 3.5 Schedule stages

Generate only applicable stages:

- verify/order seed
- prepare seed-starting supplies
- start indoors
- start in heated/unheated greenhouse
- start in cold frame/protection
- expected germination
- thin/pot up
- begin hardening
- prepare growing area
- direct sow
- transplant
- install/inspect/vent/remove protection
- succession sow
- expected emergence
- recurring care
- harvest start/end
- final fall planting
- frost protection
- perennial establishment
- seasonal shutdown

## 3.6 Transplant calculation

Place calculations in a reusable domain service, never React components.

Conceptually:

`seedStart = transplantDate - germination - seedlingGrowth - hardening - optionalBuffer`

When a combined lead-time value is authoritative, use it without double counting component durations.

Use windows when source values are ranges.

## 3.7 Open, protected, greenhouse, and indoor behavior

Implement materially different calculations for:

- open ground
- protected outdoor
- unheated greenhouse
- heated greenhouse
- indoor seed starting

Open ground uses crop frost tolerance, farm frost dates, soil temperature where known, season length, and fall backward scheduling.

Protected systems use actual configured extension and reliability. They are not equivalent to heat.

Unheated greenhouses may extend seasons but are not assumed frost-free or year-round.

Heated greenhouses require active heating configuration and schedules; category alone is insufficient.

Indoor seed-start records link to both seed-start location and destination growing area.

## 3.8 Fall scheduling

Calculate backward from harvest deadline/first frost using:

- maturity
- germination
- transplant age
- hardening
- harvest buffer
- fall slowdown
- protection extension

Do not reuse spring logic blindly.

## 3.9 Southern Hemisphere and tropical behavior

Derive seasons from farm location.

For frost-free/tropical farms, support wet-season, dry-season, heat, waterlogging, irrigation, and photoperiod constraints without inventing frost dates.

## 3.10 Succession planting

Each occurrence requires:

- stable occurrence ID
- stable sequence
- deterministic deduplication key
- planned date
- status
- calculation version

Changes update eligible future occurrences; completed and historical occurrences remain; manual overrides remain; obsolete future occurrences are archived; repeated sync creates no duplicates.

## 3.11 Generated outputs

Classify each output as:

- recommendation only
- informational Calendar event
- actionable Task

Every generated record must include:

- source module
- crop plan ID
- growing area ID
- plant/variety ID
- stage ID
- succession occurrence ID if applicable
- deterministic dedupe key
- generated status
- calculation version
- input snapshot
- override metadata
- citations

Use shared Task/Calendar/source-sync services.

## 3.12 Recalculation

Recalculate future eligible generated work when inputs change.

Preserve:

- completed Tasks
- past events
- manual overrides
- stable IDs where logical work remains
- historical calculation/source versions

Archive obsolete future stages. Never silently duplicate or rewrite history.

## 3.13 Explanation generation

Generate deterministic explanations from structured inputs, including source citations and farm-specific inputs. Label dates as Homestead OS calculations rather than externally published dates.

---

# 4. Plant catalog and continental coverage strategy

Do not attempt to hand-author every plant in North and South America.

Implement three layers:

1. Comprehensive taxonomic backbone.
2. Curated Garden-ready catalog.
3. Versioned regional knowledge packs.

Runtime scheduling must use a locally published catalog release, not live third-party availability.

## 4.1 Agronomic fields

Support applicable:

- propagation methods
- germination temperature and duration
- seedling duration
- hardening
- maturity and basis
- frost/heat/drought/waterlogging tolerance
- soil preferences
- sun/shade
- mature size
- root depth/spread
- spacing/depth
- support/trellis
- container requirements
- chill hours
- photoperiod
- pollination
- greenhouse/hydroponic suitability
- safety/toxicity
- invasive/reseeding risk
- disease/pest host groups

All fields require units, region, confidence, and provenance.

## 4.2 Import architecture

Implement:

- source registry
- source adapter
- source manifest
- import batch
- raw record
- normalized record
- taxon match result
- validation result
- field assertion
- conflict
- catalog release
- rollback

Pipeline:

1. load source
2. record version/checksum
3. validate schema
4. normalize names/units
5. match taxa/synonyms
6. identify ambiguity
7. stage changes
8. validate
9. report conflicts
10. review
11. publish release
12. generate attribution bundle

---

# 5. Companion planting and rotation

Do not implement a symmetric good/bad-neighbor matrix.

Relationships must be:

- directional
- conditional
- mechanism-based
- evidence-rated
- sourced
- regionally applicable
- growth-stage aware
- distance/arrangement aware where applicable

Mechanisms include:

- beneficial insect attraction
- pollinator support
- trap cropping
- pest masking
- disease/pest host overlap
- nitrogen fixation
- nutrient scavenging/competition
- water/root/light competition
- shade/wind support or harm
- living mulch
- weed suppression
- allelopathy
- physical support
- harvest or trellis conflict

Effects:

- beneficial
- harmful
- mixed
- neutral
- unknown
- insufficient evidence

Unknown must not be displayed as compatible.

Keep crop rotation separate from companion planting. Rotation must consider family, soilborne disease, pests, nematodes, nutrients, residue, allelopathy, volunteer risk, and years between susceptible crops.

---

# 6. Cover crops and soil health

Cover crops are first-class crop plans using the same Garden scheduling infrastructure.

## 6.1 Goals

Support:

- nitrogen fixation
- nitrogen scavenging
- nutrient retention
- erosion/runoff control
- aggregation/organic matter/biomass
- compaction reduction/deep rooting
- weed suppression/living mulch
- moisture conservation or excess-water use
- pollinator/beneficial habitat
- pest/disease disruption
- grazing/forage
- winter/summer soil protection
- preparation for following crop

## 6.2 Functional groups

Support:

- cool/warm-season grasses
- cereal grains
- cool/warm-season legumes
- brassicas/mustards
- broadleaf non-legumes
- perennial grasses/legumes
- flowering insectary species
- living mulches
- mixtures

## 6.3 Timing and planning inputs

Use:

- preceding crop and harvest
- following crop and planting
- available window
- frost/wet/dry season
- soil temperature
- minimum establishment days
- selected goals
- irrigation
- winterkill/overwintering preference
- termination method/equipment
- plant-back interval
- livestock use

Calculate:

- earliest/recommended/latest planting
- emergence
- establishment
- flowering/reseeding risk
- winterkill
- grazing
- termination
- residue management
- earliest following-crop date

Support post-harvest, overseeding, frost/dormant seeding, interseeding, relay, summer fallow, winter/spring/full-season, living mulch, greenhouse, orchard, and vineyard modes.

## 6.4 Mixtures

Mixtures are first-class records. Validate establishment windows, seed depths, termination, dominance, water/temperature, livestock, and rotation conflicts.

## 6.5 Warnings

Warn for insufficient establishment, infeasible termination, moisture depletion, livestock toxicity, reseeding, high-carbon residue, allelopathy, disease/pest host conflict, and following-crop timing conflict.

---

# 7. Crop Health and Integrated Pest Management

Implement one IPM domain for conventional, organic, regenerative, and custom production profiles.

## 7.1 Threat classes

Support:

- vertebrate animals
- insects and mites
- mollusks
- plant-parasitic nematodes
- fungi
- oomycetes
- bacteria
- viruses
- viroids
- phytoplasmas
- weeds and unwanted plants
- parasitic plants
- abiotic disorders
- complex/unknown causes

Do not recommend pesticides for abiotic disorders.

## 7.2 Host relationships

Contextual, sourced host relationships must support plant/variety, threat, host status, affected stages/parts, symptoms/signs, damage mechanism, geography, environment, season, vector/alternate-host role, evidence, and source.

## 7.3 Scouting and observations

Scouting plans support frequency, sampling method, plant parts, traps, thresholds, participants, and instructions.

Observations preserve:

- location/crop/variety
- inspected and affected counts
- stage/part
- symptoms/signs
- suspected threat
- severity/distribution/trend
- environmental context
- photos/sample/lab ID
- confidence/follow-up

Observations remain historical after diagnosis changes.

## 7.4 Diagnosis

Support possible, probable, visual, expert, lab-confirmed, ruled-out, and inconclusive states.

Return a differential diagnosis with supporting and contradicting evidence and required next checks. Image assistance may suggest candidates but is never authoritative.

## 7.5 IPM hierarchy

Evaluate identification, prevention, exclusion, sanitation, resistant varieties, rotation, environmental correction, physical/mechanical, cultural, habitat/biological, traps/behavioral, biological pesticides, permitted chemicals, and broader-spectrum options.

Do not recommend intervention solely because a threat is present. Consider threshold, crop stage/value, trend, weather, harvest, beneficials, prior treatment, effectiveness, risk, production profile, and legal eligibility.

## 7.6 Mitigation taxonomy

Support cultural, physical/mechanical, environmental, biological, behavioral, and chemical/biochemical strategies independently of products.

Biological is not automatically organic. Chemical is not automatically conventional.

## 7.7 Products and labels

Separate:

- active substance
- formulation/product
- active percentages
- registration
- exact product label/version
- crop/site/pest uses
- rates
- max applications
- retreatment interval
- pre-harvest interval
- restricted-entry interval
- grazing restrictions
- PPE
- environmental restrictions
- source document/checksum

Never infer an allowed use from the active ingredient alone.

## 7.8 Organic and jurisdictional eligibility

Track:

- jurisdiction
- certification program
- rule-pack version
- exact product/formulation
- permitted use/restrictions
- certifier approval
- approval dates/docs
- unknown/review/prohibited states

Natural does not equal organic. Marketing claims do not replace regulatory or certifier checks.

## 7.9 Biological controls and beneficial protection

Represent predators, parasitoids, microbial agents, beneficial nematodes, and other agents with target stage, release conditions, pesticide compatibility, storage, release rate, persistence, origin, and regulation.

Evaluate pollinators, beneficial insects, soil organisms, birds, bats, amphibians, nearby water, bloom, and previously released agents.

## 7.10 Vertebrate mitigation

Prioritize lawful exclusion, fencing, barriers, netting, guards, habitat modification, harvest timing, livestock integration, and repellents. Protected status and jurisdiction must be checked. Never automatically recommend lethal control.

## 7.11 Quarantine/reportable threats

Use versioned jurisdictional packs. Possible regulated threats trigger isolation, evidence preservation, official reporting steps, and movement warnings without declaring confirmation.

## 7.12 Resistance management

Use recognized mode-of-action groups. Warn for repeated group use, exceeded consecutive/max uses, cross-resistance, redundant mixtures, and declining outcomes. Different brands with the same group are not rotation.

## 7.13 Treatment plans, applications, and outcomes

Recommendations remain separate from accepted plans.

Accepted product applications require prerequisite Tasks for diagnosis/threshold/label/weather/bloom/PPE/equipment/inventory/restrictions.

Completed applications preserve exact label version, rate, area, weather, PPE, restrictions, inventory usage, expense, and outcome.

Outcome tracking supports counts/severity before and after, phytotoxicity, non-target effects, effectiveness, suspected resistance, cost, labor, and diagnosis correction.

---

# 8. Provenance, citations, licensing, and attribution

These are mandatory product features.

## 8.1 Source registry

Every source must record:

- identity/provider/type
- dataset/publication/version
- access/retrieval date
- geography/jurisdiction
- supported fields
- license and attribution
- commercial/redistribution/modification rights
- priority/quality/review
- checksum/import batch

Unknown licensing blocks redistribution where permission is needed.

## 8.2 Field-level provenance

Each important value or rule must support:

- entity and field path
- asserted/original/normalized value and units
- source and source record
- version/date/geography
- evidence/confidence
- imported/derived/curated/user status
- review/supersession

Record-level provenance alone is insufficient.

## 8.3 Derived calculations

Cite both agronomic inputs and farm-specific inputs. Mark results as Homestead OS calculations.

## 8.4 Conflicts and source precedence

Preserve conflicting assertions. Apply explicit field-specific precedence and retain why one operational default was selected.

## 8.5 Images

Track image creator, copyright, source, license, attribution, transformations, commercial use, and caching/redistribution permission separately from data licensing.

## 8.6 Attribution display and export

Provide:

- inline source indicators
- expandable “Why?” panels
- source/evidence/geography/version
- high-risk prominent citations
- Sources and Attribution appendix in human exports
- machine-readable provenance in structured exports
- catalog-release attribution bundle

## 8.7 Freshness

Time-sensitive sources such as labels, organic rules, quarantine lists, and registrations need review dates and stale warnings.

Historical records preserve the source/rule/label versions used at the time.

---

# 9. Supplied handoff files

Use:

- `sources/source_manifest.json`
- `sources/source_manifest.csv`
- `schemas/*.schema.json`
- `data/plants.seed.json`
- `data/cover_crops.seed.json`
- `data/threats.seed.json`
- `data/mitigations.seed.json`
- `data/companion_relationships.seed.json`
- `data/evidence_grades.json`
- `docs/IMPORT_GUIDE.md`
- `docs/DATA_GAPS.md`
- `docs/ATTRIBUTION.md`
- `docs/original_garden_scheduling_spec.txt`

Treat seed records as architecture-validation data, not a complete catalog. Preserve their source IDs and `needs_regional_review` flags.

---

# 10. Minimum focused tests

Add tests for:

## Scheduling
- direct-sow crop has no indoor-start Task
- transplant lead-time calculation
- combined lead time avoids double counting
- open/protected/unheated/heated calculations differ
- disabled greenhouse heat warning
- fall backward scheduling
- Southern Hemisphere and tropical behavior
- missing inputs
- recommendation vs accepted Task
- explanation citations

## Succession/recalculation
- stable occurrences/deduplication
- interval/count/end changes
- historical/completed preservation
- override preservation
- obsolete future archive
- stable IDs

## Cover crops
- goal ranking
- establishment feasibility
- winterkill/overwintering
- termination compatibility
- following-crop conflict
- livestock/reseeding warning
- mixtures
- deterministic accepted Tasks

## Catalog/provenance
- accepted name/synonym/common-name ambiguity
- taxonomy-only vs Garden-ready
- variety override
- user-defined preservation
- idempotent import
- field assertions/conflicts
- licensing block
- release/rollback
- attribution export

## Crop Health
- animal/insect/mite/nematode/mollusk/fungal/oomycete/bacterial/viral/weed/abiotic records
- observation vs diagnosis
- vector vs pathogen
- differential diagnosis
- abiotic has no pesticide suggestion
- threshold states
- prevention/cultural/physical/biological/chemical options
- exact label validation
- organic unknown/allowed/prohibited
- PHI/REI/grazing conflicts
- pollinator/beneficial conflict
- protected wildlife
- mode-of-action repetition
- accepted plan creates work
- completed application history
- outcome follow-up

---

# 11. Completion criteria

This work is complete only when:

- scheduling uses Farm Profile, Land Management, crop/variety, and growing-area data
- USDA zone is not the sole timing authority
- open/protected/unheated/heated outputs differ
- spring/fall/tropical/Southern Hemisphere paths work
- recommendations remain separate from commitments
- accepted work uses shared Tasks and Calendar
- succession/recalculation is deterministic and non-destructive
- cover crops support soil-health goals, timing, termination, and following-crop constraints
- taxonomy, cultivated plants, varieties, and user records are separate
- companion relationships are directional/conditional/evidence-rated
- Crop Health supports biological and abiotic threats
- observations, diagnoses, treatments, products, labels, applications, and outcomes are distinct
- production preference is distinct from organic/legal eligibility
- exact product-label versions control product-use validation
- citations, field provenance, licensing, and attribution are visible and exportable
- supplied data validates and imports
- focused tests pass
- type checking passes
- production build passes

---

# 12. Final Codex report

Report:

1. repository areas inspected
2. models/services reused
3. files added/modified
4. migrations
5. scheduling behavior
6. Task/Calendar integration
7. succession/recalculation behavior
8. cover-crop behavior
9. catalog/import architecture
10. companion/rotation foundation
11. Crop Health/IPM foundation
12. product/label/organic validation
13. source/provenance/attribution implementation
14. seed-data coverage
15. tests/typecheck/build
16. deferred work
17. data and regional gaps
18. licensing questions
19. source versions used
20. next recommended vertical slice

Do not claim completion for deferred continental data ingestion, complete cultivar coverage, complete pest catalogs, live weather, image diagnosis, or all jurisdictional regulatory packs.
