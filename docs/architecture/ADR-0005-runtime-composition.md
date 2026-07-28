# ADR-0005: Runtime composition and network selection

- Status: Accepted
- Issue: #130

## Context

Homestead OS uses the same application contracts across desktop production, browser demo, offline, and test execution. A runtime must not gain network access merely because a provider implementation exists in the bundle.

## Decision

`runtimeKindFor` derives the application runtime from the build mode, and `composeRuntime` owns the network policy for each `RuntimeKind`. `invokeExternalAdapter` receives a runtime explicitly (or the current build runtime) and evaluates that policy before consent, destination validation, rate limiting, or `fetch`.

| Runtime | External adapters | Same-origin API | Composition |
| --- | --- | --- | --- |
| `desktop` / `production-api` | Allowed only through declared providers | Allowed | Production adapter composition |
| `browser-demo` | Denied | Denied | Synthetic fixtures and demo isolation |
| `offline-client` | Denied | Denied | Prepared/cached data only |
| `test` | Denied | Denied | Injected adapter behavior only |

The browser-local API is an application transport, not a provider adapter. It remains the sole documented direct `fetch` exception and is checked by `npm run check:network-boundary`.

## Consequences

- A provider call in demo, offline, or test runtime fails before data can leave the device.
- New runtime kinds must declare network behavior in `composeRuntime` before use.
- New provider integrations must use `invokeExternalAdapter`; the boundary check rejects other production `fetch` callers.
- Credential values are never part of runtime composition or provider summary queries.