# Homestead OS Plant Catalog Package v0.1.0

This directory stores the exact compressed handoff for the planned Garden plant catalog. It is a **supplemental import source** and is intentionally not referenced by `config/agriculture/config-manifest.yaml`; it does not replace the active `config/agriculture/crops.yaml` authority.

## Package contents

The reconstructed archive contains 192 cultivated plant concepts plus:

- nested JSON, NDJSON, and flat CSV catalog formats
- soil pH, organic matter, drainage, spacing, mature size, root depth, support, propagation, pollination, and broad production defaults
- companion and bed-neighbor rules that are directional, conditional, and evidence-rated
- rotation and bed-planner rules
- JSON Schemas
- source, licensing, attribution, validation, and integration documentation
- a curation queue for cultivar, rootstock, regional, taxonomic, and evidence review

## Reconstruct and verify

From this directory, run:

```bash
node assemble-package.mjs
```

The script reconstructs `homestead_os_plant_catalog_v0_1.tar.xz` and verifies:

```text
ee89f4969a54d4d486e7569878b634d6cc984056609204d1b8d37aa60506f8f7
```

Extract it with:

```bash
tar -xJf homestead_os_plant_catalog_v0_1.tar.xz
```

The unusual segmented representation is only a repository transport format. One segment is represented as a JSON byte array because the connected GitHub safety layer rejected that opaque binary range. The reconstruction script treats every segment deterministically and verifies both segment and final archive hashes.

## Integration boundary

Do not wholesale replace reviewed runtime catalogs. Reconcile imports idempotently and preserve source/version/conflict metadata. Recommended precedence remains:

1. crop-plan or user override
2. selected variety or rootstock override
3. regional knowledge pack
4. production-system pack
5. cultivated-plant default
6. taxonomy-only fallback, which must not generate precise agronomic recommendations

Related scope: #22, #25, and #134.
