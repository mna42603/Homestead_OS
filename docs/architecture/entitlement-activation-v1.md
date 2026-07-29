# Offline entitlement activation and recovery — V1

`POST /api/entitlement/import` is owner-only and requires a recently elevated
session. It reads the expected installation/farm binding, public verification
key, and major version from protected local configuration; an import request
cannot choose those values. A valid signed envelope is stored only in the OS
credential vault under an opaque entitlement reference. SQLite retains only the
reference, stable IDs, coverage status/date, and a safe append-only audit row.
The raw envelope, customer reference, keys, and operational farm data are not
put in diagnostics or audit history.

`GET /api/entitlement` reports only current/expired/recovery state and the
non-negotiable data-access guarantee. Missing, invalid, revoked, cloned, or
wrong-bound entitlements become a clear `invalid-recovery` state; they never
hide/delete/encrypt data or block backup, export, restore, or recovery. Coverage
expiry is likewise only release/support eligibility. Clock rollback cannot
produce a new signature and release eligibility is determined against signed
coverage/publication rules.

Transfer is an owner support workflow: generate a new binding for the target
installation/farm and record a privacy-safe transfer case. It transmits no
operational farm records. The replacement entitlement is then imported locally;
the old host remains data-recoverable. Production public key/certificate chain
is rechecked at #88; test signing never ships a private key.