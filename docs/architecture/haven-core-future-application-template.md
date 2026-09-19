# Haven Core integration template for future applications

Use this template when Avaloom, Photo/Photo Audit, Paper Trader/Trading, or another Haven Creek application receives a GitHub repository.

## Dependency
Do not implement an application-specific trust/sync stack. Depend on the accepted Haven Core contracts/reference implementation tracked from Homestead OS platform epic #342 and its HAVEN-01..09 sequence.

## Consumer story template
### Outcome
Integrate <APPLICATION> as an independent Haven Core consumer while preserving ownership of its own business domain.

### Required
- stable application/service-instance identity
- explicit owner-approved enrollment
- declared provided/requested capabilities
- authentication independent of LAN/Tailscale presence
- encrypted authenticated sessions
- versioned Haven Contracts
- no direct database access to another Haven application
- narrow resource authorization
- audit without secret/private-payload leakage
- protocol/schema compatibility negotiation
- revocation/key rotation behavior
- idempotent operation/event handling
- offline queue/sync only where the product actually requires it
- application domain logic remains outside Haven Core

### Security acceptance
Same-LAN or same-Tailnet presence grants no permission. Unauthorized capabilities are denied. Revocation blocks future authorized communication. Replays do not duplicate authoritative work. No shared master secret or embedded permanent cross-app credential.

### Codex stop condition
If integration requires copying Homestead security/sync internals, importing Homestead domain code, inventing a second shared-contract vocabulary, or directly querying another app's database, stop and report a Haven Core boundary/contract gap.

## Suggested application-specific capability planning
### Avaloom
Declare only the content/workflow capabilities actually needed. Do not grant broad Homestead access merely because both are Haven Creek products.

### Photo / Photo Audit
Prefer Attachment/Image metadata, immutable audit evidence, provenance and narrowly scoped identity/context references. Original media transfer uses Haven attachment primitives and hashes rather than database coupling.

### Paper Trader / Trading
Keep financial/trading records and credentials strongly isolated. Cross-app capabilities should be exceptionally narrow; farm/household/camera applications receive no implicit trading access. Never reuse a general Haven device identity as brokerage authorization.

## Repository bootstrap
When a new repo is created:
1. copy/adapt this consumer contract into its architecture docs;
2. add an AGENTS.md instruction that Haven Core security/contracts are authoritative;
3. create one parent Haven Core integration issue plus dependency-ordered child stories only as needed;
4. link back to the canonical Haven Core architecture and accepted protocol version;
5. run the cross-app enrollment/deny/revoke/version/idempotency acceptance journey before calling integration complete.
