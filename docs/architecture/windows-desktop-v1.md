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
