# Issue #326 fast-path workflow audit

Status: active implementation record for the #312 UI program. This document records the minimum truthful path, progressive-disclosure ownership, and deliberate safety exceptions for each enabled workflow. It does not create a second persistence or automation authority.

| Workflow | Minimum truthful path | Context/defaults and optional depth | Safety/authority exception |
| --- | --- | --- | --- |
| Task | title; existing category/priority/date defaults remain visible | planning, recurrence, assignment, assets, checklist, and notes are in `More planning options` | verification, recurrence, and manager notes remain explicit |
| Calendar event | title and start date | existing event form keeps reminder, sharing, recurrence, and advanced range options behind `More planning options` | date/range validation remains owned by event repository |
| Overview quick entry | concise task title | current date and default task context are applied by existing task service | #317 owns unified Task-or-Event quick create |
| Garden growing area | category, environment, name, required shape/dimensions | description, parent area, and tags are now `Add details`; conditions remain typed by selected environment | required physical facts cannot be guessed |
| Garden plans/recommendations | select an area and accept a reviewed plan | guidance, alternatives, provenance, and history are disclosed | acceptance remains explicit; no crop facts are invented |
| Livestock individual | name and species | breed, purposes, and first-care setup are now `Add details` | health, identity, count, and care facts remain user-entered |
| Livestock groups/care/health/production | workflow-specific factual minimum | route panels reuse current subject and selected context | health treatments, counts, and future changes remain reviewed/audited |
| Property asset | category default, asset type, name | location, ownership, lifecycle, acquisition, and typed attributes are now `Add details` | financial/lifecycle facts remain optional and never invented |
| Property receipt/expense | source plus reviewed vendor/date/total/allocation | OCR proposes existing values; duplicate and allocation tools remain available | financial acknowledgement and allocation review remain mandatory |
| Weather | configured provider minimum | provider-specific fields stay in provider configuration | credentials and forecast facts are not inferred |
| Documents | choose source/link and required metadata | existing source-specific detail remains local to document owner | original-file and link integrity remain explicit |
| Accounts | role, display name, username, temporary password | profile details are already an optional disclosure | permissions remain explicit and authorized |
| Backup/restore | selected safe operation and required confirmation | routine configuration remains in settings | restore/destructive consequences cannot be fast-tracked |
| Setup/settings/search/notifications/feedback | current section/action | route state and capability authority prefill available context | unavailable/unauthorized paths remain explanatory rather than fabricated |

## Measured changes in this increment

- Property asset creation: 7 visible fields plus type-specific fields → category default, type, and name; all remaining detail is preserved behind one closed disclosure.
- Livestock individual creation: 6+ visible factual/care controls → name and species; breed, purposes, and first-care options are preserved behind one closed disclosure.
- Garden growing-area creation: descriptive organization fields no longer compete with required physical measurements; description, parent, and tags are preserved behind one closed disclosure.

## Evidence

- Source contracts: `gardenFastPath.contract.test.js`, `livestockPage.contract.test.js`, and `PropertyPage.test.tsx`.
- Live local-demo checks at 390x844: Property asset form has two required controls and a closed optional section with no dialog overflow; Garden quick-create opens without overflow. Livestock’s demo fixture has no configured species, so its creation action is correctly disabled rather than bypassing setup.
- The full gate after this increment passed: 163 frontend files / 515 tests, typecheck, production/demo/hosted-demo builds, network-boundary check, `cargo fmt --check`, 45 Rust tests, and `git diff --check`.

## Demo impact

Demo updated: the same shared source components and disclosures are compiled by production, local demo, and hosted-demo builds; no demo-only workflow behavior was added.