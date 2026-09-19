# PERF-01 local validation — September 18, 2026

Tracking: [#330](https://github.com/mna42603/Homestead_OS/issues/330).

## Change

Production UI builds now generate deterministic gzip sidecars for public JavaScript, CSS, SVG and JSON. The existing static file service negotiates gzip with an uncompressed fallback. Content-hashed assets receive a one-year immutable cache policy; HTML, unversioned files and error responses require revalidation. Authenticated API responses do not pass through this cache middleware.

The Windows packaging scripts already consume the production build output, including sidecars. This change does not alter data storage, authorization or the startup data-loading order.

## Build and correctness

- Frontend production build passed: 57 sidecars; 44,871,190 source bytes become 12,497,929 gzip bytes. This total includes deferred libraries and is not startup transfer size.
- Frontend regression suite: 856 passed, 3 skipped; network-boundary check passed.
- Node test passed: byte-for-byte decompression, unchanged originals, deterministic regeneration and exclusion of HTML/binary files.
- Rust workspace: 94 tests passed. Focused static-file tests additionally passed after adding upgrade/rollback index-content checks. Clippy passed with warnings denied.
- Static-file tests cover gzip/identity/refused gzip, MIME, Vary, HEAD, missing assets, hashed-name recognition, refreshed index and changed asset content during upgrade/rollback, and exclusion of API responses from static caching.
- Release API build passed. The isolated QA service on port 57353 now uses this API and compressed UI. The existing UAT5 installer is unchanged.

## Preliminary browser measurements

One sample per profile before and after; existing small synthetic UAT farm, not the ten-year SCALE-01 fixture. Both cold probes use isolated headless Chromium with request routing that disables HTTP cache. Other local validation was running, so elapsed times are preliminary and are not stable performance budgets.

| Profile / metric | Before | After |
| --- | ---: | ---: |
| Desktop entry visible | 252 ms | 223 ms |
| Desktop login to Tasks heading | 598 ms | 631 ms |
| Desktop Calendar heading | 197 ms | 148 ms |
| Simulated phone entry visible | 1,510 ms | 853 ms |
| Simulated phone login to Tasks heading | 9,801 ms | 6,842 ms |
| Simulated phone Calendar heading | 237 ms | 1,279 ms |
| Desktop aggregate asset Content-Length | 1,325,839 B | 370,493 B |
| Simulated phone aggregate asset Content-Length | 1,325,839 B | 379,545 B |

Phone profile: 390×844, 80 ms network latency, 1.6 Mi-bit/s download, 750 Ki-bit/s upload and 4× CPU slowdown. Desktop: 1366×900 without artificial throttling. Heading visibility does not prove every control is ready. The Calendar timing worsened in this sample and must be remeasured under repeatable conditions; no claim of improved Calendar latency is made.

The desktop probe observed 25 asset responses before and after; phone observed 25 before and 31 after. Aggregate Content-Length includes repeated requests and is not exact network wire traffic. Both profiles made 15 record-list responses; neither fetched the large public plant catalogs. Startup asset bytes fell approximately 72%, but data hydration is still outstanding PERF-02 work.

Separate cache-enabled browser runs reloaded Calendar successfully on desktop and simulated phone. All 22 asset resource entries on each final reload reported transferSize=0 with nonzero encodedBodySize, confirming browser cache reuse. API hydration still occurred. Cold-probe timings and cache-enabled timings must not be mixed.

Local evidence: artifacts/performance-review-2026-09-18.json (baseline), artifacts/perf01-after-2026-09-18.json, artifacts/perf01-cache-2026-09-18.json. The warm per-resource observations were emitted by artifacts/perf01-cache.cjs. These scripts read synthetic login credentials locally and do not print them.

## Remaining acceptance

- Fresh packaged install, packaged upgrade/rollback and native launcher acceptance for this change remain to run. Server index/asset tests are not installer-level evidence.
- Repeat measurements without concurrent test load and with SCALE-01 ten-year fixtures; record distributions rather than one sample.
- Physical second-PC and phone/tablet checks and actual remote-network measurements remain ACCEPT-01 work.
- PERF-01 remains open until its remaining acceptance is complete. Publication of all 12 stories does not imply completion of their implementation or the full application UAT ledger.
