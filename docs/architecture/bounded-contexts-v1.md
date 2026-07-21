# Bounded contexts, record ownership, and identity rules v1

- Status: Accepted architecture contract
- Version: 1.0
- Date: 2026-07-20
- Issue: #127
- Depends on: runtime topology ADR-0001 (#126) and context decision #95

## Purpose

This contract assigns exactly one authoritative owner and one context boundary to each major Homestead OS record family. Relational schema, application ports, migrations, permissions, backup, sync, reporting, demo conversion, and domain modules derive their foreign keys and mutation rules from this document.

The authoritative service from ADR-0001 enforces these boundaries. A UI module, browser store, search index, export, demo fixture, provider response, or cached projection never becomes a second authority.

## Bounded-context map

~~~mermaid
flowchart TD
  Installation["Installation\nservice, storage, license, devices"]
  Household["Household\nsocial and administrative group"]
  Farm["Farm / Homestead\nprimary authorization and data-isolation boundary"]
  Business["Business\noptional farm-owned operating/legal subcontext"]
  Property["Property\nphysical parcel or managed site"]
  Account["Account and credential\ninstallation identity"]
  Participant["Participant\nfarm identity"]
  Device["Device and client enrollment\ninstallation trust"]
  Shared["Shared application authorities\nTasks, Calendar, Identity, Locations, Documents, Inventory, Audit"]
  Domain["Domain aggregates\nGarden, Livestock, Property, Business, Homeschool"]

  Installation --> Household
  Household --> Farm
  Farm --> Business
  Farm --> Property
  Installation --> Account
  Installation --> Device
  Account -. optional link .-> Participant
  Farm --> Participant
  Farm --> Shared
  Farm --> Domain
  Property -. scoped references .-> Shared
  Business -. scoped references .-> Shared
  Domain -->|stable IDs only| Shared
~~~

### Context meanings

| Context | Meaning and boundary | Parent | V1 cardinality and rule |
|---|---|---|---|
| Installation | One authoritative service/database and its storage, cryptographic, migration, licensing, update, and device-enrollment state | None | One active installation per database |
| Household | Social and administrative group; not a parcel, company, credential, or data-isolation shortcut | Installation | One initial household; stable ID remains ready for later policy |
| Farm / homestead | Primary operational authorization, backup, export, reporting, search, and future sync partition | Household | One active farm in V1; every farm-owned table carries `farm_context_id` |
| Business | Optional legal or operating entity used for customers, accounting, tax, and reporting views | Farm | Zero or more; never a replacement for `farm_context_id` |
| Property | Physical parcel or managed site | Farm | One or more; subordinate scope, never inferred from address or coordinates |
| Participant | A person or service participant acting within a farm, whether or not it has a login | Farm | Stable identity; mutable name, color, role labels, and profile fields |
| Account | Credentialed principal that can authenticate to an installation | Installation | May link to at most one participant per farm; existence grants no farm access |
| Membership | Account/participant authorization relationship and roles for one farm | Farm plus participant/account references | One active membership per participant/account and farm relationship |
| Device | Enrolled client or service endpoint with revocable trust | Installation | Device identity is not participant identity |
| Client session | Short-lived authenticated interaction from one client/device | Installation, account, device, selected farm | Ephemeral; never owns domain data |

Business and property are scopes inside a farm. They do not permit a query to omit the farm predicate, and equal property, business, participant, or record IDs do not authorize cross-farm access.

## Shared authority rule

Domain modules consume shared-authority application ports and store only stable references or immutable snapshots where history requires one:

- Identity owns participants and profiles; Authentication owns accounts, credentials, and sessions.
- Context owns installations, households, farms, businesses, properties, memberships, and active selection.
- Device Trust owns enrollment, revocation, and client registration.
- Tasks owns tasks, occurrences, completion, verification, recurrence execution state, and task history.
- Calendar owns calendar events and event recurrence/display state.
- Scheduling owns source-to-Task/Calendar materialization and deduplication; domain routines remain domain-owned.
- Locations owns canonical mapped places, geometry, and spatial hierarchy.
- Assets owns durable equipment and asset relationships.
- Documents owns document metadata, versions, attachment manifests, and processing state.
- Inventory owns normalized products, lots/batches, stock locations, and quantity ledger entries.
- Audit owns the immutable cross-domain audit journal; domain history stays in its aggregate and links to audit.
- Notifications owns delivery requests, preferences, attempts, receipts, and channel state.
- Rewards owns points rules and immutable points-ledger entries; Tasks only reports qualifying facts.
- Consent owns grants, revocations, purposes, subjects, and evidence.
- Licensing/Updates owns activation, entitlement, channel, release metadata, and installed-version state.
- Reference Content owns replaceable versioned catalogs and guidance packs.
- Farm Knowledge owns farm-authored overrides, observations, corrections, and sourced instructions about stable subjects.

No domain may create a shadow participant, free-text location authority, private task table, calendar clone, attachment catalog, inventory balance, audit log, points balance, notification queue, consent flag, license flag, or release record.

## Stable ID and reference conventions

1. Every authoritative record receives an opaque, globally unique, immutable ID when first accepted. New service records use `<kind>:<uuid>`; UUIDv7 is preferred and UUIDv4/imported legacy IDs remain valid when collision-checked.
2. IDs never encode a name, address, tag, coordinate, serial number, username, provider key, row order, or mutable parent.
3. `local`, `demo`, an array index, a display slug, and a provider product code are not authoritative IDs.
4. Names, aliases, addresses, coordinates, tags, serials, usernames, SKUs, and external identifiers are mutable attributes. Changing one never rekeys a record.
5. Every farm-owned record carries `farm_context_id NOT NULL`. Property- or business-scoped records also carry their subordinate ID and prove it belongs to the same farm.
6. A reference stores the target stable ID. Polymorphic references include an allowlisted subject kind; arbitrary table names are prohibited.
7. Provider IDs live in a source-identity record keyed by provider, namespace, external ID, and version. They never replace normalized species, breed, plant, variety, asset, medication, curriculum, product, or participant IDs.
8. Historical decisions store stable references and immutable input snapshots/version IDs when later content or labels could alter meaning.
9. APIs accept and return stable IDs, explicit context, record version, and provenance; mutations never target a mutable label alone.
10. Foreign keys use `ON DELETE RESTRICT` by default. Cascade is limited to non-authoritative children wholly inside one aggregate.

## Authoritative data-ownership matrix

Legend: `I` installation, `H` household, `F` farm, `B` business, `P` property. Every `B` or `P` row also carries `F`.

| Record family | Sole owner | Scope | ID / lifecycle | Protected delete and history | Shared links | Sync / demo / export |
|---|---|---:|---|---|---|---|
| Installation, storage location, schema/migration state | Context/Platform | I | `installation:*`; active/archive | No hard delete while database exists; migration journal retained | License, devices, backups | Backup manifest yes; isolated synthetic demo installation; not normal farm export |
| Household | Context | H/I | `household:*`; active/archive | Restrict while farms exist; context history retained | Farm, membership administration | Sync/backup metadata; policy-controlled demo/export |
| Farm/homestead | Context | F/H | `farm:*`; active/archive/transfer | No normal hard delete; transfer provenance retained | Every farm-owned authority | Primary backup/sync/export partition; synthetic demo only |
| Business entity | Context | B/F | `business:*`; draft/active/inactive/archive | Restrict while financial/customer records refer | Documents, contacts, expenses, reports | Farm-partitioned sync/demo/export |
| Property/parcel | Context | P/F | `property:*`; active/archive | Restrict while locations, assets, or domain records refer | Locations, assets, documents | Farm-partitioned sync/demo/export |
| Account, credential, recovery factor | Authentication | I | `account:*`; pending/active/suspended/closed | Security retention; never cascade farm records | Participant link, memberships, consent | Credentials excluded from farm export/demo/sync |
| Session and authentication challenge | Authentication | I | token hash / `challenge:*`; short-lived/revoked/expired | Expire/delete by security policy; auth audit retained | Account, device, selected farm | Never demo/export/sync as live state |
| Participant and participant profile | Identity | F | `participant:*`, `profile:*`; active/inactive/suspended/archive | Restrict while authored/assigned history exists; policy redaction only | Account link, memberships, Tasks/Calendar, domain roles | Privacy-scoped farm sync/export; synthetic demo |
| Membership and role assignment | Context + Identity boundary | F | `membership:*`; pending/active/inactive/suspended/archive | Archive; retain authorization history | Participant/account, grants | Privacy-scoped farm sync/export; synthetic demo |
| Device enrollment and client registration | Device Trust | I | `device:*`, `client:*`; pending/active/revoked/retired | Revoke/retire; retain security history | Account, kiosk scope, sessions | Excluded from farm export; re-enroll after restore by default |
| Authorization grant/policy | Authorization | F or I | `grant:*`; active/revoked/superseded | Immutable revision/revocation trail | Subject, capability, optional record scope | Farm policy may sync/export; secrets do not; synthetic demo |
| Module/capability settings and farm profile | Settings | F | `setting:*` or versioned `(farm, capability)` | Reset creates revision; module disable never deletes records | Modules, weather/location preferences | Farm sync/export/demo |
| Installation settings and update channel | Platform Settings | I | installation-keyed versioned value | Protected revisions; no domain cascade | Update/licensing, storage/network | Backup policy-specific; not farm sync/export |
| Task, occurrence, completion, verification, task history | Tasks | F | `task:*`, `occurrence:*`, `completion:*`, `verification:*`; open through archived | Archive/cancel; protect completed history and actors | Participant, source record, schedule, Calendar | Sync/export/demo; preserve source snapshot/version |
| Calendar event and event series | Calendar | F | `event:*`, `event-series:*`; active/cancelled/archived | Archive/cancel; protect historical attendance | Participant, Task, source, Location | Sync/export/demo |
| Schedule/materialization link and recurrence cursor | Scheduling | F | `schedule:*`, `materialization:*`; active/disabled/conflict/archive | Retain dedup key and source history | Domain routine, Task, Calendar | Sync/export; rebuild only from versioned deterministic inputs |
| Notification preference | Notifications | F + participant | `notification-pref:*`; active/muted/archive | Archive; consent/revision history protected | Participant, channel, module | Privacy-scoped sync/export; synthetic demo |
| Notification request, attempt, receipt | Notifications | F | `notification:*`, `delivery:*`; queued/sent/failed/cancelled/expired | Retention policy; never domain-owned | Source fact, participant/device | Usually backup; bounded export/sync; demo never sends |
| Reward rule and points ledger | Rewards | F | `reward-rule:*`, `points-entry:*`; revisioned rule, immutable ledger | Reverse ledger entries; never edit/delete facts | Participant, qualifying Task/event | Sync/export/demo |
| Consent grant/revocation | Consent | F or I by purpose | `consent:*`; proposed/granted/revoked/expired | Immutable evidence and revision chain | Subject, actor, provider/purpose | Subject export; policy sync; synthetic demo only |
| Canonical location, feature, geometry, hierarchy | Locations | P/F | `location:*`; planned/active/inactive/archive | Restrict/reassign references; retain geometry revisions | Property, growing area, animal, asset, event | Farm sync/export/demo; coordinates are attributes |
| Basemap/provider tile/cache | Locations adapter | P/F cache | provider/version cache key; replaceable | Evictable; accepted edits become Location revisions | Canonical Location only | Cache excluded; retain needed provenance/version |
| Asset and asset relationship | Assets | F, optional P/B | `asset:*`, `asset-rel:*`; planned/in-service/out-of-service/sold/archive | Restrict linked expenses, documents, maintenance, inventory; retain history | Location, Documents, Inventory, Tasks | Sync/export/demo; tag/serial mutable |
| Asset maintenance reading/event | Assets | F | `asset-event:*`; recorded/corrected/voided | Supersede corrections; never overwrite fact | Asset, Task, document, participant | Sync/export/demo |
| Document metadata, version, attachment manifest | Documents | F, optional subject | `document:*`, `document-version:*`, `attachment:*`; draft/active/archive | Restrict referenced versions; delete blob only after retention and zero refs | Allowlisted subject, participant | Sync/export/backup; synthetic demo assets |
| OCR/extraction proposal | Documents Processing | F | `extraction:*`; queued/proposed/accepted/rejected/failed | Retain provider output/version; accepted fields issue owner commands | Document, receipt/expense | Sync accepted state; raw export by policy; synthetic demo |
| Normalized product/item definition | Inventory | F | `product:*`; draft/active/deprecated/archive | Restrict while lots/transactions refer | Vendor mappings, documents, assets/medications | Sync/export/demo; vendor SKU is not identity |
| Lot/batch, stock location, stock ledger | Inventory | F, optional P/B | `lot:*`, `stock-location:*`, `stock-entry:*`; open/depleted/quarantined/archive | Quantity changes append ledger; no destructive balance edit | Product, Location, Asset, Document | Sync/export/demo |
| Audit entry and journal/outbox fact | Audit/Platform Journal | F or I matching source | `audit:*`, `journal:*`; immutable/processed | Append only; retention/legal policy | Actor, operation, subject kind/ID/version | Journal drives sync; policy export; synthetic demo |
| Search index/projection | Search | Derived F | deterministic source/version key | Delete/rebuild; never source of truth | All indexed authorities | Excluded from export; rebuild after restore/sync/seed |
| Report projection | Reporting | Derived F/B/P | `report-run:*` if saved; otherwise projection | Protect saved manifest/version; regenerate projection | Stable refs and immutable input snapshot | Export; sync saved manifests only; synthetic demo |
| Backup/restore manifest | Backup | I plus F partitions | `backup:*`, `restore:*`; staged/verified/failed/retained | Protected retention; immutable restore audit | Every included owner and blob hash | Backup contract; never demo product data |
| Sync peer, cursor, conflict, change envelope | Sync | I trust + F partition | `peer:*`, `cursor:*`, `conflict:*`; enrolled/revoked/resolved | Preserve conflict/resolution history | Journal and stable versions | Diagnostics only export; no independent authority |
| License, entitlement, release, installed update | Licensing/Updates | I/vendor trust | `license:*`, `release:*`; active/expired/revoked/superseded | Security/legal retention; never cascades farm data | Installation, entitlement | Excluded from farm sync/export/demo fixtures |
| Reference catalog item and guidance pack | Reference Content | Global packaged/provider version | `catalog-item:*` plus immutable pack version | Replace/deprecate by version; never mutate farm records | Normalized domain IDs, Knowledge | Redistribute by license; demo may bundle approved version |
| Source/provider identity mapping | Adapter for normalized owner | F or global reference | `source-map:*`; active/deprecated/conflict | Retain provenance and former mappings | Provider + normalized stable ID | Provenance sync/export; synthetic demo |
| Farm planning override | Farm Knowledge | F plus subject scope | `knowledge-override:*`; draft/active/superseded/revoked | Never overwritten by refresh, disable, upgrade, or reinstall; retain versions | Subject kind/ID, concept, reference version | Sync/export/demo |
| Cross-domain observation or measured outcome not owned as a domain fact | Farm Knowledge | F plus subject scope | `knowledge-observation:*`; recorded/corrected/voided | Correction supersedes; original retained | Subject, unit, evidence/document, actor | Sync/export/demo |
| Correction of prior knowledge/fact | Farm Knowledge for knowledge; otherwise fact owner | Corrected record scope | `correction:*`; immutable | Link before/after, author, and reason; never silent edit | Audit and corrected record | Follows corrected record policy |
| Expert/vendor/veterinarian/educator instruction | Farm Knowledge | F plus subject scope | `knowledge-instruction:*`; active/superseded/expired/revoked | Preserve source, exact content/version, effective dates | Participant/source, Document, subject | Sync/export; synthetic demo; refresh cannot delete |
| Weather configuration and accepted climate override | Settings + Farm Knowledge | F/P | setting key plus `knowledge-override:*` | Revision history; provider refresh cannot overwrite accepted override | Location/property, source version | Sync/export/demo |
| Raw forecast/provider response | Weather adapter | Replaceable F/P cache | provider/location/issued-at cache key | Evictable; not authoritative | Location, provider | Excluded from normal export/sync/demo network |
| Accepted weather observation/history snapshot | Weather domain | F/P | `weather-observation:*`; recorded/corrected | Retain original/provider provenance | Location, source/version | Sync/export/demo |
| Growing area/environment | Garden | F/P | `growing-area:*`; planned/active/inactive/archive | Restrict while plans/placements/specimens refer; retain revisions | Location, Tasks/Documents | Sync/export/demo |
| Garden plan and recommendation snapshot | Garden | F/P | `garden-plan:*`; draft/accepted/active/completed/declined/cancelled | Protect accepted inputs, catalog/rule versions, overrides, recalculations | Growing area, Tasks/Calendar/Schedule | Sync/export/demo |
| Plant placement and perennial specimen | Garden | F/P | `placement:*`, `specimen:*`; domain lifecycle/archive | Retain movement/status/correction history; restrict observations | Growing area, plan, Location, Documents | Sync/export/demo; tag/coordinates mutable |
| Garden risk observation and mitigation plan | Garden using Knowledge envelope where cross-domain | F/P | `garden-risk-observation:*`, `mitigation-plan:*`; recorded/accepted/completed/cancelled | Preserve evidence and guidance snapshot/version | Specimen/placement, Documents, Task/Calendar | Sync/export/demo |
| Animal and herd/flock/cohort | Livestock | F/P | `animal:*`, `animal-group:*`; planned/active/sold/deceased/archive | Restrict linked health/breeding/financial history; tag/name mutable | Location, Documents, Inventory, Tasks | Sync/export/demo |
| Animal health, weight, breeding, treatment, production event | Livestock | F/P | typed event ID; recorded/corrected/voided | Append/correct; safety/legal retention | Animal/group, medication lot, participant, document | Sync/export/demo |
| Property project/inspection/maintenance plan | Property domain | F/P | typed stable ID; draft/active/completed/cancelled/archive | Retain completed facts and evidence | Location, Asset, Task/Calendar, Documents/Inventory | Sync/export/demo |
| Customer/vendor/contact relationship | Business; never duplicates participant | F/B | `party:*`, `relationship:*`; lead/active/inactive/archive | Restrict transactions; version contact changes as needed | Participant when same person, Documents/Consent | Privacy-scoped sync/export; synthetic demo |
| Receipt, expense transaction, allocation | Business/Accounting | F/B | `receipt:*`, `expense:*`, `allocation:*`; proposed/confirmed/corrected/voided | Financial corrections append/supersede; retain evidence | Document, Asset, Inventory, party, property | Sync/export/demo |
| Accounting package/export manifest | Business/Reporting | F/B | `accounting-package:*`; draft/review/final/shared/superseded | Immutable finalized manifest and hashes | Expense/document stable IDs | Export primary; sync metadata; synthetic demo |
| Learner role/profile | Identity participant + Homeschool profile | F | participant ID + `learner-profile:*`; active/archive | Never duplicate participant; education retention | Participant, Consent, Documents | Privacy-scoped sync/export; synthetic demo |
| Curriculum/course/lesson/assignment/progress | Homeschool | F | typed stable IDs; draft/active/completed/archive | Preserve completed work, grading, source version, corrections | Learner, Task/Calendar, Documents | Privacy-scoped sync/export; synthetic demo |

## Farm-owned knowledge and replaceable reference content

Reference packs are replaceable inputs. Farm knowledge is authoritative user data. Catalog refresh, vendor-feed changes, upgrades, module disable/reenable, reinstall, reference deprecation, or adapter removal must never overwrite or delete farm knowledge.

| Family | Meaning | Required behavior |
|---|---|---|
| Standard/reference guidance | Versioned catalog or provider recommendation | Replaceable by a newer version; old versions remain resolvable for history |
| Planning override | Farm value selected for future decisions instead of or in addition to guidance | Versioned/effective-dated; resolution uses it without mutating catalog content |
| Observation/measured outcome | What was actually seen, measured, or produced | Append/correct lifecycle; never treated as a recommendation |
| Correction | Explicit amendment to a prior farm record | Preserve original, corrected value, reason, author, time, and audit link |
| Sourced instruction | Expert, vendor, veterinarian, educator, or other instruction | Store provenance, exact content/version, effective dates, scope, supersession/revocation |

Each farm-knowledge record has: stable ID; `farm_context_id`; subject kind and stable ID; concept/field; reference value and content version when applicable; farm value; unit; scope kind and scope ID; reason; evidence/document/source; effective start/end; author participant; timestamps; lifecycle; record version; and immutable revision/correction history.

A domain-native fact such as an animal weight, garden risk observation, stock movement, expense, or completed lesson stays with the domain owner named in the matrix. Farm Knowledge owns an assertion only when no domain fact family owns it; shared discovery may project domain facts but never copy them into a second writable authority.

Supported scope kinds include farm, property/location, environment, species, breed/variety, herd/flock/cohort, individual animal/specimen, product, lot/batch, asset, participant, and an allowlisted user-defined context. Scope never substitutes for the subject reference or farm boundary.

Historical calculation, recommendation acceptance, treatment, plan, report, or other decision stores the exact reference-content version, rule version, farm-knowledge record versions, normalized units, and relevant input snapshot. Recalculation creates a new decision/revision; it does not rewrite history.

## Cross-context reference, copy, and transfer rules

- Cross-farm references are denied by default in application policy and database invariants.
- Installation-owned records may reference descendant contexts only for platform duties such as membership, device selection, backup, or audit partitioning.
- A property or business reference is valid only when its `farm_context_id` matches the source record.
- Global reference-content IDs may be referenced across farms because versioned content is not farm-owned. Farm overrides remain farm-specific.
- A participant from another farm cannot be assigned directly. An explicit local participant/membership or approved transfer/import is required.
- Copying a record into another farm creates a new ID and provenance link unless an explicit whole-farm authority transfer preserves the isolated farm partition.
- Whole-farm transfer preserves farm-owned record IDs/history, removes installation secrets/sessions/device enrollment, rebinds through an audited manifest, and rejects collisions.
- Split and merge remain unsupported in V1. Import cannot guess links from names, tags, addresses, or coordinates.
- Cross-context reports are authorized projections with explicit context envelopes, not domain references.

## Aggregate and transaction boundaries

| Aggregate root | Contained state | One-transaction invariant | Cross-aggregate coordination |
|---|---|---|---|
| Installation | Platform configuration revision and schema pointers | Accept config revision plus audit; maintenance lock transition | Migration/update/backup use exclusive workflows |
| Account | Credential factors and security status | Credential/status mutation plus session revocation and audit | Participant/membership workflow never cascades domain history |
| Farm context | Status and context metadata | Archive/restore plus active-selection validation and audit | Records are not mass-deleted; backup/export is a job |
| Participant | Profile and local identity history | Participant/profile status revision plus audit | Membership and historical references retain stable ID |
| Membership | Roles/status/revision | Grant/revoke plus authorization audit | Account and participant are referenced, not contained |
| Task | Occurrence, completion, verification, local history | State transition plus completion/verification/history, audit, journal | Calendar/Schedule links use same DB transaction or durable repair |
| Calendar event | Event state and recurrence metadata | Event mutation plus audit/journal | Scheduling owns source materialization/dedup |
| Source materialization | Dedup key and Task/Calendar/Schedule links | Claim key plus requested outputs and journal | Source record is version-checked, not contained |
| Location | Geometry revision and spatial parent | Validate hierarchy/context plus revision/audit | Consumers reference; delete restricts/reassigns |
| Asset | Core attributes, relationships, status history | Asset revision/relationship invariant plus audit | Expenses, stock, events, documents are separate aggregates |
| Document | Metadata, version manifest, attachment refs | Accept manifest/version/audit after durable blob staging | OCR and target command coordinate idempotently |
| Product/lot | Product or lot metadata | Metadata revision plus audit | Quantity is ledger-owned, not mutable product state |
| Stock movement | Balanced quantity entries and projection version | All entries, idempotency, audit, journal | Source purchase/use/harvest remains domain-owned |
| Farm knowledge record | Current pointer and immutable revisions | New revision/correction plus audit | Subject owner validates link; decisions snapshot versions |
| Growing area | Configuration, dimensions, hierarchy, overrides | Parent/location/context validation plus revision/audit | Plans/placements/specimens restrict deletion |
| Garden plan | Stages, recommendation snapshot, recalculation history | Accept/recalculate with exact inputs plus audit/journal | Task/Calendar use source materialization |
| Placement/specimen | Placement/status/movement history | Movement/status/correction plus history/audit | Observations/documents reference stable IDs |
| Animal/group | Identity/status/group membership history | Status/group invariant plus audit | Health, stock, financial facts are separate aggregates |
| Domain fact/event | Fact, correction chain, evidence refs | Record/correct/void plus audit/journal | Task/Calendar/Inventory effects are idempotent commands |
| Expense | Allocations and correction history | Balanced totals/allocations, receipt link, audit, journal | Asset/inventory effects are separate commands |
| Audit/journal append | Immutable entry | Same transaction as every accepted authoritative mutation | Consumers own cursors; failure does not undo domain fact |

An aggregate is not a UI page or an entire farm. Transactions stay small enough for SQLite. Provider calls, file transfer, OCR, backup, notifications, updates, and sync use durable jobs and idempotent commands; no transaction remains open across network or long-running file work.

## Protected delete and lifecycle policy

1. Archive, deactivate, cancel, revoke, supersede, correct, or void are normal. Permanent deletion is exceptional.
2. A referenced authoritative record cannot be hard-deleted. Its owner reports blockers and offers explicit reassign/archive where safe.
3. Completed work, financial/safety facts, consent, audit, accepted plans, historical calculations, and farm knowledge retain immutable history by policy.
4. Module disable hides capabilities but never deletes, detaches, or rewrites records.
5. Deprecated reference content remains historically resolvable or accepted records carry a sufficient immutable snapshot.
6. Personal-data erasure redacts/tombstones permitted fields while preserving required referential, financial, safety, and audit evidence; it is not an unscoped cascade.
7. Attachment removal obeys retention and reference counts; removing one link cannot delete a still-referenced blob.

## Relational schema requirements

- Every farm-owned table has `farm_context_id TEXT NOT NULL`, a foreign key, and leading indexes/unique constraints that include the farm boundary.
- Property/business children prove the subordinate context belongs to the same farm.
- Mutable labels/external IDs are never primary keys; optional uniqueness is scoped and lifecycle-aware.
- Shared authorities expose foreign keys or validated typed references; domains do not duplicate their records.
- Record versions support optimistic concurrency; required revision/history tables are append-only.
- Unspecified authoritative foreign keys use RESTRICT.
- Audit and journal/outbox entries commit atomically with mutations.
- Derived search, report, cache, and balance projections are versioned and rebuildable.
- Reference content and farm knowledge have separate storage and lifecycle.

## API and migration requirements

Every farm-owned command/query envelope includes authenticated actor, installation ID, selected farm ID, operation/idempotency ID where applicable, and expected record version for updates. The service derives membership authorization, validates all references in the same farm, and returns stable context/conflict/reference errors.

Migration/import code must:

1. choose the sole owner from this matrix;
2. create/preserve stable IDs without deriving them from labels;
3. attach an explicit farm boundary before visibility;
4. separate provider/reference IDs from normalized and farm-owned records;
5. validate the complete graph and collisions before writes;
6. preserve timestamps, versions, provenance, snapshots, corrections, and attachment hashes;
7. checkpoint idempotently and never leave browser storage and SQLite dual-writable;
8. reject ambiguous cross-context references for review rather than guess;
9. write audit/journal evidence and a migration report;
10. keep source data recoverable until verification and cutover succeed.

Demo conversion uses the same contracts but accepts only synthetic/export-approved data. Tester access, gateway feedback, sessions, credentials, and provider secrets are never converted into product records.

## Repository review and known gaps

Reviewed evidence includes `docs/context-model-v1.md`, migration `0004_context_authority.sql`, `core-api` context enforcement, browser identity/membership/authorization/settings, Tasks/Calendar/Scheduling/source synchronization, Locations, Assets/receipts/expenses, Documents/OCR, Weather, accounting export, and Garden catalogs/records/history.

Known gaps are migration inputs, not exceptions:

- several browser records use `homesteadId`, literal `local`, free-text locations, or bare UUIDs;
- SQL persists contexts/settings/accounts but not the full matrix;
- account snapshots and participants are partially combined in browser migration code;
- Assets has a local audit type instead of the shared Audit authority;
- Livestock uses names, tags, and free-text locations without explicit context/location IDs;
- Garden catalog overrides lack the complete farm-knowledge envelope;
- notifications, rewards, consent, inventory, licensing, and release metadata need later authoritative stores.

Phases #128-#131 turn this contract into ports, errors, transaction/job rules, adapter composition, schema constraints, and compatibility tests. They must not introduce a competing owner.
