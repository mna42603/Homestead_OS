# Setup UI review — September 7, 2026

Scope: all eight setup tabs, following the shared UI standards in #312/#324.

The shared setup layout now keeps all navigation labels visible, uses four
columns on desktop and two on smaller screens, and scrolls with the page so
long forms retain usable space. Content widths, heading spacing, card padding,
network guidance, backup form columns, and the Updates button are aligned.
Account sign-in remains a deliberately narrower form. Phone fields use 16px
text and actions retain a minimum 44px target.

Reviewed routes: Homestead profile, Land management, Weather, External services,
Users & access, Backups (including restore, schedules and remote storage),
Network & data, and Updates & support. Live inspection included desktop and
phone views, account sign-in, and lower backup sections. Synthetic browser
fixtures additionally cover first-owner setup without writing household data.

Validation:

- Production, browser-local demo, and hosted-demo builds passed.
- 182 frontend test files / 563 tests passed; network boundary check passed.
- All eight tabs passed label visibility, control sizing, and form containment
  checks at 320x800, 390x844, 768x1024 and 1366x768 in all three modes: 96 route
  and viewport combinations. Hosted demo uses a synthetic access-session fixture.
- 48 synthetic full-page screenshots retained outside the repository under
  `Homestead_OS-reconciliation/2026-09-07/setup-layout-evidence`.
- Seven existing setup-profile screenshot baselines updated after visual review.
- Full browser suite passed: 39 passed, 63 intentional project-specific skips;
  includes account-dialog keyboard/focus checks and setup route/history checks.
- `git diff --check` passed. No Rust code changed for this setup layout review.
- Demo updated: shared navigation and layout apply to both demo compositions;
  unavailable capabilities retain their existing explanations and restrictions.

## Separate map lookup finding

A public-landmark probe returned HTTP 200 from the Census geocoder without an
`Access-Control-Allow-Origin` header. A browser-side call can therefore fail
with the generic “Failed to fetch” message. USGS service metadata returned HTTP
200 with `Access-Control-Allow-Origin: *`; this does not verify a particular
property-image request. No household address was submitted during these probes.

After explicit owner approval, Census lookups now use an authenticated local POST.
The host checks active farm membership and a versioned provider-consent record
saved by an owner or parent through the existing audited data platform. Existing
browser approvals must be confirmed once in External services. The destination
is fixed, redirects are disabled, time and response size are bounded, and errors
omit addresses. No migration was added. The map disclosure now accurately states
that the host forwards the address to Census; USGS receives derived coordinates
and bounds through its separately approved adapter.

Validation: 567 frontend tests, 55 Rust tests, strict Clippy, and production build
passed. An isolated API with synthetic owner data successfully geocoded a public
landmark; missing authentication, missing consent, and revoked consent were
rejected. The household API was rebuilt, restarted, and returned healthy. The
household property image itself has not been loaded during verification.

## Profile control follow-up, September 8

Modules, Farm operations, and Future module interests now use consistent card
padding, 20px checkboxes, aligned text, selected backgrounds, and keyboard focus
outlines. Duplicate selection icons no longer change row height. Groups have
space between them and stay inset from section edges at desktop and phone widths.
All three application builds and the 96 setup route/viewport checks passed.
