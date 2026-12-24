# Shared household displays and connected apps

**Proposed post-v1 build plan** · [Delivery tracker](https://github.com/mna42603/Homestead_OS/issues/358) · [Display epic](https://github.com/mna42603/Homestead_OS/issues/115) · [Haven Core](haven-core-platform.md)

A family can start with Kitchen, enable Calendar later and see tonight's meal on a wall calendar. From a TV remote, a viewer can inspect an approved camera and return to the same day. Retiring the display ends access without changing recipes, artwork, events or recordings.

This extension belongs to [deferred intake](https://github.com/mna42603/Homestead_OS/issues/159). Commercial v1, Kitchen RC1, the recorder MVP and the artwork release gates keep their existing scope. No deployment, backend, paid service or release is authorized. Treat hardware support as unverified until device testing passes.

## Build order

Issue numbers in this table refer to Homestead OS. Work in small changes after promotion. Use synthetic accounts and content on every public path.

| Work | Prerequisite | Deliverable and exit criterion |
| --- | --- | --- |
| [Contracts](https://github.com/mna42603/Homestead_OS/issues/359) | Coordinate #116 and #343–#348 | Versioned app, session, return state, appearance and panel examples. Two independent readers accept compatible examples and reject unauthorized, expired and incompatible inputs. |
| [Web shell](https://github.com/mna42603/Homestead_OS/issues/360) | #117 dashboard and contract fixtures | Reuse the #114 demo isolation rules. Navigate day → meal → day and grid → camera → grid with only keys. Test wall touch and pointer on the same routes. |
| Trust and recovery | Existing display and platform stories in their own order | Keep #119 enrollment → #120 attributed input → #121 outage recovery. Separately prove #349 Homestead → #350 Camera Commander. The TV is a downstream client. |
| [Connected launcher](https://github.com/mna42603/Homestead_OS/issues/361) | Previous work passes and both endpoints approve the same contract | Use two isolated households, two personal sessions and one restricted display. Validate linking, switch, logout, theme round trip and revocation. |
| Optional panels | Each source passes its own privacy and service gates | Start with the meal. Introduce cameras and artwork independently. Test each opt-out and a single-app installation. |
| [Device acceptance](https://github.com/mna42603/Homestead_OS/issues/122) | Applicable integrations and #351 pass | Record physical results, limitations, rollback and owner disposition per surface. Keep an untested TV disabled even when desktop passes. |

## Ownership

- Haven Core supplies trust, stable IDs, grants, connectivity, sync and audit. Keep identity usable independently of the full Homestead interface. A network address grants no permission.
- Homestead owns the launcher, household settings, display profiles and access management. Calendar and Tasks retain their own records.
- [Kitchen access](https://github.com/mna42603/haven-creek-kitchen/issues/137) and the [meal panel](https://github.com/mna42603/haven-creek-kitchen/issues/138) expose an approved meal and allowed recipe link. Keep plans, lists, scan sources, drafts, contributor history and support diagnostics private.
- Vision filters the camera catalog and renders authorized views. Source credentials, recording, storage and camera policy stay in Vision. No recorder administration on the display.
- The artwork app supplies only individually approved, metadata-free renditions for an enrolled display. Keep originals, child identities, caregiver permissions and deletion policy with the source. Favorite and display consent are independent.
- One responsive web display serves browsers, wall panels and TVs. Native apps translate the same contracts into their own controls. No direct access to another app's database, files or session store.

## First connected test

1. Start with an unlinked Kitchen account and an existing meal. Verify control before linking a local member to a stable household. Confirm a second household with an identically named member remains separate. Support unlink without losing the original records.
2. Offer Calendar independently in **My apps** when eligible. Grant read access separately from editing and other farm modules. Filter linked records, counts, search and notification details before delivery.
3. On the same trusted personal device expect zero extra PIN prompts during valid ordinary switches. Use approved issuer flows, registered destinations, audience-bound one-use exchanges and separate app sessions. Keep PINs, reusable tokens, cookies and private data out of launch URLs. An impersonated session cannot grant household access.
4. Return to the same day and tile. Scope an opaque resume reference to member, household, device, app instance and view. Check current access before restoring. Reject arbitrary destinations, stale references and restored privileges. Avoid tracking foreground activity across apps.
5. Enroll a wall display with its own read-only grant. An enrolling adult's personal privileges stay on the personal device. Attributed actions follow #120. Require explicit elevation for sensitive actions.
6. Revoke the display, disable Calendar for one member and then sign that member out. Verify the effects separately. Repeat during a connection loss, suspension and restart. A late request or history entry cannot restore private content.

## Contract checks

Distinguish offered, enabled, authorized, available and compatible modules. Bind grants to issuer, audience, real actor, effective subject, household, device, scope, revision and expiry. Reject replay and cross-household requests. Document maximum residual access during an outage. Each panel declares source, scope, version, observed time, expiry, cache policy and removal behavior. Label permitted offline summaries as stale. Clear sensitive views, pending callbacks and media on disconnect, expiry, backgrounding or revocation.

Allow an authorized editor in any participating app to update the household palette, type scale, approved local fonts, logo slot, spacing and focus styles. Reuse #354. Validate against the current revision, publish the change once and have clients refresh. Ignore duplicate and older events. Resolve competing edits explicitly. Verify a change from Kitchen and another from a native app, reconnect and rollback as a new revision. Reject executable styles and remote assets. Preserve app accents, contrast, text scaling, reduced motion, local layout and a standalone fallback.

## Device and media plan

- Select compact, desktop, wall or TV layout from viewport, input and viewing preference. Provide Auto and a saved device override. A desktop and TV may report the same width.
- Test touch portrait and landscape, pointer, keyboard and five-way remote. Define focus recovery when a tile disappears. OK opens a grid then a feed. Left and right select allowed neighbors. Back returns to grid, previous dashboard focus and finally host exit.
- Start with a timestamped synthetic four-camera mosaic and four individual clips. Maintain one active player and release old sources. Filter camera access before composing live mosaics. Clear stale frames and names. Shed preview load before affecting capture. Defer larger grids until measured.
- Require adult approval per artwork and display. Preview the actual image because a drawing can contain a name. On removal, expiry or disconnect clear the rendition and show neutral ambient content.
- Test configurable pilot timings. Close camera viewing after 90 seconds of inactivity. At 3, 6 and 10 minutes of total idle time show approved ambient content, then a dim clock, then black. Consume the first wake input, discard elevation and recheck access. Preserve built-in panel protections. Blanking leaves power management to the TV.
- Try a browser first. Consider a thin webOS package only for a demonstrated gap in launch, controls, playback or lifecycle. Reuse the web build. Validate sustainable installation, updates and removal before production. Developer mode is for evaluation only.

## Release evidence

Follow [AGENTS.md](../../AGENTS.md) and the [CI policy](../development/SELF_HOSTED_CI.md) for relevant builds and tests. Record pass, fail or untested separately for each row.

| Check | Required evidence |
| --- | --- |
| Browser and wall | Phone and wall rotations, desktop, 720p, 1080p and 4K viewports, zoom, long labels, contrast, input switching and safe margins. No unintended full-screen scroll or private service calls from the demo. |
| Physical TV | Start with an LG G4 class 65-inch webOS TV 24 and 1080p UI at couch distance. Check the real remote, pointer, playback timestamps, app switching, idle, wake, cold restart and reconnect. |
| Security and load | Agree on limits before trials. Measure first frame, switching, frame age, revoke-to-blank time, CPU, memory, bandwidth and recording continuity against baseline. A missing recording or unauthorized frame blocks the affected adapter. |
| Rollback | Disable each adapter independently, revoke one display and confirm standalone sign-in, meal planning, artwork and recording still work. Remove cached derivatives. Preserve originals and owner-managed retention. |

Attach commit, synthetic dataset, device family, OS/browser version, viewport, inputs, measured results, owner decision and unresolved gaps. Keep credentials, serials, private addresses, images and household data out of public evidence.
