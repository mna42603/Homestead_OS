# Windows signing and publication procedure — V1

Test signing uses a temporary non-exportable `CurrentUser` code-signing
certificate, referenced only by thumbprint. The fixture signs packaged helper
scripts with Authenticode and verifies every signer thumbprint; tampering fails.
Production mode requires `signtool.exe` to Authenticode-sign PE/MSI files and
uses a certificate-store/CI secret reference, never a PFX/private key in source,
logs, package, or artifact inventory. Timestamp URL, publisher subject,
certificate thumbprint/key reference, channel permission, and release manifest
are supplied by the production owner under #84/#88.

Rotate by adding the replacement certificate/key reference, publishing a
verification rehearsal, then retiring the prior reference after overlap.
Compromise response: withdraw affected channel manifests, revoke CI access,
rotate key/certificate, publish corrected signed artifacts, preserve local data,
and record a privacy-safe incident. Test self-signed status is allowed only in
fixture mode with expected thumbprint; production requires a trusted valid chain
and timestamp.