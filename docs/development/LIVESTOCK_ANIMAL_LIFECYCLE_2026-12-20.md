# Individual animal edit, status, and removal

Issue #385 adds a way to correct or close an individual animal after intake.

## Behavior

- The animal profile (`#animal-profile`) offers **Edit**, a record-status control, **Remove**, and **Restore** for archived animals.
- Edit can rename the animal and change species, sex, tag/identifier, notes, location, health status (`Healthy` / `Watch`), and record status (`active` / `sold` / `deceased` / `archived`).
- Sold and deceased animals stay on the Livestock list with that status. Archived animals are hidden until **Show archived** is selected.
- Remove opens a confirmation sheet. Archive preserves history. Permanent deletion is available only when the animal has no dependent history, health, breeding, offspring, movement, task, calendar, or linked document records, and only after confirmation. Task and calendar checks use the same repositories as the rest of the UI, including the authoritative data platform. Managers without livestock health permission see a generic **Health records** label instead of clinical kinds.
- Restricted viewers with Livestock view permission can open records and cannot edit, change status, archive, or remove them. Writes still go through the existing `/api/data/transactions` livestock owner checks.

## Compatibility

Existing animal records keep `Healthy` / `Watch` health status. Optional `lifecycleStatus` and `archivedAt` fields are ignored when absent, so older records remain active without a migration.
