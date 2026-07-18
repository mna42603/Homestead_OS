# Import Guide

## What is already prepared

This handoff contains:

- a source registry with licensing and attribution notes
- representative normalized plant, cover-crop, threat, mitigation, and companion records
- JSON Schemas
- a master implementation prompt
- the original Garden scheduling specification
- an attribution file
- explicit gaps and review flags

These files are intentionally small enough to commit and test. They are not a complete continental dataset.

## Recommended repository placement

Map to existing conventions, but a likely structure is:

```text
src/modules/garden/catalog/
  schemas/
  seed/
  sources/
  importers/
  services/
```

Do not copy these paths blindly if the repository already has a configuration/catalog location.

## Bulk taxonomy import

1. Select and pin a World Flora Online static backbone release.
2. Download the Darwin Core Archive outside application runtime.
3. record DOI, version, retrieval date, checksum, and license.
4. stage raw data outside the client bundle.
5. normalize accepted names, synonyms, ranks, and parent relationships.
6. generate internal stable IDs and external-ID crosswalks.
7. publish a versioned local catalog release.
8. generate an attribution bundle.

## USDA PLANTS crosswalk

Use the Complete PLANTS Checklist as a U.S./territory crosswalk for symbols, names, common names, and families. Do not use it as the sole taxonomy or agronomic timing authority.

## Agronomic enrichment

Treat FAO ECOCROP as legacy/bootstrap enrichment. Preserve original ranges and mark them as requiring regional/curator review. Add regional university/government extension packs later.

## Regulatory product ingestion

Use EPA PPIS for product/ingredient/status data and PPLS for exact current/historical labels. Preserve registration number, stamped label date, exact label file reference, retrieval date, and checksum. Never construct use eligibility from the active ingredient alone.

## Organic rule ingestion

Version USDA NOP rules separately from product records. Exact operation/certifier approval remains an operation-level record.

## Idempotency

All imports must be idempotent by `(source_id, source_version, source_record_id)` and retain superseded assertions rather than destructive overwrites.

## Validation

Validate every supplied JSON file against its schema. Fail a catalog publish on unknown redistribution rights, unresolved accepted-name ambiguity, malformed units, or unreviewed overwrite of a curated operational default.
