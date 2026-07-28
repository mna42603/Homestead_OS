# Security incident response — V1

Homestead OS has no silent telemetry or external incident upload. The owner reviews local security history and the existing privacy-safe support bundle before deciding what to share.

## Immediate actions

| Situation | First action | Recovery |
| --- | --- | --- |
| Suspicious sign-in or lost device | Sign in from a trusted device, revoke the listed session or sign out everywhere, rotate the password | Review local security history; deactivate the account if needed |
| Lost owner credential | A different elevated owner performs the documented owner recovery reset | The reset revokes target sessions and does not alter records or permissions |
| Exposed host or service | Disconnect public forwarding, retain the host for review, rotate credentials | Re-enable only loopback/private VPN or a verified HTTPS proxy configuration |
| Provider credential exposure | Delete/rotate the credential through the protected local setting | Reconnect the provider; the database contains only a reference |
| Stolen backup | Rotate affected provider credentials and account passwords | Encryption requires the backup passphrase; retain a clean encrypted backup and follow the disaster-recovery runbook |
| Data corruption | Stop writes, run diagnostics, create/verify a recovery backup, then use restore/rollback | Inspect the privacy-safe support bundle; never send raw database, attachments, tokens, or passphrases |
| Release/update compromise | Do not install or distribute the candidate | Preserve the artifact/check results and use the owner-only signing/release boundary in #84/#88 |

Security history contains timestamps, safe event type/severity/outcome, and opaque actor/session references. It intentionally excludes passwords, bearer tokens, provider credentials, recovery material, attachment/private-record contents, host paths, and detailed network data.
