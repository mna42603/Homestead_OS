# Living Atlas

Property-independent private digital twin. Development branch: `living-atlas`. Main is unchanged. Do not publicly deploy private property data. The current source no longer includes a default real parcel; older commits still contain the original private prototype details.

## Run locally

From this directory run `python -m http.server 8080`, then open http://localhost:8080/. Internet is required for live US GIS and CDN dependencies. Use private HTTPS for phone GPS. The synthetic illustrated demo is at http://localhost:8080/#sample.

## Property setup

Enter a property name. Import a WGS84 RFC 7946 GeoJSON Polygon (geometry, Feature or single-feature FeatureCollection) or enter a Benton County, Arkansas parcel ID in county mode. Import works across northern UTM zones with USGS elevation/USDA imagery coverage. The current release does not support international imagery providers, address search, drawing boundaries, MultiPolygon, or multi-property management UI. Imported boundaries must be valid, non-self-intersecting polygons; the importer checks format, closure, coordinate bounds and area, not full topology. No boundary is invented. The same exact boundary coordinates restore the same local asset storage key; changing geometry produces a different key. Existing Benton County parcel edits retain their previous keys and NAD83 zone 15 projection. County building outlines are only queried in county mode.

## Product direction and release gates

One geographic model, six presentations: realistic aerial/3D, Tron, high-tech, East Asian ink-wash, Ancient Greek and Middle-earth parchment. Illustrative layers are not field verified. Imported boundary accuracy depends on the supplied data. No invented fallback terrain. Verify actual GIS service availability, alignment, desktop/mobile rendering and GPS on devices before release. Map extents are sent to GIS providers; browser storage is local and is not a backup. Export field assets before clearing it.

Next: property picker, address search and boundary drawing; GIS provenance and offline capture; refinement of hand-illustrated cartography; private synchronization and Homestead OS integration.
