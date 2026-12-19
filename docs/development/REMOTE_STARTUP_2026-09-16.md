# Remote startup improvement — September 16, 2026

Scope: owner-reported slow phone/tablet and second-PC access to the home host. Bounded performance follow-up to live workflow acceptance (#59), applying #132 performance guidance. This is a local test build, not a published replacement package or completed physical-device acceptance.

## Behavior

- A small sign-in entry renders before module UI. Plain HTML provides an immediate opening status while JavaScript transfers.
- The main application code begins warming 750 ms after rendering sign-in. Loading that module does not mount the application or start authenticated data loading/migration.
- Successful ordinary sign-in opens Tasks; intentional deep links are retained. First-owner creation opens setup.
- Account switches still clear the old rendered view and reload the JS context. No previous account records are used to make startup appear faster.
- After authentication, context/identity/settings/Tasks/Calendar/scheduling reads finish before lower-priority owners, including Accounting. Reads run in batches of at most four; each batch settles before a failed startup can retry. Migration ordering is unchanged.
- The application still waits for its permitted record sets before enabling record-dependent controls. This avoids treating an unloaded repository as empty or writing generated defaults over real records. This change does not claim fully interactive partial-data startup.
- Garden, Livestock, animal profile/sales, Property/expenses, Inventory, Homeschool, weather history, and setup screens load on navigation. Tasks and Calendar remain in the prepared application shell. Page loading retains navigation; a failed page load has a reload action. Large plant reference catalogs remain on demand.

## Evidence

Earlier production entry JavaScript was 2,080,785 bytes. New initial transfer graph (JavaScript plus startup CSS) is 230,619 bytes; the new main JS is approximately 228 KB. This is about an 89% reduction relative to the earlier JS alone, not a measured 89% reduction in elapsed startup time. The existing full CSS/module UI transfers after the sign-in entry.

The build manifest and `node scripts/check-startup-budget.mjs [output-directory]` verify a maximum 350,000-byte initial graph and reject eager application/module/catalog dependencies. Production, local demo, and hosted-demo builds passed their entry budgets. No deployment occurred.

Full frontend suite: 834 passed, 3 skipped. Final focused startup/account/retry tests: 19 passed, including two subsequently added cases. Production type-check/build, demo builds, network boundary, and diff check passed. Rust unchanged from the preceding 68-test checkpoint. Logs: artifacts/user-qa-startup25-{build,full,focused,demo,hosted}.log and artifacts/user-qa-startup25-budget.json.

Live Chrome: new sign-in at 390 px has no horizontal overflow. Garden/Livestock/Property/catalog module-preload links were absent before sign-in. Owner login retained 14 Tasks; Calendar retained the September 19 11:30 veterinary event. The deferred Property page opened with the saved pump. Sign-out showed only sign-in/recovery. Restricted sign-in landed on Tasks with 14 records and no Property navigation; Calendar rendered the saved event. Actual phone and second-PC latency under their real connection remains unmeasured.

## Still open

Complete full local user-workflow acceptance, attachment-bearing restore, updated Windows packaging, physical device measurements, and broader progressive-record loading if still needed after these measured bundle improvements. No claim that every function has passed hands-on QA.
