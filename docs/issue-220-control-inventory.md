# Issue #220 control inventory and shared contract

Status: in progress. This inventory records the cumulative branch after the initial shared-control and touch-target migration.

## Shared contract adopted

- Source: `src/controlSystem.ts` and global token rules in `src/styles.css`.
- Roles: primary, secondary, neutral, destructive, link, and icon.
- Sizes: standard 44px, compact 38px, and touch 44px.
- Native text, number, date/time, select, and textarea controls retain native behavior while sharing border, radius, padding, focus, disabled, and invalid treatments.
- Existing `.primary` and `.danger` classes map to the same tokenized primary/destructive roles during incremental migration.

## Route inventory

| Route / component | Controls observed | Shared contract disposition |
| --- | --- | --- |
| Global shell and Overview (`App.tsx`, `styles.css`) | Search, navigation, composer, icon actions | Global focus/disabled and legacy primary mapping active; shell icon/control exceptions remain for route sweep. |
| Onboarding (`OnboardingPage.tsx`) | Step navigation, text/select/file fields, module cards, setup actions | Explicit neutral/secondary/primary role classes adopted; native form validation/error association preserved. |
| Global and scoped Settings (`SettingsWorkflows.tsx`) | Checkboxes, select, readiness row/actions, Save/Complete | Explicit link/secondary/primary role classes adopted; one primary completion action per opened scoped section. |
| Tasks (`TodoPage.tsx`) | Filters, selects, checkboxes, row actions, modal form | Global form contract active; filter controls raised to 44px. Destructive/edit-row role migration remains. |
| Calendar (`CalendarPage.tsx`) | Filters, calendar navigation, actionable schedule rows, event form | Global form contract active; toolbar and schedule rows raised to 44px. Modal action role migration remains. |
| Garden (`GardenPage.tsx`, Garden CSS) | Cards, modal forms, map/location controls, help triggers | Global form contract active; help trigger and location controls raised to 44px. Detailed choice-card audit remains. |
| Livestock (`LivestockPage.tsx`, subflows) | Records, forms, dialogs, field-work actions | Global contract active; remaining module-specific form/action audit pending. |
| Property and equipment (`AssetWorkspace.tsx`, land views) | Asset editor, selects, lifecycle actions | Global form contract active; destructive lifecycle action audit pending. |
| Backup and restore (`BackupSettings.tsx`, `RestorePanel.tsx`, operations) | Text/password/select fields, destructive recovery actions | Global form contract active; backup-panel action targets raised to 44px. Recovery-state role audit pending. |
| Users and access (`UserAccountsPage.tsx`) | Role options, account form, destructive/deactivate controls | Global form contract active; role option and icon-action review pending. |
| Weather and map (`WeatherSettings.tsx`, `LandMapPage.tsx`) | Selects, switches, map actions | Global field/focus contract active; switch and map-action audit pending. |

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

## Remaining #220 work

1. Complete semantic role migration for remaining destructive, neutral, and icon-only actions.
2. Audit representative modules for duplicate primary actions, loading protection, validation association, and accessible names.
3. Run the full responsive/accessibility matrix with the strongest available browser or DOM evidence.
4. Record before/after evidence and exact final validation before transitioning to #218.