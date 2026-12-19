# Issue 298 state inventory

This inventory defines the production and demo contract for a user-facing operational state. A state must say what is true, preserve existing records, and offer the smallest safe next action. `OperationalState` is the shared primitive for the new route-level states; existing specialized UI retains the same semantic contract where its workflow needs richer controls.

## Taxonomy

| State | Meaning | Required next step |
| --- | --- | --- |
| Empty | The saved collection has no records in this view. | Create the first record when the viewer may do so; otherwise explain the assignment or access boundary. |
| Filtered | Records exist, but current filters yield zero results. | Clear or broaden the current filters without modifying records. |
| Setup | A required, local setup choice has not been made. | Open the exact setup screen or first-record editor. |
| Restricted | The current participant is not authorized for the record or mutation. | Explain the boundary; never expose restricted facts or a misleading action. |
| Unavailable | A feature or provider is intentionally unavailable, disabled, or not configured. | Open the relevant settings only when that action is available. |
| Offline | The local account or connected-access service cannot be reached. | Preserve safe cached facts, block sensitive mutations, and offer the truthful recovery step or retry. |
| Stale | A last-known result is retained but no longer current. | Label the retained result and its age/reason; do not present it as live data. |
| Loading | A local request is in progress. | Identify the pending subject without presenting an empty collection. |
| Error / recovery | An attempted action did not complete. | Keep entered data when safe, explain the result, and offer retry or correction. |

## Route inventory

| Surface | State distinction and action | Demo impact |
| --- | --- | --- |
| Tasks | Empty active/completed/archived views are distinct from a filtered zero-result view. Managers can create a task; filtered views clear filters without deleting work. | No demo-specific behavior. |
| Calendar | No events and no events matching filters are distinct. Create event and clear filters preserve the current model. | No demo-specific behavior. |
| Garden | No growing area is setup-incomplete and leads to **Add growing area**. Archived filtering leads to **Show archived** instead. | No demo-specific behavior. |
| Property assets | No assets versus filters that hide retained assets are distinct. Authorized managers can add an asset; workers receive no unauthorized create affordance. | No demo-specific behavior. |
| Weather history | No cached forecast is unavailable; no observations is empty. Production points to Weather settings. The demo truthfully explains its browser-local fixture and does not offer a live-provider action. | Demo explanation updated. |
| Backup & recovery | No destination is setup-incomplete and opens the destination editor. No run history is a truthful empty record state. | No demo impact; preview access remains explicitly unavailable where applicable. |
| Household accounts | Loading, account-service offline, and degraded cached-safe service states are identified with `data-state`. Sensitive mutations remain blocked during outages; the retry is explicit. | No demo impact. |
| Global search and blocked modules | Search distinguishes no available destination from a navigation result. Disabled and unauthorized modules show an explanatory safe route state and the authorized settings path. | No demo impact. |
| Setup integrations and demo gates | Preview-only map, weather, external-service, backup, network, and update views use `DemoUnavailable` to explain the blocked integration instead of implying it ran. | Demo explanation updated. |
| Weather card and external providers | Loading, unavailable, offline/stale cached forecast, consent, and provider health are labeled from actual provider state. | Demo explanation updated where fixture data is used. |

## Accessibility and responsive contract

The shared primitive is a named `section`, uses `role=status` (or `role=alert` for errors), keeps controls keyboard reachable, and uses the shared 44 px secondary action sizing at mobile widths. Browser coverage verifies a 390 px production Tasks journey: saved-empty, filtered-zero, Clear filters, no overflow, and no console/page errors.

## Evidence

- `17234c5` — shared primitive and Tasks empty/filtered distinction.
- `b693034` — Garden setup and filtered distinction.
- `a11289a` — Property assets empty/filtered and authorization-safe copy.
- `1ee209f` — Calendar empty/filtered distinction.
- `0eae0f3` — Weather unavailable/empty state with demo truth.
- `645dab9` — Backup setup/history states.
- `ec0efdf` — Account loading/offline/unavailable semantics.
- `a6ddfa3` — production browser state journey.