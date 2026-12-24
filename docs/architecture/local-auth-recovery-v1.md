# Local authentication and recovery — V1

Homestead OS has no cloud identity service. The Rust host binds its API to loopback by default; `HOMESTEAD_BIND` can select another validated IP address when an operator explicitly opts in. An approved LAN or remote browser reaches it only through the separately configured private network or HTTPS proxy described in the network setup guidance. Creating the first owner account requires the host bootstrap token and is committed in one SQLite `BEGIN IMMEDIATE` transaction so concurrent requests cannot create two owners.

## Sessions

Passwords are verified with Argon2 and never stored or returned in plaintext. A successful sign-in receives a random 256-bit bearer token; only its SHA-256 digest is stored locally. Sessions expire after 30 days, are attributed to an account and opaque session identifier, and are removed at sign-out, account deactivation, restore, password rotation, or explicit revocation. The token is kept in browser `sessionStorage`, so closing that browser session removes its local copy.

The signed-in person can list their sessions, revoke any one, or sign out everywhere. Password rotation requires the existing password and revokes all other sessions. Five failed sign-ins for a username cause a 15-minute local lockout; messages do not disclose whether an account exists.

## Sensitive actions and recovery

Account creation/deactivation and restore application require a fresh password elevation lasting ten minutes. A different elevated owner can reset another owner account; this activates the recovered account, replaces its password verifier, and revokes its sessions. Password changes, owner resets, and deactivation commit together with session revocation.

An active owner can enroll a single-use recovery key through Accounts after confirming their current password. The service generates 256 random bits using the existing random source and returns the key once; only its SHA-256 verifier is stored. Status queries return a boolean, never the key or verifier. Creating a replacement immediately invalidates the previous key. The UI keeps the returned key only in component memory until the owner hides it or leaves the page.

The sign-in page accepts a username, previously enrolled key, and new password. A valid key resets only its existing active owner account, with no change to identity, permissions, farm records, or other accounts. Key consumption, password replacement, and revocation of all sessions occur in one transaction. Concurrent replay has one winner; a failed transaction retains the usable key. Five failed recovery attempts cause a 15-minute recovery lockout separate from password sign-in. Unknown accounts and unavailable keys receive the same message.

Password changes, owner resets, role changes, and deactivation invalidate the account's key. Verifiers are purged from encrypted backup snapshots, and full restore clears them rather than resurrecting old keys. Enroll a new key after a password change or full restore. A backup restores its saved password verifiers; its passphrase alone cannot recover a forgotten account password. A sole owner without a previously saved key or another owner has no supported password reset path; no unauthenticated bypass is provided.

## Operational checks

- Verify sign-in, sign-out, session revocation, and password rotation on a second approved browser/device before UAT.
- Confirm sensitive actions request a fresh password after elevation expires.
- If recovery is required, have a second owner perform it from an elevated session; do not share passwords or bearer tokens.
- Keep the host private: do not publish the local API with public port forwarding.
