# Windows desktop packaging contract — V1

## Decision

Homestead OS V1 supports **Windows 10 22H2+ and Windows 11 x64 only**. The
production package is per-user by default: a signed bootstrapper installs an
immutable application bundle below `%LOCALAPPDATA%\Programs\Homestead OS` and
the service writes only below `%LOCALAPPDATA%\Homestead OS` (or an explicitly
selected, validated data root). A managed MSI may wrap the same payload later;
it is not a second runtime or data layout.

The desktop host is a native Windows launcher using WebView2. It starts one
supervised `core-api.exe`, waits for its loopback health endpoint, loads the
bundled Vite UI, and stops the child on ordinary exit. The API remains bound to
`127.0.0.1`; WebView2 is a client and never reads SQLite or file directories.
No public listener, developer server, Node runtime, or browser extension is a
production requirement.

## Package and data layout

| Location | Contents | Writable after install |
| --- | --- | --- |
| `%LOCALAPPDATA%\Programs\Homestead OS\app` | launcher, `core-api.exe`, Vite UI, migrations, notices | No |
| `%LOCALAPPDATA%\Homestead OS\database.sqlite3` | authoritative SQLite database | Yes, service only |
| `%LOCALAPPDATA%\Homestead OS\documents` | content-addressed originals | Yes, service only |
| `%LOCALAPPDATA%\Homestead OS\logs`, `cache`, `tmp`, `exports` | bounded operational artifacts | Yes |
| selected removable/NAS location | encrypted backups only | backup worker only |

Uninstall removes binaries and WebView shell files but preserves the data root
unless the owner explicitly selects a separately confirmed data removal. Repair
and upgrade reuse the data root only after schema compatibility/backup checks.

## Runtime and trust model

1. The launcher rejects non-Windows, non-x64, and versions below Windows 10
   22H2 with a truthful unsupported-system screen; it never starts a fallback
   public server.
2. The launcher detects the Evergreen WebView2 Runtime. If absent, the offline
   bootstrapper installs the approved runtime before launching; if unavailable,
   it reports the prerequisite and exits without touching user data.
3. The launcher creates no elevated service by default. Its user process owns
   the child service, which receives `HOMESTEAD_DATA_DIR`; crash/restart state
   is derived from service health and durable recovery, never a second database.
4. Startup waits for loopback `/api/health`; shutdown signals the child, waits
   a bounded period, and leaves recovery to the next service start. A crash
   never exposes a LAN listener.
5. The installer/launcher only accept signed release metadata, service
   binaries, UI assets, update manifests, licensing material, and migrations.
   Production certificate/channel choices remain the #84/#88 owner boundary.

## Installer and compatibility matrix

| Scenario | Required V1 behavior |
| --- | --- |
| Windows 10 22H2/Windows 11 x64 | supported; per-user install and local data root |
| ARM64, x86, older Windows, non-Windows | installer refuses before data mutation |
| offline clean install | offline bootstrapper includes WebView2/runtime and app payload; no Node/dev tools |
| WebView2 missing | actionable prerequisite; no partial service install |
| Defender/SmartScreen | Authenticode reputation/signing evidence supplied by #84/#88; unsigned release is refused |
| Unicode, long, redirected data path | launcher passes selected path verbatim; service path tests and backup diagnostics govern use |
| low disk / inaccessible path | installer or service fails before migration; existing data is preserved |
| restart/crash | service migration/integrity/backup recovery executes before normal listener |
| mounted/NAS destination | backup destination only; never live SQLite/document authority |

## Proof package

`scripts/build-windows-proof.ps1` builds a non-signed proof bundle for the
current Windows host. It contains the release Rust service, static UI, bundled
migrations, and an explicit launch script. It is **not** a distributable
installer or a substitute for the signed WebView2 launcher; it proves the
single-service/data-layout contract that later package stories build on.

## Windows platform-service lifecycle

The packaged launcher (or the equivalent V1 operational scripts) owns one
`core-api.exe` for the signed-in Windows user. `start-windows-local-service.ps1`
starts it only after creating the selected per-user data root, injects that root
through `HOMESTEAD_DATA_DIR`, waits for the loopback health response, and writes
a PID marker only after the service is healthy. A second start rejects the
recorded, matching executable; a marker that points at any other live process is
left untouched and fails closed. `stop-windows-local-service.ps1` verifies the
recorded executable path before stopping the managed process, so stale or
modified state cannot terminate an unrelated process.

