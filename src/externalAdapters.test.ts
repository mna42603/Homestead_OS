import { afterEach, describe, expect, it, vi } from "vitest";
import { configureExternalAdapterRuntime, externalFetch, grantProviderConsent, providerStatus } from "./externalAdapters";

afterEach(() => { configureExternalAdapterRuntime("production"); vi.unstubAllGlobals(); });

describe("external adapter boundary", () => {
  it("denies a provider before consent and never sends its request", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(externalFetch("weather", "https://provider.example/forecast")).rejects.toMatchObject({ code: "consent-required" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("denies every external provider in demo and offline runtimes", async () => {
    configureExternalAdapterRuntime("demo", ["weather", "geocoding"]);
    await expect(externalFetch("weather", "https://provider.example/forecast")).rejects.toMatchObject({ code: "offline" });
    configureExternalAdapterRuntime("offline", ["weather"]);
    await expect(externalFetch("geocoding", "https://provider.example/geocode")).rejects.toMatchObject({ code: "offline" });
  });

  it("records provider health without retaining credentials", async () => {
    grantProviderConsent("weather");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok", { status: 200 })));
    await externalFetch("weather", "https://provider.example/forecast");
    expect(providerStatus("weather")).toMatchObject({ consented: true, state: "available", provider: { credentialMode: "service-held" } });
    expect(JSON.stringify(providerStatus("weather"))).not.toMatch(/token|secret|password/i);
  });
});