# Haven Creek preview and home-node readiness

Tracks #354. Keep the private repository and live household records separate from every preview.

## Appearance

Haven Creek selects the existing Classic font option (Georgia), deep evergreen, ivory, paper, copper and antique gold. The emblem is the transparent 256 × 224 Haven Creek Farm logo bundled in the application. A custom logo wins. Uploads recalculate the palette, so choose the palette after uploading. Other profiles remain unchanged. To revert, select the previous palette and font. The synthetic preview starts on the new palette, with its own local dataset key. Browser storage is not an account or a backup.

## Build from a trusted checkout

On the approved development machine with installed dependencies, run npm run test:haven, npm test, npm run stage:pages and npm run stage:nas. Both staging commands typecheck first and create a fresh directory under .haven-stage. Release candidates use the local demo, disable public directory copying, omit source maps and produce SHA-256 manifests outside site/. An output check tests links, the demo policy, allowed filenames and limited credential patterns. Inspect compiled assets and run the existing secret checks before release. A manifest is not a security review.

## Pages candidate

Only the contents of the pages candidate's site/ belong at the root of the separate homestead-preview Pages publishing branch. Keep the manifest, NAS files, private source and development tree out. The expected base is /homestead-preview/. Confirm the owner approves publication of the compiled code and logo, then configure Pages for the selected branch and root. Check the entry URL, favicon, hard refresh and #calendar in a fresh browser profile. Confirm the preview disclosure, fictional records, local reset and no live API calls. Noindex is not access control. Different repositories on the same github.io host share an origin. Use a separate trusted origin or separate browser profile for testing when other apps store private data. For invitation-only access use the existing protected demo gateway instead. Roll back by restoring the previous published tree or disabling Pages.

## Synology rehearsal

This is an independent static sample-data rehearsal. It is not an operational NAS host. Before running, confirm available Container Manager support and an approved image version and digest. Copy only the NAS candidate directory with compose.yaml, manifest.json and site/. Validate the relative bind and 127.0.0.1:4180 port with docker compose config. Check the port is free. Start the preview project only after host authorization. Test the disclosure and #calendar locally on the NAS through an authorized private connection. Verify there is no external listener and no production volume. A remote browser's localhost points to that browser's device. Use an approved private tunnel or authenticated private HTTPS proxy. Do not add router port forwarding. Remove only the preview project with docker compose down to roll back.

## Operational installation remains gated

Follow [ADR-0001](architecture/ADR-0001-runtime-topology.md). The Rust service binds IPv4 loopback. Current browser-local modules are not a shared data service. Do not share a SQLite file, point the public demo at a private API or run simultaneous authoritative hosts.

1. Verify CPU architecture, storage location, supported host runtime, restore capacity and private HTTPS endpoint. Identify the existing authority and browser-local records separately.
2. Complete the supported home-node service package with durable local storage and protected secrets. Enforce session authorization, household membership, role scope and revocation. Keep display permissions narrower than interactive users.
3. Rehearse on synthetic records. Test two users, denied access, restart, conflicting edits, offline recovery and an independent backup restore. Compare counts and attachment hashes. Check that all needed modules read from one authority.
4. Only after owner approval and verified recovery, freeze writes, export the previous authority, transfer once and verify a single writer. For rollback, stop new writes, reconcile any changes since cutover and restore the verified previous authority before reopening access.
