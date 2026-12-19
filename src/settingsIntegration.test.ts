// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { loadWeatherConfig, saveWeatherConfig } from "./WeatherSettings";
import { emptyHomesteadProfile, loadHomesteadProfile, saveHomesteadProfile } from "./homesteadProfile";
import { readBasemapSettings, saveBasemapSettings } from "./landModel";
import {
  LEGACY_BASEMAP_KEY,
  LEGACY_WEATHER_KEY,
  getCapabilityState,
  initializeSettingsAuthority,
  updateCapabilityState,
} from "./settingsRegistry";

afterEach(() => localStorage.clear());

describe("current settings service integration", () => {
  it("uses authoritative weather state while preserving legacy connection detail", () => {
    localStorage.setItem(LEGACY_WEATHER_KEY, JSON.stringify({ enabled: false, provider: "nws", apiKey: "private-key", serviceUrl: "https://weather.example" }));
    initializeSettingsAuthority(localStorage);
    updateCapabilityState("capability.weather-integration", { enabled: true, value: true });
    updateCapabilityState("capability.weather-provider", { value: "open_meteo" });

    const loaded = loadWeatherConfig();
    expect(loaded).toMatchObject({ enabled: true, provider: "open_meteo", apiKey: "", serviceUrl: "https://weather.example" });
    expect(localStorage.getItem(LEGACY_WEATHER_KEY)).not.toContain("private-key");

    saveWeatherConfig({ ...loaded, enabled: false, provider: "nws" });
    expect(getCapabilityState("capability.weather-integration")).toMatchObject({ enabled: false, value: false });
    expect(getCapabilityState("capability.weather-provider").value).toBe("nws");
  });

  it("uses authoritative basemap state while preserving tile details", () => {
    localStorage.setItem(LEGACY_BASEMAP_KEY, JSON.stringify({ provider: "custom", tileUrl: "https://tiles.example/{z}/{x}/{y}.png", attribution: "Private tiles", allowOffline: false }));
    initializeSettingsAuthority(localStorage);
    updateCapabilityState("capability.basemap-provider", { value: "openstreetmap" });
    updateCapabilityState("capability.basemap-offline", { enabled: true, value: true });

    expect(readBasemapSettings()).toEqual({ provider: "openstreetmap", tileUrl: "https://tiles.example/{z}/{x}/{y}.png", attribution: "Private tiles", allowOffline: true });

    saveBasemapSettings({ provider: "custom", tileUrl: "https://new.example/{z}/{x}/{y}.png", attribution: "New tiles", allowOffline: false });
    expect(getCapabilityState("capability.basemap-provider").value).toBe("custom");
    expect(getCapabilityState("capability.basemap-offline")).toMatchObject({ enabled: false, value: false });
  });

  it("loads module interests from the authority after profile migration", () => {
    saveHomesteadProfile({ ...emptyHomesteadProfile(), interests: ["livestock", "garden"] });
    updateCapabilityState("capability.module-selection", { value: ["garden"] });
    expect(loadHomesteadProfile().interests).toEqual(["garden"]);
  });
});
