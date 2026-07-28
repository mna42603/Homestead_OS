# Local authentication and recovery — V1

Homestead OS has no cloud identity service. The Rust host binds its API to loopback; an approved LAN or remote browser reaches it only through the separately configured private network or HTTPS proxy described in the network setup guidance.

## Sessions

Passwords are verified with Argon2 and never stored or returned in plaintext. A successful sign-in receives a random 256-bit bearer token; only its SHA-256 digest is stored locally. Sessions expire after 30 days, are attributed to an account and opaque session identifier, and are removed at sign-out, account deactivation, restore, password rotation, or explicit revocation. The token is kept in browser `sessionStorage`, so closing that browser session removes its local copy.

The signed-in person can list their sessions, revoke any one, or sign out everywhere. Password rotation requires the existing password and revokes all other sessions. Five failed sign-ins for a username cause a 15-minute local lockout; messages do not disclose whether an account exists.

## Sensitive actions and recovery

Account creation/deactivation and restore application require a fresh password elevation lasting ten minutes. A recovery reset is deliberately limited to a *different* elevated owner resetting another owner account; it activates the recovered account, replaces its password verifier, and revokes its sessions. It cannot create an owner, broaden permissions, alter data, or bypass the sole-owner password. A sole owner must use their retained local recovery procedure/verified backup rather than receiving an unsafe automatic privilege grant.

## Operational checks

- Verify sign-in, sign-out, session revocation, and password rotation on a second approved browser/device before UAT.
- Confirm sensitive actions request a fresh password after elevation expires.
- If recovery is required, have a second owner perform it from an elevated session; do not share passwords or bearer tokens.
- Keep the host private: do not publish the local API with public port forwarding.
