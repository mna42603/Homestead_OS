# Public plant catalog, 2026-09-09

Garden > Plant library > All plants & cover crops now searches bundled public reference collections. The initial 19 illustrated profiles and four scheduling cover crops retain their existing authority. Broader records are selectable references; using one creates a local custom plant for the existing planting, supplier-revision, germination, harvest, and issue workflows.

On 2026-09-10, the expanded collection became the default view when opening Plant library. The Plants tab retains the illustrated starter profiles and plants selected for the homestead. Opening the library does not create planting or supplier records.

## Imported coverage

Counts describe source records, including cultivars and overlapping species, not unique growable species. These are broad, publicly reusable snapshots, not an exhaustive collection of every plant or every public website.

| Source | Records | Germination ranges | Maturity ranges | Explicit frost offsets |
| --- | ---: | ---: | ---: | ---: |
| OpenPlantDB | 15,608 | 11,020 | 15,608 | 5,293 |
| OpenFarm Crops Rescue | 340 | 0 | 0 | 0 |
| Wind River Greens varieties | 1,972 | 919 | 1,581 | 0 |
| Existing Homestead bootstrap | 192 | 110 | 192 | 0 |
| Growing-reference total | **18,112** | **12,049** | **17,381** | **5,293** |
| USDA PLANTS taxonomy, separate collection | **48,994** | 0 | 0 | 0 |

Growing references include **365 cover-crop records**. USDA's 93,157 checklist rows consolidate by accepted symbol into 48,994 entries with 44,160 distinct synonym names. Synonyms remain searchable. Source identities are kept separate rather than assuming similar names identify the same cultivar.

Available growth details include spacing, height/spread, sunlight, water, soil pH, germination soil temperature, season, propagation, hardiness, establishment lead time, and source growing notes. Availability varies by source; this is not a complete phenology model.

## Dates and interpretation

