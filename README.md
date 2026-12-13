# Hearthland Homestead OS

Local-first homestead management foundation. The current increment includes a responsive React dashboard, interactive local task list, an Axum health API, and the first transactional SQLite migration.

## Requirements

- Node.js 20+
- Rust stable toolchain

## Run the frontend

```powershell
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173`. Vite listens on the LAN for household-device testing; use the firewall prompt carefully and only on a trusted private network.

## Run the local API

```powershell
cargo run -p core-api
```

The API binds only to `127.0.0.1:4173` by default. Verify it at `http://127.0.0.1:4173/api/health`.

## Verify

```powershell
npm.cmd run build
npm.cmd run test
cargo fmt --check
cargo test --workspace
```

No telemetry, remote font, or external integration is enabled.


## Future integrations

- Ecowitt weather gateways are a future option for local station, soil moisture, rain, leaf wetness, and related sensor data. No Ecowitt-specific implementation is currently planned.


## Storage location

No machine-specific filesystem path is compiled into Hearthland. On first-time
Windows installation, run:

    powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1

This sets the user-level HOMESTEAD_DATA_DIR environment variable and creates
the platform application-data directory. Choose a different location with the
DataDirectory parameter. Change it later by rerunning configure-storage.ps1,
then restart the local API. DATABASE_URL remains an advanced SQLite override.

The current React modules still use browser-local storage. The configured data
directory governs the SQLite backend and is the migration target as modules
move behind the local API.

The accepted V1 host/client roles and trust boundaries are documented in
[ADR-0001](docs/architecture/ADR-0001-runtime-topology.md).

The versioned bounded-context, stable-ID, aggregate, and record-ownership
contract is documented in [bounded-contexts-v1](docs/architecture/bounded-contexts-v1.md).

Versioned application command, query, policy, port, adapter, error, and
route/capability contracts are documented in
[ADR-0002](docs/architecture/ADR-0002-application-contracts.md).

Production transaction, concurrency, durable-operation, change-journal, and
background-job rules are documented in
[ADR-0003](docs/architecture/ADR-0003-transactions-concurrency.md), with the
[journal](docs/architecture/change-journal-v1.md),
[job](docs/architecture/background-jobs-v1.md), and
[SQLite](docs/architecture/sqlite-transaction-requirements-v1.md) contracts.


## Haven Creek appearance and preview staging

Choose **Haven Creek** under Homestead setup → Homestead profile → Logo & color palette. Existing saved names and uploaded logos take precedence. The preview builds start with the Farm Kitchen appearance and fictional Pine Hollow data. See [staging and recovery](docs/haven-preview.md) before copying any output. Neither command publishes.
