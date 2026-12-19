# Homestead OS Self-Hosted CI Policy

## Decision

Routine Homestead OS continuous-integration work must run on a repository-scoped self-hosted Windows runner rather than consuming GitHub-hosted Actions minutes.

GitHub-hosted runners such as `ubuntu-latest`, `windows-latest`, and `macos-latest` are not approved as the default for routine builds, tests, formatting, analysis, or packaging. Adding one later requires explicit repository-owner approval and a documented reason.

### Owner-approved hosted Windows exception (2026-08-08)

No repository-scoped `homestead-os` runner was registered when the Windows
recovery and V1 validation queues were blocked. The repository owner explicitly
approved moving those jobs to `windows-latest` so required Windows coverage can
run and pull requests are not left indefinitely queued. This is a direct runner
selection, not an automatic fallback; restore the self-hosted labels only after
the repository-scoped runner has been registered, secured, and verified.

### Approved exception: repository secret scan

On 2026-12-04 the repository owner approved `.github/workflows/secret-scan.yml`. That workflow is the only job that uses `ubuntu-latest`. It installs checksum-pinned gitleaks 8.30.1 for Linux and scans full git history with values redacted. The self-hosted runner is Windows, so this read-only scan cannot use that Linux install step there. The workflow permission is `contents: read`. It does not receive repository secrets, and it is not a fallback for build, test, format, analysis, or packaging. Those jobs stay on `[self-hosted, Windows, X64, homestead-os]`.

## Required runner labels

Workflows should target an explicit label set such as:

```yaml
runs-on: [self-hosted, Windows, X64, homestead-os]
```

If the runner is offline, the workflow must remain queued. It must not silently fall back to a GitHub-hosted runner.

## Runner responsibilities

The Windows runner must support the repository’s normal validation commands:

```powershell
npm.cmd install
npm.cmd run build
npm.cmd run test
cargo fmt --check
cargo test --workspace
```

When relevant, it must also support:

```powershell
cargo clippy --workspace --all-targets -- -D warnings
```

The installed toolchain must include:

- Git
- Node.js 20 or newer
- npm
- stable Rust and Cargo
- the Windows build tools required by repository dependencies
- PowerShell

Toolchain versions should be documented and kept reproducible.

## Service and recovery behavior

- Register the runner at repository scope unless broader scope is explicitly approved.
- Use the supported GitHub Actions runner service installation so the runner reconnects after Windows restarts.
- Document installation, service start/stop, runner updates, token rotation, removal, and recovery.
- Verify that a Windows restart does not require an interactive user login for the runner to reconnect.
- When the runner is unavailable, Codex and developers must run the same checks locally and record the results.

## Security rules

A self-hosted runner executes workflow code directly on the host computer.

- Prefer a dedicated non-administrator Windows account.
- Use a dedicated runner directory that contains no unrelated private files.
- Do not expose network shares, farm records, camera credentials, NAS credentials, SSH keys, browser profiles, or personal documents to the runner account unless explicitly required.
- Do not execute untrusted pull requests from forks or unknown contributors without explicit approval.
- Do not provide repository secrets to workflows triggered by untrusted code.
- Keep runner scope limited to `mna42603/Homestead_OS` unless broader use is explicitly approved.
- Pin or carefully review third-party GitHub Actions before use.

## Cost controls

- No routine workflow may use a GitHub-hosted runner by default.
- Do not configure automatic hosted-runner fallback.
- Cancel obsolete workflow runs for the same branch or pull request where appropriate.
- Keep caches bounded.
- Avoid retaining large binaries unless they are needed for a defined test or release process.
- Use short artifact retention periods.
- Publishing installers, releases, or external artifacts requires an explicit release decision.

## Workflow requirements

Routine pull-request and branch validation should include, as applicable:

1. Restore Node and Rust dependencies.
2. Build the React frontend.
3. Run frontend tests.
4. Check Rust formatting.
5. Run Rust workspace tests.
6. Run Clippy with warnings treated as errors once the existing codebase supports it consistently.
7. Fail the workflow on any required check failure.
8. Use concurrency settings to cancel superseded runs for the same pull request when safe.

Example runner selection:

```yaml
jobs:
  quality:
    runs-on: [self-hosted, Windows, X64, homestead-os]
    steps:
      - uses: actions/checkout@v4
      - name: Install frontend dependencies
        run: npm.cmd install
      - name: Build frontend
        run: npm.cmd run build
      - name: Test frontend
        run: npm.cmd run test
      - name: Check Rust formatting
        run: cargo fmt --check
      - name: Test Rust workspace
        run: cargo test --workspace
```

This is illustrative. The implemented workflow must match the repository’s actual dependency and caching requirements.

## Manual verification

Before considering self-hosted CI complete:

1. Push a test branch and confirm the job is assigned to the labeled Homestead OS runner.
2. Confirm no routine job targets a GitHub-hosted runner label.
3. Restart Windows and confirm the runner reconnects automatically.
4. Stop the runner service and confirm new jobs queue instead of falling back to hosted compute.
5. Restart the service and confirm queued work resumes.
6. Confirm logs do not disclose credentials, sensitive local paths, or private homestead data.

## Human review gates

Stop for owner review before:

- enabling GitHub-hosted runners;
- introducing paid CI or build services;
- expanding runner scope to other repositories or an organization;
- granting access to production credentials or private infrastructure;
- publishing releases or installers automatically;
- running untrusted external contributions on the self-hosted machine.
