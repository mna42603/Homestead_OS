# Homestead OS Coding Agent Instructions

These instructions apply to Codex and other coding agents working in this repository.

## Start here

Before selecting or implementing work:

1. Read this file.
2. Read `README.md`.
3. Read the selected GitHub issue and linked dependencies.
4. Read the relevant architecture and development documents.
5. Read `docs/development/SELF_HOSTED_CI.md` before changing workflows, tests, automation, packaging, or release behavior.

## Product and architecture rules

- Homestead OS is local-first.
- Do not add telemetry, remote fonts, cloud dependencies, or external integrations without an approved story.
- Preserve the accepted host/client trust boundaries and architecture decision records.
- Do not compile machine-specific storage paths into the application.
- Treat farm, household, camera, network, animal, financial, location, and operational data as private.
- Do not log secrets, credentials, private data, or sensitive filesystem paths.
- Keep frontend and Rust validation working after each coherent change.

## CI and cost policy

Routine automated validation must use the repository-scoped self-hosted Windows GitHub Actions runner defined in `docs/development/SELF_HOSTED_CI.md`.

- Workflows should use explicit labels such as `[self-hosted, Windows, X64, homestead-os]`.
- Do not use `ubuntu-latest`, `windows-latest`, `macos-latest`, or another GitHub-hosted runner for routine work without explicit owner approval.
- Do not create an automatic fallback to a hosted runner.
- If the self-hosted runner is offline, allow jobs to queue and run the same checks locally.
- Treat all workflow code as code executing directly on the owner’s Windows machine.
- Do not expose unrelated personal files, network shares, NAS credentials, farm records, or production secrets to the runner.

## Required validation

Run the checks relevant to the change:

```powershell
npm.cmd install
npm.cmd run build
npm.cmd run test
cargo fmt --check
cargo test --workspace
```

Run Clippy when supported by the current codebase and relevant to the change:

```powershell
cargo clippy --workspace --all-targets -- -D warnings
```

Document any check that could not be run and why.

## Delivery behavior

- Work from a GitHub issue.
- Inspect active branches and pull requests before duplicating work.
- Make coherent, reviewable changes.
- Add or update tests.
- Update documentation when behavior, setup, architecture, storage, security, or operations change.
- Do not publish releases, create paid infrastructure, use production credentials, or enable hosted CI without explicit approval.

## Human review gates

Stop and request a decision before:

- selecting or enabling a paid vendor or hosted runner;
- adding recurring infrastructure cost;
- changing the local-first privacy model;
- performing destructive migration or deletion without a verified rollback path;
- using production credentials or accessing private infrastructure;
- publishing an installer, release, or external deployment;
- running untrusted external pull-request code on the self-hosted runner.
