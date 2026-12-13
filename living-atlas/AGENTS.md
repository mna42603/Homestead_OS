# Living Atlas (#356)

Start with index.html for markup and script order. Read only the files relevant to your task. Keep artwork in art/ as binary WebP. Avoid printing binary content, Base64, historical HTML or full import diffs into chat. Compare hashes when checking artwork.

These are ordered classic scripts sharing one browser global scope. Keep all files together when previewing the page.

- terrain.js handles parcel loading, terrain, camera and measurement.
- nature.js handles vegetation and water. canopy.js handles proposed tree removals.
- themes.js defines styles. paper.js draws paper textures and links reference art. materials.js applies 3D styles.
- home.js handles buildings. field.js handles GPS and mapped features.
- illustration.js draws style-specific symbols using mapped geometry. Keep reference images confined to the reference dialog. Use visibleCanopy() for shared tree selection.
- atlas.js draws the 2D atlas and handles navigation. atlas.css styles the interface.

Run node living-atlas/check.mjs for a startup smoke test with a simulated DOM. Also check rendering and GIS loading in a browser when available.
