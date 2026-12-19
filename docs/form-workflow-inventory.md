# Form and workflow inventory

This inventory supports the bounded desktop-first UX-quality work in issue #146. It records the current authoritative form surface and the next safe vertical slices; it is not a request to replace module-owned validation or persistence.

| Surface | Authoritative owner | Current desktop pattern | Next bounded quality slice |
| --- | --- | --- | --- |
| Tasks | `TodoPage` / task lifecycle | Required title, concise planning fields, advanced recurrence/assignment/details, protected lifecycle actions | Add explicit interruption/discard recovery characterization before changing task draft behavior. |
| Calendar | `CalendarPage` / event repository | Required title and date, inline range validation, optional sharing/reminders/recurrence | Characterize and improve unsaved edit recovery without changing event authority. |
| Farm assets | `AssetWorkspace` / asset repository | Required identity, technical detail disclosure, lifecycle and ownership sections | Add a consequence preview for materially linked lifecycle changes. |
| Locations | `FarmLocationBrowser` / land model | Inline metadata form with authoritative location mutation | Add required/optional guidance and protected-delete explanation coverage. |
| Users and access | `UserAccountsPage` / account service | Owner bootstrap, sign-in, role-first add-account form, optional profile disclosure | Add recovery characterization for an interrupted account draft while preserving outage safeguards. |
| Backup and restore | `BackupOperationsPanel` / backup client | Explicit confirmed operations and separate restore phases | Complete version/schedule contracts in #153 before expanding UI. |
| Property receipts and accounting | `Property` / accounting authority | OCR proposal, explicit review acknowledgement, allocation editor, duplicate warning | Add field-level validation and interruption characterization for multi-allocation edits. |
| Weather settings | `WeatherSettings` / weather configuration | Provider settings with validation and secret visibility control | Keep provider-specific detail progressive; do not duplicate weather authority. |
| Module readiness | `SettingsWorkflows` / settings registry | Textual readiness overview, resolved/deferred/reopen states, one section at a time | Covered by onboarding settings acceptance; maintain regression coverage. |

## Shared desktop baseline

A new or materially changed entry workflow must identify its primary completion action, mark required versus optional input, keep uncommon detail behind a named disclosure, keep validation beside the field and in a summary when needed, preserve module-owned commands and authorization, and add a focused regression test for the affected behavior. Multi-record, destructive, restore, or financial operations require an explicit consequence preview or confirmation before commit.

The next implementation slices should be selected from the final column one at a time, with the relevant module tests run before the full suite and production build.