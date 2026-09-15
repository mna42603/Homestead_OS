# Plant library and planting source history

This owner-requested Garden follow-up extends the catalog and planting work in #22 and #21, using the provenance principles in #134. Existing branches and open PRs were inspected before implementation. It does not claim completion of the broader knowledge-platform epic.

## User workflow

Open Garden → Plant library. Plants shows the 19 existing catalog plants with offline photographs, growing and harvest notes, problems to watch, planning traits, and source/credit links. Search by name or scientific name. Add your own plant records a farm-owned plant, cultivar, lifecycle, and growing notes; edits append a revision. Custom plants can be recorded manually without inventing automatic timing or suitability guidance.

Record a planting against an existing growing-area ID and date. Existing accepted-plan placements also appear in My plantings. Enter the supplier (including a nursery, neighbor, or saved-seed source), planting material, cultivar, product/rootstock reference, lot, acquisition date, and source notes. Subsequent edits require a reason and append a source revision. Each revision snapshots the plant name/version, quantity, growing area, and planting date. A later source change never relabels an earlier harvest or issue.

Results support harvest weight or count, non-overlapping germination samples (number germinated and number tested), and observed issues. A mistaken result can be voided with a reason and replaced; the original remains visible. Issue notes are observations, not automatic diagnoses or claims that a supplier caused a problem.

Compare suppliers groups evidence by crop, cultivar, supplier identity, year, area, material, source revision, lot, and product/rootstock. It shows sample counts, harvest totals, weight per originally planted unit, pooled germination, and reported issues. Pounds convert to kilograms; counts are separate. Missing measurements remain unknown, while an explicitly recorded zero counts as measured. Results are to date, including unfinished plantings. Different tree ages, planting seasons, care, and weather remain possible confounders; the app does not invent a best-provider ranking.

## Content and images

- Care reference version: `2026.09.09.1`, reviewed September 9, 2026. Short original editorial summaries link to the corresponding [NC Extension Plant Toolbox](https://plants.ces.ncsu.edu/) species pages; Arkansas users also have the [Arkansas Extension vegetable factsheets](https://www.uaex.uada.edu/yard-garden/vegetables/a-z/publications.aspx).
- Existing numeric planning profiles retain their agriculture dataset version and spacing provenance. This pass presents them and adds current care references; it does not claim that every numeric rule was independently revalidated or that North Carolina guidance is an Arkansas-specific cultivar recommendation.
- `config/agriculture/plant-images.json` records creator, caption, source page, original image URL, explicit license URL, access date, transformation notice, and SHA-256 for each photo. All 19 local WebP files were visually reviewed. Photos use public-domain, CC BY, or CC BY-SA terms; NC/ND images are excluded. The converted images retain their original licenses. UI previews may crop them; attribution and changes are displayed in each profile.
- Blueberry and marigold catalog entries cover multiple species; their photographs/references represent highbush blueberry and French marigold. A photo is not cultivar authentication or a plant-identification guarantee.
- `scripts/collect-plant-reference-images.py` is a manual development tool requiring Pillow. It contacts public species/image pages and never accesses farm data. Review newly fetched identities, licenses, and contact sheet before accepting a future refresh; update the content version. This is not an unattended runtime download process.
- All reference images are bundled; opening the library makes no external provider requests. Source links open only when selected. There is no new cloud service, telemetry, paid provider, or consent bypass.

## Storage and compatibility

The existing `hearthland.garden.records.v1` document remains schema 2 with additive optional `customPlants`, placement `plantNameSnapshot` / `plantVersionSnapshot`, `sourceHistory`, and `results` fields. Old documents load unchanged; ordinary Garden writes preserve the additions. Custom plants participate in existing context migration. Production uses the existing Garden data-platform document authority and journal; demos use the same record functions with existing demo export/reset boundaries. No SQLite migration or separate planting database was added. Returning to an older application build that does not understand these optional fields could discard them on a later Garden write; use a verified backup before any downgrade.

Source operations enforce the active farm and expected source revision. Results store an immutable source-revision ID. Supplier identities are stable local provenance references, not inventory balances or a duplicate vendor purchasing system. No inventory consumption or financial entries are created.

Source-tracked placements cannot be split or merged in this first implementation because copying historical results would double count productivity or lose lot attribution. Existing untracked split/merge behavior remains. Use separate placements for supplier/lot trials. Existing free-text perennial observations are preserved and are not automatically converted into measured harvests or supplier scores.

## Validation

- Full frontend suite: 186 files, 594 tests passed, including external-network boundary checks.
- Production, browser-local demo, and hosted-demo builds passed.
- Focused evidence tests cover legacy compatibility, custom revisions, farm isolation, source snapshots, stale edits, impossible measurements, unit conversion, missing versus zero results, retained corrections, and split/merge protection.
- Browser workflow validation covers adding/editing a custom plant, recording planting/source/harvest, source revision, supplier comparisons, authoritative reload, offline demo additions, and 1024/768/390-pixel layouts. Passed: 3 browser journeys, with 3 intentional composition skips. Reload verification used the existing authoritative API fixture; both demo compositions also passed offline creation.
- Rust was unchanged; existing API persistence is exercised through the established browser fixture, with no writes to the household's live data.

Possible later extensions: reviewed custom numerical profiles for automatic planning, direct Inventory lot links, attachment-backed user photos, explicit season/management cohorts, sap-volume measurements, and automatic supplier ranking only after enough comparable observations exist.
