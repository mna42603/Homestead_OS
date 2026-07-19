## Linked issue

Closes #

## Scope classification

- [ ] This pull request implements a requirement explicitly admitted by #158.
- [ ] This pull request does not add an unrelated capability or harden a post-v1 prototype feature.
- [ ] Any adjacent request discovered during implementation was linked or created under #159 instead of expanding this pull request.

**Exact #158 requirement or approved scope exception:**

**Explicit exclusions:**

**Post-v1 requests discovered or linked:**

## Implementation summary

Describe the bounded user outcome and the authoritative services, repositories, routes, records, or platform behavior changed.

## Architecture alignment

- authoritative record owner and bounded context
- commands, queries, ports, adapters, routes, and capabilities changed
- transaction, expected-version, idempotency, audit, and background-job behavior
- external-service consent and network behavior
- no new direct authoritative component persistence
- no duplicate shared authority

## Data and migrations

- schema/storage changes
- stable-ID behavior
- migration and repeated-migration behavior
- rollback, compatibility, corruption, and repair considerations

## Security and privacy

- authentication and authorization impact
- secrets, credentials, logs, and diagnostic redaction
- network listeners and outbound calls
- sensitive data and context boundaries

## Demo parity

Choose one and explain:

- [ ] Demo updated with safe synthetic data
- [ ] Demo explanation updated because the capability cannot operate safely in preview
- [ ] No demo impact

## Validation evidence

List exact commands and exact results. Do not write only “tests pass.”

- [ ] formatting/linting
- [ ] TypeScript type check
- [ ] frontend tests
- [ ] Rust formatting, Clippy, and tests where applicable
- [ ] migration/repeated-migration tests where applicable
- [ ] production build
- [ ] demo build and isolation checks where applicable
- [ ] accessibility/responsive checks
- [ ] security/dependency checks
- [ ] Windows package/platform checks where applicable

## Rollback and recovery

Describe how the change can be disabled, rolled back, repaired, or recovered without losing authoritative user data.

## Product-owner acceptance

Describe the visible workflow to test and the expected result. Product-owner approval validates intent and usability; it does not replace technical review and CI evidence.
