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


Provider consent decisions are stored as farm-scoped `external-provider-consent`
settings records in SQLite (`external-consent:{provider}:{farm}`). Grant and
revocation use the authenticated data-platform transaction path, require a
household manager, and reject unknown providers or disclosure versions. Census
address lookup continues to enforce the saved host consent before any outbound
request.

On signed-in startup, Homestead OS loads those records first. If a provider has
no server consent record and this browser still has a matching
`hearthland.external-consent.v1` grant, that grant is copied once into SQLite.
An existing server record always wins, including a revocation; empty or stale
browser storage never overwrites it. Browser consent history, health, and
rate-limit keys remain local diagnostics. Demo and hosted-demo builds stay
browser-local and do not write farm consent records.

If the local service is restarting or otherwise unreachable, the signed-in app
shows a reconnecting/retry state and does not fall back to default browser
settings.
