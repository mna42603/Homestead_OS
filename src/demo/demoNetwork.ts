import { appRuntime } from "./appMode";

export class DemoNetworkBlockedError extends Error {
  readonly code = "DEMO_NETWORK_BLOCKED";
  readonly target: string;

  constructor(target: string) {
    super("This integration is unavailable in the browser-local demo. No network request was sent.");
    this.name = "DemoNetworkBlockedError";
    this.target = target;
  }
}

type GlobalLike = Record<string, unknown> & {
  navigator?: Navigator;
  location?: Location;
};

export function assertDemoNetworkAllowed(target: string, demo = appRuntime.isDemo) {
  if (demo) throw new DemoNetworkBlockedError(target);
}

export function installDemoNetworkIsolation(
  target: GlobalLike = globalThis as unknown as GlobalLike,
  enabled = appRuntime.isDemo,
  allowedSameOriginPaths: string[] = [],
) {
  if (!enabled) return () => undefined;

  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  const replace = (name: string, value: unknown) => {
    descriptors.set(name, Object.getOwnPropertyDescriptor(target, name));
    Object.defineProperty(target, name, { configurable: true, writable: true, value });
  };

  const originalFetch = target.fetch as typeof fetch | undefined;
  const blockedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const destination = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const base = target.location?.origin ?? "http://demo.invalid";
    const url = new URL(destination, base);
    const allowed = url.origin === base && allowedSameOriginPaths.includes(url.pathname);
    if (allowed && originalFetch) return originalFetch.call(target, input, init);
    return Promise.reject(new DemoNetworkBlockedError(destination));
  };
  const BlockedTransport = class {
    constructor() {
      throw new DemoNetworkBlockedError("browser transport");
    }
  };

  replace("fetch", blockedFetch);
  for (const name of ["XMLHttpRequest", "WebSocket", "EventSource"]) {
    if (name in target) replace(name, BlockedTransport);
  }

  const navigatorRef = target.navigator;
  const beaconDescriptor = navigatorRef
    ? Object.getOwnPropertyDescriptor(navigatorRef, "sendBeacon")
    : undefined;
  if (navigatorRef && "sendBeacon" in navigatorRef) {
    Object.defineProperty(navigatorRef, "sendBeacon", {
      configurable: true,
      value: () => {
        throw new DemoNetworkBlockedError("sendBeacon");
      },
    });
  }

  return () => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(target, name, descriptor);
      else delete target[name];
    }
    if (navigatorRef && "sendBeacon" in navigatorRef) {
      if (beaconDescriptor) Object.defineProperty(navigatorRef, "sendBeacon", beaconDescriptor);
      else delete (navigatorRef as unknown as Record<string, unknown>).sendBeacon;
    }
  };
}
