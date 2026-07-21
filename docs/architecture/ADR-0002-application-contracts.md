# ADR-0002: Application commands, queries, policies, ports, and errors

- Status: Accepted
- Date: 2026-07-20
- Issue: #128
- Depends on: ADR-0001 (#126) and bounded-context ownership contract (#127)

## Decision

Homestead OS features use one versioned application-facing contract in every runtime:

~~~text
domain rules -> application commands/queries/policies -> ports -> adapters -> UI and platform shells
~~~

React components and platform shells may collect input and render results. They do not choose an authoritative store, perform authorization, invent retry behavior, or translate domain failures ad hoc. Production SQLite/local API, browser-local demo, tests, file services, offline clients, and external providers implement ports behind the same command, query, result, and error shapes.

The TypeScript source of truth is `src/application/contracts.ts`. `application.v1` is the wire and in-process contract version. Breaking changes require a new version and an explicit compatibility adapter.

## Command envelope

Every mutation carries:

- command name, operation ID, and idempotency key;
- authenticated account and acting participant IDs;
- installation and farm context plus optional subordinate property/business scope;
- client, device, and runtime identity;
- target record ID and expected record version;
- correlation and optional causation IDs;
- requested timestamp and typed payload.

The service derives permissions from authoritative membership and policy state. IDs in the envelope are claims to validate, never authorization by themselves. An idempotency key is scoped by installation, farm, account, and operation meaning. A repeated accepted command returns the original result with `replayed: true`; it does not repeat the domain mutation.

## Query envelope

Every query carries actor, context, client, permission scope, typed filters, ordered sort terms, opaque cursor/limit, requested projections, and freshness requirements. Adapters apply the farm and permission predicate before pagination. Cursors are adapter-owned opaque values; consumers do not infer record identity or authorization from them.

An authoritative query reads the owner identified by #127. `allow-stale` permits a declared projection/cache within `maxAgeSeconds`; it never makes the cache authoritative. Fields excluded by permission are omitted or rejected according to the named projection contract, not silently populated from another store.

## Ports and adapter rules

- Ports describe application capabilities, not storage technology or UI pages.
- Repository ports expose context-scoped versioned records and stable pagination. Service/workflow ports expose cross-owner use cases.
- Adapters declare contract version, runtime, commands, queries, and offline support.
- API and in-process adapters receive and return JSON-equivalent envelopes. The local API may add transport status/headers but cannot change application codes or payload meaning.
- Browser demo, in-memory test, and future production adapters run the same exported adapter contract suite.
- A UI imports an application interface or composition-root binding; it does not select `localStorage`, SQLite, HTTP, or a provider directly.
- Adapter exceptions become `storage.failed`, `service.unavailable`, or another registered error. Raw database/provider errors do not cross the port.

The Task/Calendar slice proves the seam without replacing the current domain authority: `createTaskCalendarApplication` validates attribution, context, policy, idempotency, and stable errors; `BrowserTaskCalendarAdapter` delegates accepted completion to the existing Task/Calendar workflow; `MemoryTaskCalendarAdapter` is a deterministic test implementation. #129 will define transaction/outbox behavior behind this same port, and #91 will add the SQLite/API adapter.

## Policy interfaces

Application services evaluate separate deny-capable ports for:

1. authorization and record/field scope;
2. module and capability enablement;
3. external-service consent for a named provider and purpose;
4. sensitive-action elevation/reauthentication;
5. offline support for the requested operation.

All applicable decisions must allow the request. UI visibility is advisory; the application service repeats enforcement. Missing consent returns `consent.provider-required`; offline inability returns `offline.unsupported`; sensitive actions without current elevation return `elevation.required`.

## Stable errors

Errors use a versioned shape: code, safe message, retryable flag, field errors, non-secret structured details, and correlation ID.

| Code | Meaning |
|---|---|
| `validation.failed` | Envelope or payload is invalid |
| `authorization.denied` / `context.denied` | Actor or farm scope is not allowed |
| `record.not-found` | Visible target does not exist |
| `record.conflict` | Current state prevents the operation |
| `record.stale-version` | Expected version does not match |
| `operation.duplicate` | A different/unsupported duplicate cannot be replayed |
| `service.unavailable` | Required adapter/provider is unavailable |
| `storage.failed` | Authoritative persistence failed |
| `migration.required` | Schema/contract upgrade is required |
| `offline.unsupported` | Operation cannot safely run offline |
| `consent.provider-required` | Required provider consent is absent |
| `elevation.required` | Recent sensitive-action authentication is absent |

Transport mappings are conventional only: validation 400, authentication/authorization 401/403, missing 404, duplicate/conflict/stale 409, migration 426, unavailable 503, and storage 500/503. Callers branch on application code, never message text or HTTP status alone.

## Route and capability integration

Each callable route declares module ID, capability ID, supported clients, commands, and queries. The composition root validates these bindings against the shared settings/capability registry. Demo and feedback targets describe presentation/collection surfaces; they do not bypass application policies. Shared displays receive a restricted client identity and the same policy checks. A disabled route may be hidden, but direct command invocation still returns a policy error.

## Compatibility and consequences

- Additive optional fields may remain within `application.v1`; removed, renamed, or semantically changed fields require a new contract version.
- Adapters reject unsupported newer contracts with `migration.required` and preserve correlation metadata.
- Result record versions are opaque strings. Consumers compare for equality and pass them back; only the owner assigns meaning.
- Idempotency retention, durable operation storage, atomic Task/Calendar writes, journal publication, leases, retries, and conflict repair are intentionally assigned to #129.
- This phase does not migrate browser records, create a speculative universal repository, or implement provider/network composition assigned to #130.
