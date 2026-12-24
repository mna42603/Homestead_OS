# Homestead OS

Local-first homestead management for Tasks, Calendar, Garden, Livestock, Property, Weather, documents, and household settings. The integration branch also includes Homeschool and Inventory work. A React interface uses the local Rust/Axum service and SQLite data platform; browser-local and hosted-demo builds use isolated synthetic data. Commercial release remains subject to the signing, preview, and acceptance gates in issue #88.

Garden includes a Plant library with 19 attributed offline plant profiles and photographs, custom plants, planting-specific supplier and lot revisions, harvest/germination/issue records, and supplier comparisons. See [plant library behavior and validation](docs/development/PLANT_LIBRARY_2026-09-09.md).

The library's **All plants & cover crops** tab adds 18,112 sourced growing-reference records (365 cover-crop entries) and a separate USDA checklist of 48,994 taxonomic entries. Germination, maturity, growth traits, and first/last-frost date previews appear where the source supplies them. Imported ranges remain provisional and do not replace approved scheduling rules. See [public catalog sources, coverage, and limitations](docs/development/PUBLIC_PLANT_CATALOG_2026-09-09.md).

## Requirements

For the unpublished native Windows test package, see [local installation and recovery instructions](docs/WINDOWS_LOCAL_TESTING.md), [desktop acceptance evidence](docs/development/DESKTOP_RECOVERY_DAILY_WORK_2026-09-13.md), and [recovery transfer acceptance](docs/development/RECOVERY_TRANSFER_2026-09-14.md). The development requirements below are for building from source, not running that package.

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
powershell -ExecutionPolicy Bypass -File .\scripts\start-local-api.ps1
```

The launcher uses the installed Visual C++ build environment when Rust needs
to compile the API, reports when a healthy API is already running, and keeps
the API in the foreground. `cargo run -p core-api` remains available from a
Visual Studio developer shell.

The API binds to `127.0.0.1:4173` by default. Set `HOMESTEAD_BIND` to another IP address, such as `0.0.0.0` inside a container, when an explicit non-loopback listener is required. Invalid bind values fail startup. Verify health at `http://127.0.0.1:4173/api/health`. First-owner creation requires `HOMESTEAD_BOOTSTRAP_TOKEN` or `HOMESTEAD_BOOTSTRAP_TOKEN_FILE`.

## Verify

```powershell
npm.cmd run build
npm.cmd run test
cargo fmt --check
cargo test --workspace
```

No telemetry or remote fonts are enabled. Weather and location providers are disabled by default and are contacted only after explicit user action/consent; provider requests may transmit the configured location or coordinates. The browser-local demo denies provider traffic.


## Future integrations

- Ecowitt weather gateways are a future option for local station, soil moisture, rain, leaf wetness, and related sensor data. No Ecowitt-specific implementation is currently planned.


## Storage location

No machine-specific filesystem path is compiled into Homestead OS. On first-time
Windows installation, run:

    powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1

This sets the user-level HOMESTEAD_DATA_DIR environment variable and creates
the platform application-data directory. Choose a different location with the
DataDirectory parameter. Change it later by rerunning configure-storage.ps1,
then restart the local API. DATABASE_URL remains an advanced SQLite override.

Production startup migrates supported browser records to the authenticated
SQLite data platform after sign-in. Garden, Livestock, Property, settings, and
provider consents use `/api/data/*` when that backend is available. If the local
service is restarting, the signed-in app shows a reconnecting/retry state and
does not replace saved settings with browser defaults. Browser snapshots remain
compatibility or migration inputs, not a second production database. Inventory
uses the local API directly. The demo remains browser-local and is not a
production backup.

Isolated synthetic ten-year farm fixtures for capacity work are documented in
[SCALE fixtures](docs/development/SCALE_FIXTURES.md).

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
