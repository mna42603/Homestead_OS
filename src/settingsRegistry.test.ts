import { describe, expect, it } from "vitest";
import { CONTEXT_REGISTRY_STORAGE_KEY } from "./contextModel";
import {
  LEGACY_BASEMAP_KEY,
  LEGACY_PROFILE_KEY,
  LEGACY_WEATHER_KEY,
  SETTINGS_STORAGE_KEY,
  SettingsValidationError,
  capabilityRegistry,
  getCapabilityState,
  getModuleState,
  initializeSettingsAuthority,
  listCapabilityStates,
  listModuleStates,
  moduleRegistry,
  synchronizeBasemapSettings,
  synchronizeModuleInterests,
  synchronizeWeatherSettings,
  updateCapabilityState,
  updateModuleState,
} from "./settingsRegistry";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem"> {
  readonly values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const saved = (storage: MemoryStorage) => JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY)!) as Record<string, any>;

describe("versioned settings authority", () => {
  it("publishes unique stable module and capability IDs", () => {
    expect(new Set(moduleRegistry.map((item) => item.id)).size).toBe(moduleRegistry.length);
    expect(new Set(capabilityRegistry.map((item) => item.id)).size).toBe(capabilityRegistry.length);
    expect(moduleRegistry.every((item) => item.id.startsWith("module."))).toBe(true);
    expect(capabilityRegistry.every((item) => item.id.startsWith("capability.") && moduleRegistry.some((module) => module.id === item.moduleId))).toBe(true);
  });

  it("creates defaults without creating domain records", () => {
    const storage = new MemoryStorage();
    const document = initializeSettingsAuthority(storage);
    expect(document.schemaVersion).toBe(1);
    expect(document.farmContextId).toMatch(/^farm:/);
    expect(getModuleState("module.garden", storage).enabled).toBe(true);
    expect(getCapabilityState("capability.homeschool-planning", storage)).toMatchObject({ enabled: false, value: false });
    expect(listModuleStates(storage)).toHaveLength(moduleRegistry.length);
    expect(listCapabilityStates(storage)).toHaveLength(capabilityRegistry.length);
    expect([...storage.values.keys()].sort()).toEqual([CONTEXT_REGISTRY_STORAGE_KEY, SETTINGS_STORAGE_KEY, "hearthland.bootstrap-defaults.cache.v1"].sort());
  });

  it("migrates legacy profile, weather, and basemap settings once", () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_PROFILE_KEY, JSON.stringify({ interests: ["garden", "farm-business", "homeschooling"] }));
    storage.setItem(LEGACY_WEATHER_KEY, JSON.stringify({ enabled: true, provider: "open_meteo" }));
    storage.setItem(LEGACY_BASEMAP_KEY, JSON.stringify({ provider: "custom", allowOffline: true }));

    const first = initializeSettingsAuthority(storage);
    const firstBytes = storage.getItem(SETTINGS_STORAGE_KEY);
    const second = initializeSettingsAuthority(storage);

    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe(firstBytes);
    expect(second).toEqual(first);
    expect(first.migratedLegacyKeys).toEqual([LEGACY_PROFILE_KEY, LEGACY_WEATHER_KEY, LEGACY_BASEMAP_KEY]);
    expect(first.modules["module.business"].enabled).toBe(true);
    expect(first.modules["module.homeschool"].enabled).toBe(true);
    expect(first.capabilities["capability.module-selection"].value).toEqual(["garden", "farm-business", "homeschooling"]);
    expect(first.capabilities["capability.weather-integration"]).toMatchObject({ enabled: true, value: true });
    expect(first.capabilities["capability.weather-provider"].value).toBe("open_meteo");
    expect(first.capabilities["capability.basemap-provider"].value).toBe("custom");
    expect(first.capabilities["capability.basemap-offline"]).toMatchObject({ enabled: true, value: true });
  });

  it("preserves unknown document and entry fields across updates", () => {
    const storage = new MemoryStorage();
    initializeSettingsAuthority(storage);
    const document = saved(storage);
    document.futureTopLevel = { retained: true };
    document.modules["module.garden"].futureFlag = "keep";
    document.modules["module.future"] = { enabled: false, vendorField: 42 };
    document.capabilities["capability.future"] = { enabled: true, value: "future", note: "keep" };
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(document));

    updateModuleState("module.garden", false, storage);
    updateCapabilityState("capability.weather-provider", { value: "nws" }, storage);
    const next = saved(storage);

    expect(next.futureTopLevel).toEqual({ retained: true });
    expect(next.modules["module.garden"].futureFlag).toBe("keep");
    expect(next.modules["module.future"]).toEqual({ enabled: false, vendorField: 42 });
    expect(next.capabilities["capability.future"]).toEqual({ enabled: true, value: "future", note: "keep" });
  });

  it("returns structured validation errors and never overwrites corrupt migration input", () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_PROFILE_KEY, "{broken");
    expect(() => initializeSettingsAuthority(storage)).toThrow(SettingsValidationError);
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();

    const clean = new MemoryStorage();
    initializeSettingsAuthority(clean);
    try {
      updateCapabilityState("capability.weather-provider", { value: "unknown-provider" }, clean);
      throw new Error("Expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(SettingsValidationError);
      expect((error as SettingsValidationError).issues).toEqual([expect.objectContaining({ path: "capabilities.capability.weather-provider.value", code: "invalid-value" })]);
    }
    expect(() => getModuleState("module.missing", clean)).toThrow(SettingsValidationError);
  });

  it("synchronizes current service settings without duplicate revisions", () => {
    const storage = new MemoryStorage();
    initializeSettingsAuthority(storage);
    synchronizeModuleInterests(["poultry", "homeschooling"], storage);
    synchronizeWeatherSettings({ enabled: true, provider: "nws" }, storage);
    synchronizeBasemapSettings({ provider: "custom", allowOffline: true }, storage);
    const revision = saved(storage).revision;

    synchronizeModuleInterests(["poultry", "homeschooling"], storage);
    synchronizeWeatherSettings({ enabled: true, provider: "nws" }, storage);
    synchronizeBasemapSettings({ provider: "custom", allowOffline: true }, storage);

    expect(saved(storage).revision).toBe(revision);
    expect(getModuleState("module.homeschool", storage).enabled).toBe(true);
    expect(getCapabilityState("capability.poultry-records", storage).enabled).toBe(true);
  });
});
