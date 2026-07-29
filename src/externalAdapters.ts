import { appRuntime } from "./demo/appMode";

export type ExternalRuntimeMode = "production" | "demo" | "test" | "offline";
export type ProviderHealthState = "available" | "offline" | "unavailable" | "rate-limited" | "stale";
export type ProviderId = "weather" | "geocoding" | "map-imagery" | "local-api";

export type ProviderDisclosure = {
  id: ProviderId;
  label: string;
  capability: string;
  transmitsCoordinates: boolean;
  requiresConsent: boolean;
  credentialMode: "none" | "service-held" | "local-session";
};

export const providerDisclosures: Record<ProviderId, ProviderDisclosure> = {
  weather: { id: "weather", label: "Weather provider", capability: "weather", transmitsCoordinates: true, requiresConsent: true, credentialMode: "service-held" },
  geocoding: { id: "geocoding", label: "Geocoding provider", capability: "location", transmitsCoordinates: false, requiresConsent: true, credentialMode: "none" },
  "map-imagery": { id: "map-imagery", label: "Map imagery provider", capability: "location", transmitsCoordinates: true, requiresConsent: true, credentialMode: "none" },
  "local-api": { id: "local-api", label: "Local Homestead service", capability: "local-service", transmitsCoordinates: false, requiresConsent: false, credentialMode: "local-session" },
};

export class ExternalAdapterError extends Error {
  constructor(readonly code: "consent-required" | "offline" | "unavailable" | "timeout", message: string) { super(message); this.name = "ExternalAdapterError"; }
}

let runtime: ExternalRuntimeMode = appRuntime.isDemo ? "demo" : "production";
let consent = new Set<ProviderId>();
const health = new Map<ProviderId, { state: ProviderHealthState; lastSuccessAt: string | null; error: string | null }>();

export function configureExternalAdapterRuntime(mode: ExternalRuntimeMode, granted: Iterable<ProviderId> = []) { runtime = mode; consent = new Set(granted); }
export function grantProviderConsent(provider: ProviderId) { consent.add(provider); }
export function providerStatus(provider: ProviderId) { return { provider: providerDisclosures[provider], ...(health.get(provider) ?? { state: runtime === "offline" ? "offline" : "available", lastSuccessAt: null, error: null }), consented: !providerDisclosures[provider].requiresConsent || consent.has(provider), runtime }; }

export function assertExternalAdapterAllowed(provider: ProviderId) {
  const disclosure = providerDisclosures[provider];
  assertExternalAdapterAllowed(provider);
}

export async function externalFetch(provider: ProviderId, input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 10_000) {
  const disclosure = providerDisclosures[provider];
  if (runtime === "demo" || runtime === "offline") throw new ExternalAdapterError("offline", `${disclosure.label} is unavailable in this runtime.`);
  if (disclosure.requiresConsent && !consent.has(provider)) throw new ExternalAdapterError("consent-required", `${disclosure.label} requires explicit consent before a request is sent.`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    if (!response.ok) { health.set(provider, { state: response.status === 429 ? "rate-limited" : "unavailable", lastSuccessAt: null, error: `HTTP ${response.status}` }); }
    else health.set(provider, { state: "available", lastSuccessAt: new Date().toISOString(), error: null });
    return response;
  } catch (error) {
    health.set(provider, { state: "unavailable", lastSuccessAt: null, error: error instanceof Error ? error.message : "Request failed" });
    if (controller.signal.aborted) throw new ExternalAdapterError("timeout", `${disclosure.label} timed out.`);
    throw error;
  } finally { clearTimeout(timer); }
}