# Local service surface — V1

The authoritative Homestead OS API binds to `127.0.0.1` by default. It does not offer a LAN bind switch, public listener, or unauthenticated remote mode. `/api/health` is limited to a non-sensitive liveness response; data and external weather operations require the existing authenticated session and route-specific authorization.

Supported connected access is an approved private mesh/VPN or independently configured HTTPS reverse proxy that reaches the loopback host. Public port forwarding, exposing Vite development ports, and treating a NAS preview as production are unsupported. The proxy/operator is responsible for its hostname, TLS certificate, host policy, and connected-client access; Homestead OS does not silently broaden its listener.

Browser requests are limited to the local Vite origins during development. The service limits request bodies to 1 MiB, sends `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`, omits local data paths and raw database failures from responses/logs, and keeps bearer tokens on same-path local API requests only. No WebSocket or SSE endpoint exists in V1.
