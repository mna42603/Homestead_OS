# Haven Creek Living Atlas

Private property digital twin, imported from the V9 standalone prototype. Development branch: `living-atlas`. The existing Homestead OS main branch is unchanged. Do not publicly deploy this prototype: it contains the farm parcel reference and is intended to store infrastructure locations.

## Run locally

Open `index.html` in a browser or serve this directory from a local static server (e.g. `python -m http.server 8080`). Internet access is required for GIS and CDN dependencies. Phone GPS requires a secure context and permission; use private HTTPS for field tests.

## Product direction

One geographic data model with interchangeable presentations: realistic aerial/3D, Tron, high-tech, East Asian ink-wash, Ancient Greek and Middle-earth parchment. Parchment must feel like a hand-illustrated atlas, not tinted satellite imagery. Extend landscape beyond the parcel; preserve true coordinates across styles. Never present concept artwork as verified geography.

## Baseline and release gates

- V9 includes expanded surrounding landscape, property/area views, vegetation, creek animation, house placement and GPS/GeoJSON workflows.
- Live county parcel, USGS elevation, imagery and creek alignment need device verification. No invented fallback geography.
- Verify mobile loading, theme switching, pan/zoom, boundary placement, GPS accuracy display, import/export and persistence.
- Separate geographic data, rendering, asset storage and UI before adding private HTTPS deployment or Homestead OS integration.
- Keep real property and asset data out of public builds and test fixtures. Use synthetic geography for automated tests.

## Near-term roadmap

1. Verify live GIS and mobile rendering against the actual parcel.
2. Refine parchment cartography to match the approved illustrated visual direction, including surrounding scenery.
3. Add precision GPS capture, uncertainty display and offline field workflows.
4. Design private storage/synchronization and integrate with Homestead OS after review.
