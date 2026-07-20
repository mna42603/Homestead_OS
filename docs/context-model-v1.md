# V1 installation, household, farm, and property context decision

Issue: #95. Decision date: 2026-07-20.

## Product decision

Version one supports one active farm context per installation. The user interface does not imply that multiple farms can be switched freely. The authority model is multi-context-ready, however: installation, household, farm, property, membership, and active selection are separate records with stable opaque IDs. The literal values `local`, `demo`, names, addresses, and device labels are never identities.

This boundary keeps V1 operable without creating an ambiguous single `local` owner. A later multi-farm release may enable another active farm only after identity, licensing, backup, sync, transfer, and authorization policies support it.

## Meaning of each identity

- Installation: one installed server/database and its enrolled devices. Installation settings, encryption/storage configuration, licensing, migrations, and device enrollment belong here.
- Household: the social/administrative group associated with an installation. It is not a property or business.
- Farm context: the primary ownership and isolation boundary for operational and business records. “Homestead” is a display term for this entity.
- Property: a physical parcel or managed site within a farm context. A farm may eventually contain multiple properties.
- Membership: a participant’s context-specific roles and active/archive state. An account does not gain access merely by existing on the installation.

## V1 authorization and active-context rules

1. Every farm-owned query supplies or derives one active stable farm-context ID.
2. Repositories filter by that ID. A record with another ID is not returned, mutated, deduplicated against, or deleted.
3. A user must have an active membership for the requested farm. Owner, manager, member, worker, advisor, veterinarian, educator, contractor, and administrator are membership roles, not global account identity.
4. Cross-context references are rejected by default. IDs matching by coincidence do not authorize a relationship.
5. V1 selection may reselect the current active farm but rejects activation of a second farm.
6. Archive blocks selection and new writes but preserves records. Permanent deletion is not a context lifecycle operation.

## Ownership matrix

| Authority | Owner |
| --- | --- |
| database/storage path, installation secrets, enrolled devices, global migration state | installation |
| household name and household membership administration | household |
| Tasks, Calendar, schedules, participants-in-role, module settings, animals, gardens, assets, customers, finances, documents, audit, search index, reports, backup/sync partitions | farm context |
| land features, mapped locations, buildings, fields, parcels, address/acreage | property plus farm context |
| account credentials and sessions | installation; access to farm data still requires membership |
| display names, farm name, property address, tag numbers | mutable attributes only |

## Migration contract

- SQLite migration `0004_context_authority.sql` creates one installation, household, farm, property, and active selection with generated stable IDs. Existing users receive one membership based on their current role. Existing module settings are copied into a farm-scoped table without changing their values.
- Browser migration creates and persists the context registry first, parses every allowlisted record collection before writing any of them, then replaces only implicit/missing or literal `local` ownership. Already explicit foreign IDs are preserved and remain hidden from the active repository.
- The browser allowlist covers Tasks, Calendar events, schedules, assets, expenses, land features, growing areas, and integrated Garden records. Running it again is byte-stable and does not duplicate records.
- A corrupt registry or malformed target stops startup with a recovery message. The original value is not deleted or replaced.
- Demo data remains inside the existing isolated demo adapter. Its records receive the demo installation’s explicit farm context when the same migration runs.

## Archive, sale, transfer, split, merge, export

- V1 supports archive and context-scoped export. Archive is reversible and preserves all references/history.
- Sale or transfer requires a future explicit export/import workflow that rekeys memberships and installation-level secrets while preserving farm-owned record IDs and provenance.
- Split and merge are not supported in V1. They must never be simulated by renaming a context or changing IDs in place.
- Backups, exports, search, reports, and sync must declare their installation and farm-context IDs. Restore must reject or explicitly remap a collision; silent combination is prohibited.

## Integration boundary for following epics

- #28 must bind authenticated users to `context_memberships` and derive authorization from the active farm, not the global account role alone.
- #16 must separate installation settings from farm-scoped module/settings values.
- #91 must require a farm-context foreign key and leading context predicate/index for every new farm-owned table/API.
- #51/#52 must partition backup and sync manifests by stable context and prevent partial cross-context restore.
- Search, audit, reporting, and licensing must carry the same context envelope; they may not infer ownership from source names.
