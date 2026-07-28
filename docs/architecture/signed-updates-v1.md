# Signed Windows updates and offline import — V1

A release manifest binds the stable channel, product, Windows/x64 target, version,
schema version, publication time, withdrawal flag, and SHA-256 of the package
manifest. The test fixture serializes that manifest in an Authenticode-signed
helper script; offline import verifies the expected signer, parses only the
signed payload, rejects wrong channel/product/platform/architecture/withdrawal,
blocks schema downgrade, and verifies package-manifest integrity before any
staging. Production uses the #84 signtool/certificate channel for PE and
manifest/catalog signing rather than fixture mode.

No update auto-installs. The existing stage hook requires a healthy local
service, free space, and leaves the running installation/data untouched until a
future signed installer activation checkpoint. Failed download/import/check
leaves only disposable files; unsupported downgrade or locked/full storage is
rejected before mutation. Backup/restore remains the recovery authority for
migration/install faults.