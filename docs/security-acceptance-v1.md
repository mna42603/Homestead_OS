# Security V1 acceptance evidence

This record is the repeatable, in-repository portion of the Commercial V1
security acceptance gate.

## Verified controls

| Control | Evidence |
| --- | --- |
| Authentication, lockout, recovery, elevation, session lifecycle | `cargo test -p core-api` exercises the auth and context controls. |
| Credential storage and browser migration | `src/WeatherSettings.secretStorage.test.ts` and `src/settingsIntegration.test.ts`; legacy browser weather API keys are erased on read and are not returned to the UI. |
| Encrypted backup/restore rejection paths | Core API backup and restore tests cover encrypted round trips, incorrect credentials, corrupt bundles, unsafe paths, and partial files. |
| Local API exposure | Core API tests verify loopback binding, untrusted-origin rejection, response hardening, and storage-path suppression. |
| Security history | `security_events::tests::event_rows_store_only_safe_taxonomy_fields` verifies the event schema uses taxonomy/outcome fields instead of secret payloads. |
| Production and demo client artifacts | `npm run typecheck`, `npm run build`, and `npm run build:demo`. |

## Operational boundary

The automated acceptance gate cannot prove Windows service installation or the
Windows credential-store behavior under a separate interactive user. Those
physical checks remain the explicitly tracked owner action in #61/#237. The
repository uses the operating-system credential vault and per-user data path;
the required runner/service proof must be recorded before release sign-off.

Connected preview DNS, tunnel, and tester rollout are likewise tracked outside
this automated gate in #89 and #138–#141. Production signing, release identity,
and approved legal terms remain the owner release inputs in #84/#88.
