# ADR-0004: Consent-aware external adapters and runtime composition

- Status: Accepted for commercial V1
- Depends on: ADR-0001 and ADR-0002
- Implements: #130

All outbound provider traffic passes through `src/externalAdapters.ts`. Each declared provider has capability/disclosure metadata, coordinate-transmission classification, credential mode, consent requirement, and observable health state. Provider credentials are never part of disclosure or health data.

Production permits only explicitly consented external providers. Demo and offline modes deny outbound provider traffic before a request is sent. The local loopback API is a distinct local-session adapter and does not imply consent to an external provider. Timeout, unavailable, rate-limit, stale-cache fallback, and offline behavior remain visible to the calling service through stable adapter errors and provider status.

Weather, Open-Meteo geocoding, hardiness lookup, Census geocoding, map imagery, and loopback API requests use this boundary. Census JSONP performs the same policy assertion before it creates a provider script tag. Direct `fetch` calls outside the boundary are prohibited and covered by the architecture audit.

Runtime composition is explicit: `production` starts deny-by-default until consent is granted; `demo` and `offline` deny every external provider; `test` may inject deterministic fetch doubles through the same boundary. React and domain code consume provider results and status rather than credentials.