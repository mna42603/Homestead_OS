# Durable background-job contract v1

- Version: `background-job.v1`
- Owner: authoritative application service, with one registered subsystem owner per job type
- Issue: #129

## Ownership registry

| Job type | Sole owner | Trigger/output boundary |
|---|---|---|
| Recurrence roll-forward | Scheduling | Materializes future Task/Calendar occurrences from committed schedule state |
| Hazard polling | Hazards | Calls consented adapters and records normalized observations/alerts |
| Backup | Backup | Produces verified database/file manifests at a journal position |
| Sync | Sync | Exchanges authorized journal facts and records peer cursors/conflicts |
| Search indexing | Search | Updates the rebuildable index from journal entries |
| Scheduled reports | Reporting | Produces versioned reports from an authorized snapshot |
| Imports | Import/Migration | Validates, checkpoints, applies, and reports bounded import batches |
| Updates | Updates | Checks, downloads, verifies, stages, and activates signed releases |
| Sensor ingest | Sensors | Polls/receives provider facts and normalizes accepted observations |

Notifications consume delivery requests through their own durable delivery worker under the same job/lease rules. No domain module, React page, service worker, kiosk, or client creates a second scheduler for these duties.

## Durable job record

A job stores version, stable ID, optional farm partition, type, registered owner, dedup key, typed/versioned payload, state, priority, attempt count, retry policy, `runAfter`, lease, cancellation request, safe last error, timestamps, and correlation/causation/audit references where applicable.

States are `queued`, `running`, `retry-wait`, `succeeded`, `cancelled`, and `dead-letter`. Terminal records remain available under a bounded operational/audit retention policy. Payloads reference secrets by protected secret ID; credentials and tokens are never copied into job rows or errors.

Enqueue is idempotent for the owner, partition, job type, and dedup key while an active job exists. A new generation uses a new stable job ID/dedup generation. Jobs that create authoritative records use their own durable operation IDs so a worker crash after commit cannot duplicate effects.

## Claim, lease, and single-run behavior

Workers atomically claim one eligible job with a compare-and-swap update. Eligibility means due queued/retry-wait work or running work whose lease has expired. Claim assigns a unique lease token, worker ID, acquisition/heartbeat/expiry timestamps, and increments the attempt.

- Only the current unexpired lease token may heartbeat, succeed, fail, or acknowledge cancellation.
- A second worker cannot claim an unexpired lease.
- Heartbeats extend a bounded lease; they do not hide permanently stuck work.
- After process/host restart, an expired running lease is eligible for recovery.
- Recovery repeats the idempotent operation or reconciles its committed operation record before new side effects.
- Long work checkpoints durable progress and releases/reclaims between bounded units where safe.

SQLite claims use a short transaction and a conditional update on current state/lease expiry. Selecting a row and later updating it without a predicate is not a valid claim.

## Retry and failure

Retryable failures use bounded exponential backoff with configured jitter in production and an absolute maximum delay. Provider `Retry-After`, offline policy, maintenance windows, and rate limits may extend `runAfter`. Invalid payloads, unsupported schema, revoked consent, authorization loss, signature failure, and non-retryable safety conflicts do not spin.

After `maxAttempts`, the job enters `dead-letter`, emits health/audit evidence, and becomes visible to diagnostics and an authorized retry/repair workflow. Retrying a dead letter creates an audited new generation or explicitly resets it after the root condition is resolved.

Worker shutdown stops new claims, requests cooperative cancellation of interruptible work, checkpoints progress, and allows leases to expire safely. A forced process death relies on lease expiry and idempotent recovery.

## Cancellation

Cancellation is durable and cooperative. Queued/retry-wait work moves directly to `cancelled`. Running work records `cancelRequestedAt`; the lease owner checks at safe boundaries, avoids new side effects, cleans staged resources, and acknowledges cancellation. If the authoritative mutation already committed, cancellation does not roll it back silently; a separate compensating/correction command is required.

Backup, import, update activation, and other safety-critical phases declare cancellable boundaries. A UI close, navigation, logout, or React unmount never cancels durable work unless the user invoked an authorized cancellation command.

## Health and audit

Health exposes counts and oldest age by state/type/owner, lease age, retry rate, dead letters, last success, checkpoint progress, and safe error codes. Logs carry job, operation, correlation, and causation IDs with secrets redacted.

Enqueue, claim/recovery, cancellation, terminal failure, privileged retry, and safety-relevant completion produce audit evidence. Routine heartbeats remain operational telemetry rather than high-volume audit facts.

## Runtime rules

The Homestead Host owns the production worker supervisor. Desktop/browser/PWA/shared-display clients submit commands and render job status; they do not own production timers. Browser demo may use an explicitly labeled in-memory simulation and makes no durability claim. External providers are always called through the consent-aware network boundary from #130.
