# Connected phone and tablet access - V1

Homestead OS V1 supports authenticated, connected browser access only: iOS/iPadOS
Safari 17.4+ and Android Chrome 120+ on supported phone/tablet widths (320 px,
390 px, and tablet). The client is not an installable offline app and has no
operation queue, prepared working set, or later reconciliation. When the network
or session is unavailable it says so and requires reconnect/refresh/sign-in
before mutations.

The service stays bound to loopback. A household may use private LAN/mesh access
or an owner-configured HTTPS reverse proxy; Homestead OS does not open a LAN or
public listener. Every request requires an authenticated local-service session
and existing context/role authorization. Account deactivation revokes sessions;
expired/revoked sessions clear browser credentials and fail closed.

Supported connected users see only their authorized navigation and records.
Task completion/verification/rework, permitted reference details, and document
upload are still subject to the established role/document controls. No claim is
made for public unauthenticated access, offline field operation, or remote setup
without the separate owner-operated network profile.