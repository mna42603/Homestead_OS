# Homestead OS Plant Catalog v0.1.0

Prepared: 2026-07-19

This package contains **192 Garden-ready cultivated plant concepts**, covering vegetables, roots, legumes, grains, herbs, spices, berries, orchard crops, tropical crops, flowers, beneficial habitat and cover crops.

It is designed for application population and architecture validation. It is not a claim that every known plant species has complete production guidance.

## Key files

The adjacent `homestead_os_plant_catalog_v0_1.zip` archive contains:

- `data/plant_catalog.json` — nested application seed data
- `data/plant_catalog.ndjson` — streaming/import format
- `data/plants_flat.csv` — flat review and mapping format
- `data/companion_relationships.json` — directional, conditional and evidence-rated rules
- `data/bed_planner_rules.json` — physical/resource compatibility algorithm
- `data/rotation_rules.json` — temporal rotation rules
- `data/curation_queue.csv` — follow-on research and variety work
- `schemas/` — JSON Schema contracts
- `sources/` — source, licensing and attribution manifest
- `docs/` — coverage, integration, validation and attribution notes
- `SHA256SUMS.txt` — checksums for the unpacked package

## Architecture boundary

Keep five layers separate:

1. taxonomic backbone,
2. Garden-ready cultivated plant defaults,
3. variety/rootstock overrides,
4. regional and production-system packs,
5. user crop-plan overrides.

Do not copy a broad species default into every cultivar. Do not replace the existing `config/agriculture/crops.yaml` authority directly from this archive. Import and reconcile the package through the existing catalog/versioning boundary.

## Companion planting

The relationship file deliberately avoids a universal good/bad-neighbor matrix. Hard soil, water, drainage, light, geometry and access conflicts are evaluated before companion evidence. Unknown relationships remain `insufficient_evidence`.

## Accuracy boundary

Broad values are suitable for preliminary matching, form defaults, bed-capacity estimates and test fixtures. Exact scheduling, yield, food-safety, toxicity, invasive status and legal decisions require current applicable sources.

## Related issues

- #22 — Garden catalog and growing-area foundation
- #25 — succession, cover crops, soil health and recalculation
- #134 — versioned knowledge catalogs, provenance and explainability
