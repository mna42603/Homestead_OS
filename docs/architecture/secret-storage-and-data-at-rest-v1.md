# Secret storage and data-at-rest — V1

## Classified material

| Material | Storage rule | Backup/restore rule |
| --- | --- | --- |
| Account passwords | Argon2 verifier in the local database | Included only inside encrypted backups |
| Browser session tokens | Browser `sessionStorage`; SHA-256 digest in the database | Excluded and purged |
| Remote-backup and weather-provider credentials | Platform credential vault; database stores an opaque reference only | Excluded; reconnect after restore |
| Backup passphrases and recovery knowledge | Supplied at operation time; never persisted | Required from the holder to decrypt |
| Signing/release credentials | Never handled by the app runtime | Owner-only release boundary |

On Windows the selected vault is the OS credential facility exposed by the vetted `keyring` crate. Its entries are user-bound; moving a database to another Windows user or host does not move provider credentials. Rotating a weather or remote-backup credential overwrites the vault value behind its stable reference; deletion removes both the vault value and its database reference.

## Data at rest

V1 does **not** claim that its live SQLite database or attachment directory is application-encrypted at rest. The verified encryption boundary is the portable backup archive (`age` passphrase+scrypt) and its wrong-passphrase/corruption checks. The live host must therefore use supported OS full-disk encryption (BitLocker on Windows), a protected Windows account, and physical-host controls. The product must not describe the live database as encrypted merely because encrypted backups exist.

No custom cryptography, client-shipped master key, plaintext credential setting, support bundle, diagnostic, or log is an approved secret store. Lost-host recovery restores encrypted backups with a retained passphrase, then reconnects provider credentials under the new host user.
