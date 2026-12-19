# External services and consent â€” V1

`src/application/externalAdapters.ts` is the sole provider registry. Every
registered provider exposes its disclosure version, data classes, allowed
destinations, credential requirement, request policy, offline behavior, and a
derived user-facing disclosure. A request cannot leave the device until the
matching provider and disclosure version have an active consent record.

The Settings **External services** page makes each consent independent. It
records the approving actor, farm context, timestamp, and disclosure version;
grant and revocation history is local and contains no credentials. A changed
version requires approval again. Weather, hardiness lookup, and Farm Map reject
requests until their respective providers are approved.

| Capability | State in V1 |
| --- | --- |
| Weather, location lookup, hardiness lookup, Farm Map imagery | Optional online; provider-specific disclosure and consent required. |
| Local weather sources | Optional and separately approved; credential references remain in the OS vault. |
| Connected remote access profile | Pending host/network configuration; shown unavailable and cannot collect consent. |
| Update checks | Unavailable until a signed release channel exists; no request is performed. |
| Remote backup destination | Not configured by this consent surface; local/mounted-folder backup remains available. |

The browser demo cannot grant consent or invoke adapters. Offline behavior is
shown per provider as cached read-only or unavailable. Provider terms, privacy,
retention, quotas, and any account costs remain the selected provider's terms;
Homestead OS does not proxy those requests or store provider credentials in the
browser settings document.


Browser-to-SQLite import leaves `hearthland.external-consent.v1`,
`hearthland.external-consent-history.v1`, `hearthland.external-health.v1`, and
`hearthland.external-rate-limit.v1` in the originating browser. They do not
block farm import and are not copied into farm records or retired-source hashes.
Unknown application keys still block import for review. Host-authoritative
Census consent remains a separate versioned settings record; a browser grant
does not create or replace that host authorization.