- Germination estimates add a source day range to the entered sowing date.
- Maturity estimates require both a source range and an explicit seed-versus-transplant basis. OpenPlantDB supplies that basis; imported Wind River and bootstrap ranges remain visible with unknown basis and do not produce a guessed calendar date.
- Explicit last-frost/first-frost week offsets produce planting windows from the corresponding local frost date. Negative offsets mean before frost. Vague spring, fall, or soil-workable anchors are shown as guidance, without fabricated dates.
- Preview frost dates start from Homestead Setup. Editing them changes only the preview. Hardiness zones are not treated as frost dates.
- Cover-crop maturity is labeled a growth milestone. It is not a termination recommendation: winter survival, growth stage, termination method, and the next crop require separate decisions. The screen links to the [SARE cover-crop guide](https://www.sare.org/resources/managing-cover-crops-profitably-3rd-edition/).
- Taxonomy-only entries explicitly have no germination, growth, harvest, or frost timing. Perennial bearing age and cultivar-specific harvest behavior require additional evidence.

Imported community/editorial ranges have not been independently reviewed for this homestead. They do not create automatic tasks or replace active agricultural timing rules. The existing planner continues using its established approved catalog. Field observations and supplier outcomes remain planting-specific records.

## Provenance and reuse

The machine-readable source manifest, `config/agriculture/public-plant-sources.json`, contains snapshot versions, raw SHA-256 hashes, licenses, coverage, and access dates. The UI exposes source attribution and per-record provenance. Adaptations normalize names and units, extract numeric ranges, consolidate USDA synonyms, and omit unsupported or excluded fields.

- [OpenPlantDB](https://github.com/cwfrazier1/openplantdb), CC0-1.0, commit `dfd35eab267df771865cfc1609153cd69681a994`; imported `data/plants.json`. Community/editorial guidance, not independent extension verification.
- [OpenFarm Crops Rescue](https://github.com/thefullnacho/openfarm-crops-rescue), CC0-1.0, commit `754cfd75da007c17a628eca812632f326dc7cf10`; imported `crops.json`. Legacy community data can be incomplete.
- [Wind River Greens Plant Database](https://github.com/bripatch/plant-variety-database), CC BY 4.0, commit `06c4ba1dab8dc3e65a4daf933da48da7dc1d1261`; imported `data/varieties.csv`. Attribution is retained. Import includes factual names, ranges, growth attributes, and provenance, excluding third-party seed-catalog descriptions, culinary claims, and images.
- Homestead bootstrap v0.1.0: existing segmented archive was hash-verified and read without executing its assembly script. Its candidate source list is not represented as verified research evidence.
- [USDA NRCS PLANTS downloads](https://plants.sc.egov.usda.gov/downloads): `DocumentLibrary/Txt/plantlst.txt`, downloaded 2026-09-09. USDA's [help document](https://plants.sc.egov.usda.gov/DocumentLibrary/Pdf/PLANTS_Help_Document_2022.pdf), page 3, permits reuse of plant lists/data with citation; image permissions are separate. These records contain names and classification only.

License copies for the three external growing datasets are retained in `config/agriculture/public-catalog-licenses/`. No bulk images were imported: existing 19 attributed offline photographs remain available, but publicly viewable photographs are not automatically reusable.

## Other public resources investigated

- [World Flora Online](https://www.worldfloraonline.org/downloadData): CC0 taxonomy downloads are a future expansion option; not imported in this snapshot. Names alone do not add growing dates.
- [GBIF](https://techdocs.gbif.org/en/data-use/download-formats) and Catalogue of Life: useful taxonomy/occurrence resources, with dataset-specific reuse terms; not imported as agronomic advice.
- [SARE Managing Cover Crops Profitably](https://www.sare.org/resources/managing-cover-crops-profitably-3rd-edition/): linked species and termination guidance; book text is not bulk-republished here.
- [Plants For A Future](https://pfaf.org/user/cmspage.aspx?pageid=136): public pages and downloadable editions have differing reuse conditions; no bulk content imported without resolving the applicable edition's terms.
- [Permapeople API](https://permapeople.org/knowledgebase/api-docs/): access and use terms require further review; no account, credentials, or runtime connection added.

## Implementation and reproducibility

`scripts/import-public-plant-catalog.py` reads locally downloaded, pinned snapshots. Provide `openplantdb.json`, `openfarm.json`, `varieties.csv`, `usda-checklist.csv`, and `openplantdb-LICENSE`, `openfarm-LICENSE`, `varieties-LICENSE` in one input directory:

```powershell
python scripts/import-public-plant-catalog.py --input-dir <snapshot-directory>
```

Raw SHA-256 mismatches fail the import. Updating upstream data requires explicit snapshot/version review. No downloaded program is executed. UUIDs derive from source plus original record identity. The generated growing JSON is about 34 MB and taxonomy JSON about 8 MB; separate local chunks load only when their collection is opened, with cached results and 24 visible search results per page. There is no external catalog fetch or farm-data transmission.

Using a reference saves its source ID, record ID, version, license, URL, category, and reference UUID on the custom plant. Reusing the same reference preserves existing user edits. Imported cover crops create cover-crop placements. Existing planting and supplier revision snapshots remain intact. No database schema migration is needed for the optional reference metadata.

## Validation

- Production, local demo, and hosted-demo builds pass. The network-boundary check and full suite pass: 187 files, 603 tests. After the test import correction, the 19 focused plant tests pass again.
- Unit coverage exercises date anchors, sowing versus transplant maturity, unknowns, invalid dates, leap-year boundaries, frost warnings, repeat imports, source preservation, all imported identities/ranges/counts, and USDA synonym consolidation.
- Four focused browser journeys pass, with five intentional composition skips. Browser coverage exercises growing and taxonomy search, cover-crop frost/germination dates, using a reference, supplier entry and reload persistence, phone overflow, and local catalog loading in both demo compositions.
- Catalog data, source status, and images remain distinct from reviewed scheduling authority. Further work should prioritize regional review of commonly used plants, cultivar-specific omissions, cover-crop termination rules, and individually licensed photography.
