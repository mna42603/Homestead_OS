# Data Gaps and Deferred Ingestion

The package deliberately does not claim comprehensive agronomic coverage.

## Not bundled

- the full World Flora Online backbone (large external release)
- USDA PLANTS complete checklist
- full FAO ECOCROP dataset
- full SARE book text or tables
- EPA PPIS bulk files
- EPA PPLS label PDFs
- organic certifier/material-review proprietary lists
- IRAC/FRAC/HRAC full classification files
- complete North/Central/South American regional extension packs
- complete cultivar catalogs
- complete companion-planting evidence reviews
- complete pest/pathogen catalogs
- licensed images

## Why

Those data must be imported as pinned releases with checksums, licensing review, source-specific adapters, and update policies. Copying them into a prompt would be wasteful, stale, and in some cases legally inappropriate.

## Required follow-on packs

Prioritize regional packs by actual Homestead OS farms and users:

1. Farm-location climate/frost and extension sources.
2. Common vegetable/herb/fruit cultivars.
3. Cover crops and termination guidance.
4. Crop-specific pest/disease host relationships.
5. Product/label records only for products actually used or stocked.
6. Organic standards for the operation’s jurisdiction and certifier.
7. Native/invasive and protected-species data.
