// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { hasProviderConsent, recordProviderConsent } from "./application/externalAdapters";
import {
  CONSENT_STORAGE_KEY,
  migrateBrowserConsentsIfNeeded,
  providerConsentId,
  resetProviderConsentCache,
  saveProviderConsent,
} from "./providerConsent";

afterEach(() => {
  resetProviderConsentCache();
  productionDataPlatform.state = "compatibility";
  productionDataPlatform.compatibilityFallback = false;
  localStorage.clear();
  vi.restoreAllMocks();
});

function memoryClient(initial: Array<Record<string, unknown>> = []) {
  const records = [...initial];
  return {
    records,
    context: vi.fn().mockResolvedValue({ farmContextId: "farm:test" }),
    list: vi.fn().mockImplementation(async () => ({ items: records, nextCursor: null, limit: 500 })),
    transact: vi.fn().mockImplementation(async (_operation: string, _farm: string, writes: Array<Record<string, unknown>>) => {
      const saved = writes.map((write) => {
        const prior = records.find((item) => item.id === write.id);
        const record = { ...write, farmContextId: "farm:test", recordVersion: Number(prior?.recordVersion ?? 0) + 1, status: "active", updatedAt: "2026-12-23T00:00:00.000Z" };
        const index = records.findIndex((item) => item.id === write.id);
        if (index >= 0) records[index] = record;
        else records.push(record);
        return record;
      });
      return { records: saved };
    }),
  };
}

describe("provider consent persistence", () => {
  it("migrates browser grants once when the server has no consent record for that provider", async () => {
    productionDataPlatform.state = "authoritative";
    recordProviderConsent("usgs_imagery");
    recordProviderConsent("nws");
    const client = memoryClient();
    await migrateBrowserConsentsIfNeeded(localStorage, client as never);
    expect(client.transact).toHaveBeenCalledTimes(2);
    expect(client.records.map((item) => item.id).sort()).toEqual([
      providerConsentId("nws", "farm:test"),
      providerConsentId("usgs_imagery", "farm:test"),
    ]);
    await migrateBrowserConsentsIfNeeded(localStorage, client as never);
    expect(client.transact).toHaveBeenCalledTimes(2);
    expect(hasProviderConsent("usgs_imagery")).toBe(true);
  });

  it("lets an existing server consent win over stale or empty browser storage", async () => {
    productionDataPlatform.state = "authoritative";
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify({
      usgs_imagery: { disclosureVersion: "map-climate.v1", actorId: "local-owner", farmContextId: "local", consentedAt: "2026-01-01T00:00:00.000Z" },
    }));
    const client = memoryClient([{
      id: providerConsentId("usgs_imagery", "farm:test"),
      status: "active",
      recordVersion: 2,
      updatedAt: "2026-12-01T00:00:00.000Z",
      payload: { providerId: "usgs_imagery", disclosureVersion: "map-climate.v1", approved: false },
    }]);
    await migrateBrowserConsentsIfNeeded(localStorage, client as never);
    expect(client.transact).not.toHaveBeenCalled();
    expect(hasProviderConsent("usgs_imagery")).toBe(false);
    expect(JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY) ?? "{}")).toEqual({});
  });

  it("does not treat a service failure as permission to write default consent", async () => {
    productionDataPlatform.state = "authoritative";
    recordProviderConsent("census_geocoder");
    const client = memoryClient();
    client.list.mockRejectedValue(new Error("offline"));
    await expect(migrateBrowserConsentsIfNeeded(localStorage, client as never)).rejects.toThrow("offline");
    expect(client.transact).not.toHaveBeenCalled();
    expect(hasProviderConsent("census_geocoder")).toBe(true);
  });

  it("saves grant and revocation to the settings consent record", async () => {
    const client = memoryClient();
    await saveProviderConsent("usgs_imagery", true, { farmContextId: "farm:test", records: {}, approved: {} }, client as never);
    expect(client.transact).toHaveBeenCalledWith(expect.any(String), "farm:test", [expect.objectContaining({
      id: providerConsentId("usgs_imagery", "farm:test"),
      expectedVersion: 0,
      payload: { providerId: "usgs_imagery", disclosureVersion: "map-climate.v1", approved: true },
    })]);
  });
});
