# Self-hosted Windows runner

Routine V1 validation uses only the repository-scoped labels `self-hosted`, `Windows`, `X64`, and `homestead-os`; it has no hosted fallback. Use a dedicated least-privileged Windows account and directory with no farm data, browser profile, production credentials, or network shares. Register the runner only for `mna42603/Homestead_OS` and run it as a Windows service.

Before enabling required checks, verify Node 20+, pnpm 10, stable Rust/Cargo, Git, PowerShell, and Visual C++ Build Tools. From a clean checkout run `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm test`, `cargo fmt --check`, and `cargo test --workspace`. Confirm restart reconnects the service, queues jobs while offline without hosted fallback, and rotate/remove the registration token if the machine is retired.

Do not allow untrusted fork workflows on this runner. Keep logs and artifacts free of credentials, private records, paths outside the checkout, and backup contents. Use the GitHub Actions service account/runner UI to register, update, remove, and rotate tokens; those physical actions cannot be completed from this checkout.