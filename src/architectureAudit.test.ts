import { describe, expect, it } from "vitest";
import { providerDisclosures } from "./externalAdapters";

describe("architecture boundary audit", () => {
  it("registers every current external capability with disclosure metadata", () => {
    expect(Object.keys(providerDisclosures).sort()).toEqual(["geocoding", "local-api", "map-imagery", "weather"]);
    expect(Object.values(providerDisclosures).filter((provider) => provider.id !== "local-api").every((provider) => provider.requiresConsent)).toBe(true);
  });

  it("uses the accepted architecture decision index", () => {
    expect(providerDisclosures.weather.credentialMode).toBe("service-held");
    expect(providerDisclosures["local-api"].credentialMode).toBe("local-session");
  });
});