The service creates only application-owned child directories below its data root:
`documents`, `cache`, `logs`, `tmp`, `exports`, and `backups`. It never places
mutable data next to the installed binary, and the root is selected per Windows
user by default. Spaces, Unicode, redirected/OneDrive roots, long profile paths,
and removable paths are treated as opaque OS paths; the application does not
shell-concatenate them. A UNC/NAS location is permitted only as a backup
destination, never as the live SQLite or document authority.

`GET /api/runtime` exposes privacy-safe platform, architecture, listener,
data-root source, available-space, and schema/update state for local diagnostics.
It intentionally never returns a filesystem path, credential, log content, or
record payload. The existing backup/data diagnostics own migration, integrity,
read-only, low-disk, lock, and interrupted-operation recovery evidence; a
launcher reports their safe summaries after restart or resume rather than
attempting a second authority. A port conflict, firewall/antivirus block, or
pre-health child exit is a failed startup: the launcher removes no data and
surfaces the health failure for repair/retry.
## Package engineering and repair

`scripts/build-windows-installer.ps1` produces a versioned, x64 package folder
and ZIP below `artifacts/`. The package has a deterministic name, a SHA-256
manifest for every payload file, an outer checksum, the release `core-api.exe`,
bundled UI, and the managed lifecycle scripts. It refuses to overwrite an
existing versioned artifact. Build tooling is used only by the release builder;
the end-user package contains no Node or Rust requirement.

`install.ps1` validates Windows 10 22H2+/Windows 11 x64 and every package
checksum before changing the selected per-user install root. It stages binaries,
stops only the verified managed child, swaps the immutable payload, starts and
health-checks the loopback service, and restores the prior binary payload if an
upgrade startup fails. The user data root remains separate and is retained for
repair, upgrade, uninstall, and reinstall. `uninstall.ps1` removes binaries by
default; data removal requires both `-RemoveData` and the explicit confirmation
`DELETE HOMESTEAD DATA`.

An offline WebView2 runtime executable can be included by the package builder
with `-WebView2OfflineInstaller`; production signing/timestamping is deliberately
an external credential hook for #84. Package integrity is therefore proven by
SHA-256 in V1 engineering tests, but artifacts are not claimed production-signed
until the owner-provided signing identity is available.
## Backup, maintenance, and update handoff

The Windows host reuses the service-owned backup, restore, health, credential,
and durable-job authorities. `stage-windows-update.ps1` is deliberately not an
updater: it checks the package manifest and hashes, requires a healthy loopback
runtime, blocks a package whose schema predates the live schema, checks free
space, and writes a disposable pending handoff below `tmp/updates`. It never
stops the current service, mutates SQLite, activates a payload, stores a secret,
or accepts unsigned production content. Unsigned fixtures require an explicit
`-AllowUnsignedTestPackage`; signed activation, pre-migration backup,
quiescence/checkpoint, and channel policy are consumed later by #84/#85.

A failed download/check/stage removes only its disposable stage and leaves the
existing installation/data usable. The local backup and restore contracts remain
the recovery path for maintenance and migration faults; no mobile/offline sync
state is introduced by this host integration.
## Repeatable Windows acceptance gate

`scripts/test-windows-package-lifecycle.ps1` is the package-level acceptance
harness. It builds a versioned x64 fixture, installs it into a per-user path,
checks loopback health, performs same-version repair, verifies a retained-data
marker through normal uninstall, reinstalls against that retained data, and uses
a non-ASCII data path. All artifacts are temporary and removed after the test.
`scripts/test-windows-release-rejections.ps1` separately exercises the
test-signed helper, package integrity, offline update manifest, wrong-channel,
and schema-downgrade rejection paths without touching a persistent install or
data directory. The harness is evidence for the supported local package path;
physical clean-VM, Defender, WebView2 distribution, elevated/per-machine, and
production-signing rehearsals remain explicitly owned by their later
release/environment gates.
