# Repository governance

Automated controls: PR template, CODEOWNERS ownership map, dependency-update configuration, security reporting policy, ADR index, architecture exception process, and CI workflows. Release changes require a changelog/release note and verified tag/release evidence.

## Owner configuration checklist

These GitHub-hosted controls cannot be truthfully enabled from a local checkout. Configure them once for `main`:

1. Require pull requests; block direct and force pushes, deletion, and branch creation bypass.
2. Require the CI checks from #61 and require branches to be current before merge where available.
3. Require at least one non-author approval; dismiss stale approvals; block unresolved conversations and draft PRs.
4. Restrict who can bypass protections; disable automated direct pushes to `main`.
5. Protect release tags and limit release administration to the listed owner group.
6. Enable private Security Advisories and secret scanning/dependency alerts when available.

Record emergency bypasses with incident, owner, expiry, and follow-up issue in the PR or issue timeline.