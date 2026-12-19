# Issue #220 control inventory and shared contract

Status: validated on the cumulative branch. This inventory records the completed shared-control and touch-target migration.

## Shared contract adopted

- Source: `src/controlSystem.ts` and global token rules in `src/styles.css`.
- Roles: primary, secondary, neutral, destructive, link, and icon.
- Sizes: standard 44px, compact 38px, and touch 44px.
- Native text, number, date/time, select, and textarea controls retain native behavior while sharing border, radius, padding, focus, disabled, and invalid treatments.
- Existing `.primary` and `.danger` classes map to the same tokenized primary/destructive roles during incremental migration.

## Route inventory

| Route / component | Controls observed | Shared contract disposition |
| --- | --- | --- |
| Global shell and Overview (`App.tsx`, `styles.css`) | Search, navigation, composer, icon actions | Shared tokens, focus, disabled, native-field, and legacy primary mapping apply globally. |
| Onboarding (`OnboardingPage.tsx`) | Step navigation, text/select/file fields, module cards, setup actions | Explicit neutral/secondary/primary role classes adopted; native form validation/error association preserved. |
| Global and scoped Settings (`SettingsWorkflows.tsx`) | Checkboxes, select, readiness row/actions, Save/Complete | Explicit link/secondary/primary role classes adopted; one primary completion action per opened scoped section. |
| Tasks (`TodoPage.tsx`) | Filters, selects, checkboxes, row actions, modal form | Explicit primary/destructive/icon modal controls; filter controls raised to 44px. |
| Calendar (`CalendarPage.tsx`) | Filters, calendar navigation, actionable schedule rows, event form | Explicit primary/destructive/icon modal controls; toolbar and schedule rows raised to 44px. |
| Garden (`GardenPage.tsx`, Garden CSS) | Cards, modal forms, map/location controls, help triggers | Explicit primary/secondary/destructive/icon actions; help trigger and location controls raised to 44px. |
| Livestock (`LivestockPage.tsx`, subflows) | Records, forms, dialogs, field-work actions | Explicit primary creation/save and secondary adjustment/cancel actions; global field contract active. |
| Property and equipment (`AssetWorkspace.tsx`, land views) | Asset editor, selects, lifecycle actions | Explicit primary/secondary/destructive/icon asset actions; location actions follow the same roles. |
| Backup and restore (`BackupSettings.tsx`, `RestorePanel.tsx`, operations) | Text/password/select fields, destructive recovery actions | Explicit primary/secondary/destructive recovery and retention actions; backup-panel targets raised to 44px. |
| Users and access (`UserAccountsPage.tsx`) | Role options, account form, destructive/deactivate controls | Explicit primary account actions, destructive deactivate icon, and named icon close action. |
| Weather and map (`WeatherSettings.tsx`, `LandMapPage.tsx`) | Selects, switches, map actions | Explicit primary save and accessible icon key visibility control; global field/focus contract applies to map actions. |

## Corrected module-specific exceptions

- Garden help trigger: 32px to 44px.
- Garden location-control action: 36px to a 44px minimum.
- Tasks and Calendar filters: 38px to 44px.
- Calendar toolbar and schedule items: 44px minimum.
- Backup-panel actions: 44px minimum.

## Deliberate exceptions

- Compact 38px controls remain only where a toolbar/filter must remain dense; primary mobile actions use the 44px standard/touch size.
- Native checkboxes and radios retain native semantics rather than being replaced with visual-only controls.
- Read-only textareas retain the field contract without being forced to an arbitrary fixed height.

## Validation evidence

- `npm test`: 81 files and 376 tests passed.
- `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd run build:demo`, and `npm.cmd run build:demo:hosted` passed.
- `git diff --check` passed for implementation changes.
- Agent browser validation covers desktop and 390px scoped Settings and onboarding paths; both 390px checks had no horizontal overflow. The route coverage above uses TypeScript, DOM-focused tests, browser measurements, and production/demo builds.
