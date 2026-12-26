# Haven Core Platform Architecture

Status: **Architecture direction / implementation contract**

## Purpose
Haven Core is the reusable local-first platform beneath Haven Creek applications. Homestead OS is the first reference consumer and proving ground; Haven Core is not a Homestead domain module.

This document is intentionally written for coding agents and future repositories. Any new Haven Creek application should adopt these rules rather than inventing a separate identity, trust, sync, or inter-application protocol.

## Boundary
Haven Core owns cross-application mechanics: identity/trust, capability authorization, secure connectivity, discovery, versioned contracts, operation/delta synchronization, attachment transfer primitives, and audit integration.

Applications own their business meaning. Homestead owns farm/household/homeschool logic. Camera Commander owns camera/CV/NVR logic. Trading owns trading logic. Photo applications own photo-domain logic.

A useful extraction test is: **Can Camera Commander consume the capability without importing Homestead domain code?** If not, the boundary is suspect.

## Zero-trust model
Treat every network and process boundary as untrusted. LAN, localhost, Tailscale and a Haven-branded application are context, never authorization.

Every capable principal has stable identity: user, device, application/service instance, gateway and edge node. Requests prove identity, request an explicit capability for a resource, pass authorization, and are audited.

Use vetted TLS/cryptographic libraries. Tailscale/WireGuard may provide an additional transport layer but never replaces Haven authentication, authorization or application transport protection. No public unauthenticated local API. No shared master secret embedded in clients.

Device/application private keys are generated and retained in platform-protected key storage where available. Revocation must stop future access even if remote wipe cannot be performed. Offline authorization is bounded by explicit lease/scope policy; disconnected clients never gain new authority.

## Haven Contracts
Shared contracts are versioned and domain-neutral. Initial vocabulary: Identity, Location, Time, Asset, Observation, Measurement, Attachment, Task, Event, Incident, Notification, Operation, Capability and ProtocolVersion.

Applications may extend contracts but may not redefine canonical shared identity/units/time/location semantics incompatibly. Schema/protocol negotiation must fail safely when compatibility is not established.

Applications never query each other's private databases. They exchange authorized APIs, operations and events.

## Haven Connect
Connect provides application/service enrollment, discovery, authenticated encrypted sessions, capability negotiation and transport abstraction.

Candidate transports include LAN/Wi-Fi/Ethernet, Tailscale/private overlay, future authenticated relay, BLE and LoRa gateways. Payload capability is explicit: LoRa can carry small signed observations/events/status but is not a video or bulk-photo transport.

## Haven Sync
Sync is a reusable protocol, not a mobile-only feature.

Every mutation has a globally unique operation ID, actor/device/app identity, causal/revision metadata and idempotent processing semantics. Ambiguous delivery can be retried safely. Auditable records do not use silent last-write-wins. Entity/operation classes declare append-only, mergeable, single-authority or conflict-required behavior. Deletes synchronize through explicit tombstone/correction semantics.

Sync uses cursors/deltas. Routine synchronization cost scales with changes since the last accepted cursor, not the size of historical storage.

Attachments have stable IDs/hashes and a separate resumable queue. Operational metadata is acknowledged before bulk attachment transfer where possible.

## Mobile operational edge cache
The mobile client is intentionally light. It carries current work and enough current context to complete that work, not ten years of farm history.

Default local scope includes assigned/open/upcoming/overdue Tasks, current operational entities referenced by that work, current asset/location/garden/livestock context, lightweight reference data, recent/required thumbnails/documents, pending operations, pending attachments and the sync cursor.

Historical/archive data is queried from the authoritative home node when connected. Completed synchronized material ages out according to policy.

When connected, writes should commit to the authoritative service directly where practical and refresh the cache. When disconnected, the same UI commits to the durable local operation journal and marks state as pending sync. On any valid authenticated route returning, synchronization starts automatically.

Normal offline use does not require a manual 'prepare' step. Prepare-for-offline remains an optional expansion mechanism for a trip/property/large working set.

Target: ordinary structured-data reconciliation should feel immediate on LAN and remain fast remotely. Performance claims must be measured. Photos/video never block acknowledgement of small operational changes.

## Local privacy
Local operational databases and cached attachments use appropriate encryption/protection at rest in addition to OS full-device encryption. Authentication secrets/private keys are not stored as ordinary application data. Logs/diagnostics never contain secrets or unrestricted private payloads.

## Haven SDK direction
Expose reusable interfaces for identity, permissions/capabilities, discovery/connect, publish/subscribe, sync, attachments and audit. Language-specific implementations may include TypeScript/Rust first and later Kotlin/Python/embedded subsets. Embedded nodes receive only the capabilities and protocol subset appropriate to their resources.

Do not prematurely create a separate repository. Prove contracts and a second independent consumer first; then extract stable packages/repository boundaries.

## Reference validation
Homestead OS is first consumer. Homestead Vision/Camera Commander is second-consumer interoperability gate. A successful gate proves independent application identity, enrollment, capability approval, encrypted communication, event/operation exchange, denial of unauthorized capabilities, revocation and audit without direct DB access.

Future Avaloom, Photo/Photo Audit and Paper Trader/Trading repositories should receive the same consumer-integration epic when they are created or connected.

## Future shared displays

The [post-v1 display build plan](haven-shared-display.md) uses this foundation. Camera Commander remains the independent second consumer. Device support requires separate acceptance.
