# Demo Phase 3: enriched invited-tester feedback

Issue #111 adds an explicit, preview-before-send feedback path to the protected
browser-local demo. It does not publish GitHub issues, create production records,
or upload the tester's Homestead OS data.

## Experience and accessibility

The persistent **Send feedback** action is available on every registered demo page.
A tester can identify the affected part of the interface in either of two ways:

- point, touch, and select a highlighted registered target without activating it; or
- use the structured target list with Tab, Arrow Up/Down, Home, End, Enter, and Escape.

Dialogs trap focus, restore focus on close, support Escape, and use plain-language
target labels. The selected target remains visible and changeable. A page-root target
is the reliable fallback when a more specific target is unavailable, including inside
drawers, dialogs, compact layouts, or unfinished screens.

## Consent and privacy boundary

Before composing feedback, the tester sees what is and is not attached. Before
submission, the tester previews the complete package and checks an explicit
confirmation box. The package is a versioned allowlist containing:

- stable page, module, capability, target, and synthetic demo-record identifiers;
- the tester's goal, expected result, actual result, category, severity, optional
  comment, and reply details they explicitly typed;
- privacy-safe runtime context: application/demo/build/schema/seed versions,
  browser and operating-system family/version, device class, viewport, touch,
  locale/time zone, accessibility/display preferences, connectivity, and approximate
  storage availability;
- one optional image that the tester explicitly selected and previewed.

Images are restricted to PNG/JPEG/WebP, resized to at most 1600 pixels, re-encoded in
the browser to remove metadata, and limited to 1 MB after processing.

The system never automatically attaches passwords, cookies, access tokens,
authorization headers, environment variables, full localStorage or IndexedDB,
form values, navigation history, clipboard, camera, microphone, location, or
unrelated tasks, animals, receipts, profiles, and other browser-local records.

## Data flow and network isolation

```text
Browser-local demo records (stay in tester browser)
             |
             | explicit preview + confirmation only
             v
POST /__demo/feedback on the protected same origin
             |
             v
NAS demo gateway allowlist + size/rate validation
             |
             v
/data/feedback/YYYY-MM/FB-....json (owner-controlled inbox)
```

The hosted runtime permits only `/__demo/access/session` and `/__demo/feedback`.
Local preview mode performs no feedback network call and offers a JSON download.
Hosted failures and rate limits also preserve a local-download fallback. Production
APIs, SQLite, synchronization, backups, external providers, licensing, updates,
communications, payments, and equipment controls remain blocked.

The intake stores the safe tester access ID and alias supplied by the protected
session, but not the tester email, source IP, Cloudflare assertion, cookies, or access
token. Requests are limited to 1.5 MB and five attempts per tester in ten minutes.

## Owner operations and retention

The feedback inbox is separate from access state, browser-local demo records, and
production Homestead OS data. Owner commands are:

```sh
docker compose run --rm gateway node feedback-admin.mjs list
docker compose run --rm gateway node feedback-admin.mjs export --to /data/feedback-export
docker compose run --rm gateway node feedback-admin.mjs delete --id FB-YYYYMMDD-XXXXXXXXXX
docker compose run --rm gateway node feedback-admin.mjs purge-before --date 2026-10-01T00:00:00Z
```

Review and export during each testing round, delete reports no longer needed, and
run `purge-before` at the close of the agreed retention window. Export destinations
must remain owner-controlled and permission-restricted. Deleting a report removes
the JSON and any embedded selected image together. Cloudflare log retention remains
the provider policy documented in the provider disclosure.

## Demo Parity Check

- The existing production component tree and domain repositories remain authoritative;
  the feedback overlay is mounted only by `DemoExperience`.
- Browser-local operational storage, synthetic seed, reset, export, acknowledgement,
  route behavior, and unsupported conversion behavior remain unchanged.
- Stable targets are accepted only when declared in the capability registry for the
  current route or shell. Every registered route provides a page-root fallback.
- Feedback is the only new hosted write and is an isolated, versioned, owner-controlled
  repository. It is not a new application data authority.
- The same disclosure and explicit confirmation apply on desktop and mobile layouts.
- Local demo network isolation remains total. Hosted isolation adds exactly one
  same-origin path; all production and external transports remain blocked.
- Existing unavailable integrations remain unavailable and are represented by
  registered explanatory targets.
- Unit and integration tests cover target registration, keyboard/pointer non-activation,
  context allowlisting, local fallback, same-origin submission, repository validation,
  authenticated intake, size/rate limits, and secret/operational-record exclusion.
- #112 GitHub issue publishing and automation are intentionally not implemented.

Known deployment acceptance work: exercise the protected origin on real desktop and
mobile browsers, verify screenshot preparation in each supported browser, submit a
report, record its feedback ID, test a tunnel outage/download fallback, and run the
owner list/export/delete/retention commands against the NAS volume.
