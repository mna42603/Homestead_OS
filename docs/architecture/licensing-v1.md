# Perpetual entitlement and offline delivery — V1

## Decision

Homestead OS V1 licenses one installation/farm for a perpetual major version.
The installed entitled version remains usable after support/update coverage ends.
Coverage affects only eligibility for releases published during the signed
coverage window; it never hides, deletes, encrypts, or blocks access to local
records, documents, backup, export, restore, or recovery.

The product verifies an Ed25519-signed entitlement locally using only a vendor
public key. No client carries a vendor private key, universal activation secret,
or cloud-account requirement. Price, legal terms, publisher identity, support
contact, and production key custody are external versioned release inputs.

## Stable IDs and signed envelope

The signed payload includes opaque `entitlementId`, `licenseId`,
`customerReference`, `installationId`, `farmId`, `productId`, `majorVersion`,
`issuedAt`, and `coverageEndsAt`. The envelope adds a rotating `keyId` and
base64 Ed25519 signature over the canonical serialized payload. Validation
requires the expected product, major version, installation ID, farm ID, trusted
public key, and signature. Modified, replayed-to-another-installation,
wrong-product, and wrong-major payloads fail closed.

An offline license file is this signed envelope in UTF-8 JSON. An activation
request is an unsigned, user-previewable JSON document containing only product,
major version, installation ID, farm ID, a generated request ID, and public host
summary. It contains no record payload, document, token, credential, or private
key. The owner-operated fulfillment process signs a validated request and
returns the entitlement file through a protected download or offline medium.

## Transfer, recovery, and delivery

One active installation/farm is represented by the signed binding. A transfer
creates a new signed entitlement bound to the new installation/farm and records
an owner support case; the old token is not treated as a remote wipe command.
If entitlement validation is unavailable or expired, recovery mode continues to
allow local records, backup/export/restore, and owner support evidence while it
shows a truthful release-eligibility state. A clock rollback cannot create a
new signed entitlement; release eligibility is evaluated against the signed
release publication date and signed coverage end date by the later release
worker.

V1 delivery is owner-operated protected download or offline media. Customer
self-service accounts/device portals are post-V1. Release/update packages have
their own signed-package trust domain; entitlement success never authorizes an
unsigned package, and signature failure never invalidates local data.

## Threat and privacy boundaries

The verifier rejects tampered payload/signature bytes, untrusted public-key
material, cross-product/major entitlement reuse, and cross-installation/farm
replay. It does not collect telemetry or automatically upload entitlement data.
Diagnostics expose only safe status/category/key ID; they exclude customer
reference, token bytes, filesystem paths, farm records, and credentials.
Private signing keys are held outside the repository and rotate by adding a new
trusted public key before retiring an old key under the production #84 process.