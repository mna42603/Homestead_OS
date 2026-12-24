# PERF-01 local validation — December 24, 2026

Tracking: [#330](https://github.com/mna42603/Homestead_OS/issues/330).

This note records the packaged-asset compression and cache work on the current `main` baseline. Earlier September measurements remain in [PERF01_VALIDATION_2026-09-18.md](PERF01_VALIDATION_2026-09-18.md).

## Change

Production UI builds write deterministic gzip sidecars (`mtime = 0`, compression level 9) for public JavaScript, CSS, SVG, JSON and HTML. Sidecars are omitted when gzip is not smaller than the original file. Hidden build directories such as `.vite` are skipped.

The packaged static service negotiates `Accept-Encoding`, serves the original MIME type, and returns `Content-Encoding: gzip`, `Vary: Accept-Encoding`, `Content-Length` and `HEAD` metadata from the selected representation. Content-hashed `/assets/` files use `public, max-age=31536000, immutable`. HTML and unversioned files use `no-cache` and revalidate with `Last-Modified`. Every `/api` response uses `Cache-Control: private, no-store` and is not taken from the static gzip path.

Windows packaging already copies the production `dist` tree, including sidecars, into the UI payload. Data storage, authorization, audit history and migrations are unchanged.

## Build and correctness

Synthetic production build on this Linux workspace, Node 22, Vite 8.2.1:

- 60 gzip sidecars written; 2 compressible files skipped because gzip was not smaller.
- Hidden `.vite/manifest.json` was not given a sidecar.
- Repeated sidecar generation produced identical bytes and gzip header `mtime = 0`.
- Startup files referenced by `index.html` (`index.html`, favicon, entry JS, runtime JS, entry CSS): 243,788 original bytes, 75,577 gzip bytes.

HTTP checks against the debug `core-api` serving that synthetic `dist` on loopback:

| Request | Result |
| --- | --- |
| `GET /assets/index-D0YQTyBU.js` with `Accept-Encoding: gzip` | `200`, `Content-Encoding: gzip`, `Content-Type: text/javascript`, `Content-Length: 73811`, immutable cache |
| Same asset with identity, missing encoding, or `br` | `200`, uncompressed, `Content-Length: 240559` |
| `HEAD` gzip asset | `200`, empty body, gzip `Content-Length: 73811` |
| `GET /index.html` | `200`, `Cache-Control: no-cache`, gzip when accepted |
| HTML `If-Modified-Since` | `304`, `Cache-Control: no-cache` |
| `GET /api/health` with gzip | `200`, `Cache-Control: private, no-store`, no `Content-Encoding` |

Cold startup transfer for the HTML-referenced files was 243,788 identity bytes and 75,577 gzip bytes. Warm revalidation of those same URLs returned `304` with 0 body bytes. These are single localhost samples of synthetic build output, not physical-device, p95, or large-farm startup budgets. Gzip elapsed time on loopback was not faster than identity in this sample; the measured gain is transfer size.

Automated coverage: Node sidecar tests, synthetic transfer measurement, and Rust static-file tests for plain/gzip/missing/unsupported encoding, MIME, HEAD, hashed-versus-HTML cache headers, HTML revalidation, API exclusion from static caching, and index/asset replacement for upgrade and rollback.

## Remaining acceptance

- Windows packaged install, packaged upgrade/rollback and native launcher acceptance remain Windows host work.
- Physical second-PC, phone/tablet and remote-network measurements remain ACCEPT-01 work.
- Large-farm SCALE-01 fixtures are not required to prove asset compression, and they were not used here.
