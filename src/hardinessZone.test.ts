// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./landMapService", () => ({ geocodeCensusAddress: vi.fn() }));
import { lookupHardinessZone, postalCodeFromAddress } from "./hardinessZone";
import { geocodeCensusAddress } from "./landMapService";
import { recordProviderConsent } from "./application/externalAdapters";

afterEach(() => vi.restoreAllMocks());
beforeEach(() => { localStorage.clear(); recordProviderConsent("open_meteo"); recordProviderConsent("usda_hardiness"); });

describe("hardiness-zone location accuracy", () => {
  it("extracts the ZIP embedded in a full address", () => {
    expect(postalCodeFromAddress("123 Farm Rd, Sulphur Springs, AR 72768")).toBe("72768");
    expect(postalCodeFromAddress("Sulphur Springs, AR")).toBe("");
  });

  it("uses a precise Census address match before a conflicting standalone ZIP", async () => {
    vi.mocked(geocodeCensusAddress).mockResolvedValue({ label: "123 FARM RD, SULPHUR SPRINGS, AR, 72768", longitude: -94.45, latitude: 36.48, accuracyMeters: null });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(JSON.stringify({ features: [{ attributes: { zone: "7b" } }] }), { status: 200 }));
    const result = await lookupHardinessZone("123 Farm Rd, Sulphur Springs, AR 72768", "78624");
    expect(result).toMatchObject({ zone: "7b", latitude: 36.48, longitude: -94.45, precision: "address" });
    expect(result.warning).toContain("ZIP 72768 differs");
    expect(geocodeCensusAddress).toHaveBeenCalledWith("123 Farm Rd, Sulphur Springs, AR 72768");
    expect(fetchMock.mock.calls.some(([url]) => url.toString().includes("geocoding-api.open-meteo.com"))).toBe(false);
  });

  it("falls back to place and postal candidates when a precise address does not match", async () => {
    vi.mocked(geocodeCensusAddress).mockRejectedValue(new Error("No precise match"));
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ name: "Sulphur Springs", admin1: "Arkansas", latitude: 36.48, longitude: -94.45 }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [{ attributes: { zone: "7b" } }] }), { status: 200 }));
    const result = await lookupHardinessZone("Sulphur Springs, AR", "72768");
    expect(result).toMatchObject({ precision: "place", place: "Sulphur Springs, Arkansas" });
  });
});
