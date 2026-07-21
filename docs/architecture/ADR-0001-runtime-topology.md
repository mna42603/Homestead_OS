# ADR-0001: Runtime topology and trust boundaries

- Status: Accepted for V1 architecture
- Date: 2026-07-20
- Owners: Application Architecture (#123), Runtime Topology (#126)
- Coordinates with: Desktop #76, Mobile/PWA #98, NAS demo #110, Shared Display #115, Backup #51, Sync #52, Security #92, Updates #124

## Context

Homestead OS currently has three materially different runtime shapes:

1. Vite serves a React application whose operational modules still treat browser storage as authoritative.
2. core-api is a loopback-only Axum service with the first SQLite migrations and platform data-directory resolution.
3. The hosted demo is a static, synthetic-data build behind a separate gateway that owns tester access, feedback intake, and owner-review files.

Those shapes are useful development evidence, but they must not evolve into competing production authorities. Backup, prepared offline use, household displays, optional home nodes, and later synchronization all need one declared record owner and explicit trust boundaries.

## Decision

### V1 topology

The supported V1 production topology is one **Homestead Host** per installation:

- a packaged desktop shell starts and supervises one authoritative local application service;
- the service owns the SQLite database, attachment files, migrations, transactions, durable jobs, authorization enforcement, and health reporting;
- the desktop webview and authenticated personal browser/PWA clients are application clients, not databases;
- all authoritative mutations cross an application command boundary;
- the default listener is loopback only;
- private LAN or remote access is opt-in, separately authenticated, TLS-protected, and policy-scoped;
- exactly one host is writable for a homestead unless the future synchronization authority explicitly changes this ADR.

An optional always-on home node may later run the same authoritative service package instead of the desktop host. Moving authority is an explicit export/restore or supported transfer operation; desktop and home node are never simultaneous independent authorities.

### Authority invariant

For a given homestead/context at a given time:

> Exactly one application-service installation accepts authoritative writes.

Browser storage, service-worker caches, kiosk state, demo fixtures, backup archives, NAS shares, and sync working data are never alternative live authorities.

## Runtime and deployment diagram

~~~mermaid
flowchart LR
  subgraph TrustedHost["Trusted host boundary"]
    Shell["Desktop shell"]
    Service["Authoritative local service"]
    DB[("SQLite")]
    Files[("Attachment files")]
    Jobs["Durable job runner"]
    Secrets["OS credential store / protected config"]
    Shell -->|loopback commands and queries| Service
    Service --> DB
    Service --> Files
    Service --> Jobs
    Service --> Secrets
  end

  Browser["Personal browser / PWA"]
  Offline["Prepared offline cache"]
  Kiosk["Household display / kiosk"]
  Backup["Backup / restore worker"]
  External["Approved external providers"]
  Update["Signed update and release metadata"]

  Browser -->|authenticated HTTPS when enabled| Service
  Offline -.->|bounded cached views; no V1 authoritative writes| Browser
  Kiosk -->|scoped read/session API| Service
  Backup -->|exclusive snapshot/restore protocol| Service
  Service -->|allowlisted outbound adapters| External
  Shell -->|signed metadata and packages| Update
~~~

The hosted demo is intentionally outside this production graph:

~~~mermaid
flowchart LR
  Identity["External access identity"] --> Gateway["NAS demo gateway"]
  Gateway --> Static["Static demo build"]
  Static --> Fixture[("Synthetic browser-local fixtures")]
  Gateway --> Access[("Tester access state")]
  Gateway --> Feedback[("Feedback and owner-review files")]
  Gateway -. no production API or records .-> Denied["Production Homestead service"]
~~~

## Trust boundaries and data flows

~~~mermaid
sequenceDiagram
  participant Client as Desktop/browser/PWA client
  participant Service as Authoritative local service
  participant Store as SQLite + files
  participant Provider as Approved external adapter

  Client->>Service: Authenticated command (operation ID, actor, context, expected version)
  Service->>Service: Validate policy and capability
  Service->>Store: One transaction (domain + audit + journal/outbox)
  Store-->>Service: Accepted record version
  Service-->>Client: Stable result or machine-readable error
  Service->>Provider: Optional allowlisted outbound request
  Provider-->>Service: Provenanced response
  Service->>Store: Transactional ingest / durable retry state
~~~

No client sends credentials for one provider to another client. Provider credentials stay at the authoritative service and are released only to the owning adapter.

## Supported topology matrix

| Runtime role | Authoritative records | Files / attachments | Secrets and credentials | Authentication / session | Network model | Cache / offline set | Background jobs | Update / schema behavior | V1 status |
|---|---|---|---|---|---|---|---|---|---|
| Desktop host + local service | Yes; sole writable authority | Host application-data directory | OS credential store or protected host config | Local bootstrap, then service-issued session | Loopback by default; opt-in private HTTPS listener | UI cache only | Service-owned durable jobs | Shell/service compatibility checked before migration | Required |
| Optional home node / LAN service | Yes, only after explicit authority transfer | Node application-data directory | Node credential store / protected config | Same service identity and policy model | Private LAN HTTPS only; never implicit public exposure | N/A | Service-owned durable jobs | Same package/schema contract as desktop host | Supported later, not concurrent with desktop authority |
| Desktop webview | No | User-selected transient upload/download handles | Session material in platform-appropriate protected client storage | Loopback-bound authenticated session | Loopback to supervised service | Rebuildable UI state | None | Must refuse incompatible service schema | Required |
| Personal browser client | No | Explicit user-selected transfer only | Short-lived session; no provider secrets | Authenticated participant/device session | Private HTTPS endpoint when enabled | Rebuildable cache | None | Compatibility handshake; reload on incompatible client | Supported when private access is configured |
| Mobile / PWA client | No | Explicit capture/upload staging | Device-bound session; no provider secrets | Authenticated participant/device session | Private HTTPS; outbound only to selected host and approved providers through service | Bounded prepared working set | Client may queue non-authoritative intents only after Sync defines conflicts | Versioned cache; V1 does not promise offline authoritative writes | V1 online client; prepared offline is limited |
| Prepared offline client | No | Encrypted, bounded copies where platform permits | Device-bound key/session | Previously authenticated device, expiry enforced | No network while offline | Read-only V1 working set with age/provenance | None | Stale/incompatible sets are refused or refreshed | Read-only V1 |
| Household display / kiosk | No | No private attachment export by default | Revocable kiosk enrollment only | Scoped kiosk session | Private network to host | Ephemeral display cache | None | Refuses incompatible API; no self-migration | Read-only/scoped V1 subset |
| Isolated browser-local demo | Synthetic fixture authority only inside one demo session | Bundled or synthetic assets | No production/provider credentials | Demo tester access belongs to gateway, not product accounts | CSP-restricted; no production service | Disposable browser fixture state | None | Build ID displayed; reset replaces fixtures | Supported demo only |
| NAS demo gateway | Tester access, feedback, and review state only | Static build and feedback artifacts | Gateway identity/assertion validation; optional owner integration token on gateway | External identity plus invitation/device/session limits | Public edge only behind approved identity proxy; gateway listens in its deployment boundary | No product record cache | Access expiry, audit, feedback workflow | Deploy matching immutable demo build | Supported demo infrastructure, never a product host |
| Backup worker | No live authority; produces verified snapshots | Encrypted backup package and attachment inventory | Destination credential scoped to worker | Host-authorized operation | Local or allowlisted destination adapter | Temporary verified staging | Service-coordinated snapshot/verify/retention | Manifest declares app/schema compatibility | Defined by #51 |
| Restore worker | Temporarily controls replacement of authority under exclusive maintenance mode | Verified restore staging | Destination/decryption credential | Owner-authorized, reauthentication required | No client writes during restore | None | Restore, integrity check, rollback/repair | Refuses unsupported package versions | Defined by #51 |
| Remote access path | No | None | Tunnel/reverse-proxy credentials outside clients | Still requires Homestead OS auth; tunnel identity is additive | Opt-in private tunnel or hardened HTTPS proxy | N/A | Tunnel health only | Cannot bypass API compatibility | Post-baseline opt-in |
| Synchronization path | No independent V1 authority | Versioned attachment transfer | Per-peer/device credentials | Explicit peer enrollment and policy | Opt-in encrypted channel | Durable change exchange | Sync-owned consumers of service journal | Conflict/version rules owned by #52/#129 | Not V1 until defined |
| Update / licensing / release metadata | No homestead operational records | Signed packages and public metadata | Vendor signing keys never ship to clients; local license token protected | Separate update/licensing trust domain | Outbound HTTPS only | Verified package staging | Host updater outside domain transaction runner | Signature, channel, rollback, compatibility gates | Defined by #124 |

## Listener and outbound-connection policy

| Component | Default listeners | Permitted outbound connections |
|---|---|---|
| Local service | 127.0.0.1 only | Disabled unless a configured adapter is enabled; each adapter declares destinations and data classes |
| Private household service | Explicit private-interface HTTPS listener | Same adapter allowlist; never enabled by module data existing |
| Desktop shell / webview | None | Local service and signed update metadata only |
| Browser / PWA | None | Selected Homestead host; browser-managed update fetches for the installed PWA |
| Kiosk | None | Selected Homestead host only |
| Demo static build | None | Gateway same-origin endpoints only in hosted mode; none in isolated mode |
| Demo gateway | Deployment port behind identity-aware proxy | Optional approved issue-provider integration for owner-reviewed feedback |

Public port forwarding of the local API is unsupported. CORS is not an authentication boundary.

## File, secret, and session placement

- SQLite, attachment files, durable job state, journals, migration metadata, and repair reports live under the authoritative host's validated application-data location.
- Provider tokens, private keys, destination credentials, and enrolled-device secrets do not live in catalog JSON, browser localStorage, source control, backup manifests, or demo fixtures.
- Browser/PWA clients may retain only the minimum revocable session material and encrypted prepared data allowed by their platform contract.
- Backup packages contain encrypted operational data, not active sessions, device enrollment, provider consent, licensing activation, or live credentials unless a later secure-transfer contract explicitly includes them.
- The hosted demo uses synthetic records only. Tester identity, invitations, device limits, feedback, and owner-review state remain gateway concerns and are not imported into production accounts.

## Background-job ownership

Production recurrence, reminders, provider polling, migration, repair, backup coordination, journal/outbox consumption, and future sync run in the authoritative service or a service-supervised worker. React effects, browser timers, kiosks, and demo clients are not production schedulers.

Client-side work is limited to presentation, explicit user interaction, bounded upload preparation, and—after a future contract—durable intent capture that has not yet been accepted as authoritative.

## Version and schema compatibility

Every client/service connection reports:

- application build and API contract version;
- database schema compatibility range;
- migration-required and maintenance-mode state;
- feature/capability contract version;
- prepared-cache version and freshness where relevant.

Clients fail closed on an unsupported newer service contract. The service does not start normal listeners until migrations and integrity checks succeed. Risky migrations require the backup/recovery protocol defined by later architecture and backup phases.

## Explicitly unsupported modes

- browser localStorage as the production authority;
- two writable hosts for one homestead without the future synchronization authority;
- copying a live SQLite file to a NAS share and opening it from multiple machines;
- public port forwarding of the local API;
- unauthenticated LAN, kiosk, or remote clients;
- offline client writes presented as committed before conflict/idempotency contracts exist;
- direct component writes that bypass application commands;
- production data in demo builds, demo feedback, screenshots, or fixtures;
- provider credentials in clients or demo gateways unless that gateway owns the provider workflow;
- restoring over a running writable service;
- update packages or release metadata without signature and compatibility verification.

## Migration from the current development model

1. **Document and enforce ports.** Architecture phases #127–#131 define ownership, commands/queries, transactions, adapters, and architecture tests.
2. **Make core-api production-capable.** Configure SQLite durability, integrity, migrations, stable errors, authorization, and supervised jobs before expanding listeners.
3. **Move foundational stores behind commands/queries.** Migrate context, identity, Settings, Tasks, Calendar, source synchronization, and audit without dual writes.
4. **Move domain stores in bounded slices.** Garden, Property, Livestock, Homeschool, documents, and inventory retain stable IDs and history.
5. **Package one host.** The desktop shell supervises the service, selects the application-data directory, manages updates, and exposes health/recovery.
6. **Add authenticated clients.** Personal browser/PWA and kiosk use the same API and policy contracts. LAN/private access remains opt-in.
7. **Add backup before authority transfer.** Verified backup/restore precedes optional home-node moves.
8. **Add offline mutation or multi-host sync only after #52/#129.** Until then, prepared offline sets are read-only and only one host writes.

During staged migration, compatibility reads may import browser records once and report malformed/ambiguous entries. They do not write back to browser storage and do not leave two authoritative copies.

## Repository evidence reviewed

- README.md: Vite LAN development, loopback API, platform data directory, and remaining browser-local module authority.
- crates/core-api/src/main.rs: loopback binding, limited development CORS, SQLite pool/migrations, health and storage endpoints.
- vite.config.ts: separate local, isolated-demo, and hosted-demo modes plus CSP behavior.
- demo-host/server.mjs: gateway-owned tester access, device/session controls, audit, feedback, static delivery, and owner-review integration.
- deploy/demo/compose.yaml and deploy/demo/README.md: hosted demo deployment boundary.
- docs/DEMO_PHASE_1.md through docs/DEMO_PHASE_4.md: synthetic-data, tester-access, feedback, and claim-safety constraints.
- docs/context-model-v1.md: household/farm context authority consumed by later ownership work.

## Consequences

### Positive

- Data Platform #91 has one production authority target.
- Desktop, PWA, kiosk, backup, and sync can share application ports without sharing database access.
- Demo infrastructure remains useful without becoming a shadow production service.
- Security reviews can enumerate listeners, credentials, and outbound data by runtime role.
- Authority transfer and restore become explicit maintenance operations rather than file-copy conventions.

### Costs

- The packaged host must supervise service lifecycle and recovery.
- Private household access needs TLS, enrollment, authentication, revocation, and compatibility checks.
- Read-only prepared offline support precedes offline mutation.
- Optional home-node deployment cannot be a simple shared SQLite file.
- Existing browser stores require inventory, validation, one-way migration, and removal of direct writes.

## Follow-on requirements

- #127 defines bounded contexts, record ownership, stable IDs, and aggregate boundaries using this topology.
- #128 defines application-facing commands, queries, policies, and error contracts.
- #129 defines transactions, optimistic concurrency, uniqueness, journal/outbox, and jobs.
- #130 defines external adapters and runtime composition under the listener/outbound policy.
- #131 turns this ADR and the later contracts into compatibility and architecture tests.
- #91 must not establish a competing persistence topology before those gates pass.
