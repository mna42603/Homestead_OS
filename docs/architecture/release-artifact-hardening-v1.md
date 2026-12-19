# Windows release artifact hardening — V1

The Windows package builder runs `scan-windows-release.ps1` before it writes the
package manifest. The scanner is deny-by-default: only the executable, bundled
UI, explicit lifecycle scripts, installer/uninstaller, optional WebView2 runtime,
and generated metadata are admitted. It rejects source, source maps, database
or backup files, repository/dev configuration, certificate/key material, and
unexpected payload paths. It verifies bounded file size and scans installer and
metadata text for concrete private-key/cloud-access-key patterns. Minified
third-party JavaScript is not content-grepped because generic token-shaped
strings are not a reliable secret signal; source maps and source files are
instead categorically rejected.

A successful scan emits a privacy-safe file inventory (relative path, bytes,
SHA-256) and a Cargo dependency inventory/SBOM. The builder also produces a
versioned archive checksum and refuses to overwrite a release version. These
are provenance inputs, not a claim that code obfuscation, minification, or a
checksum replaces Authenticode. Private signing keys, production credentials,
and legal license dispositions never enter the package or scanner logs.

CI/release review must run a known-bad fixture through the scanner, retain the
inventory/SBOM/checksums with the release record, and resolve any vulnerability
or third-party license finding before publication. Production signing and
publisher-key custody remain #84 owner-boundary work.