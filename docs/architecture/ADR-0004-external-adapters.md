# ADR-0004: External adapters and runtime network policy

- Status: Accepted
- Issue: #130

## Decision

All optional provider requests pass through `src/application/externalAdapters.ts`. The registry declares a provider's disclosure version, data classes, credential requirement, offline behavior, and permitted destinations. Invocation requires a matching persisted consent version, rejects an undeclared destination before `fetch`, and refuses all provider calls in demo mode. Each invocation carries a selected runtime; `browser-demo`, `offline-client`, and `test` runtimes are denied before the request is attempted.

The browser-local API client remains a same-origin/application-client transport, not an external provider adapter. `npm run check:network-boundary` rejects any other production source `fetch` caller.

## Initial migration inventory

| Surface | Current boundary | Follow-up owner |
| --- | --- | --- |
| Open-Meteo, NWS, Visual Crossing, Home Assistant, personal weather | `externalAdapters` | #108 consent UI and secure credential service |
| USDA hardiness, Census geocoding, USGS imagery | `externalAdapters` | #108 consent UI and Map setting disclosures |
| Local API | application client transport | #91 production adapter |

## Runtime behavior

- Demo: no provider invocation.
- Offline: providers report cached-read-only or unavailable behavior from metadata.
- Production: a provider requires an explicit, versioned consent record.
- Current Weather save, hardiness lookup, and aerial-map load actions capture that record immediately after their user-facing disclosure; #108 owns consolidated consent management and revocation UI through `revokeProviderConsent`.
- Secrets are not stored by this registry; credential storage remains #92.
- `externalProviderSummary` and `listExternalProviderSummaries` expose consent, request policy, health, stale age, and offline behavior without secret values.
## Request behavior

Each registered provider declares a timeout, one safe-read retry, a per-provider rate limit, and a stale threshold. The adapter propagates caller cancellation, retries only `GET`/`HEAD` transport failures and temporary `429`/`5xx` responses, and records health without credentials. Provider queries expose the last attempt, last success, stale age, and configured offline behavior; malformed diagnostic state is replaced rather than trusted.