// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { recordWeatherObservation, readWeatherHistory } from "./weatherHistory";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it("does not treat unloaded weather history as empty or overwrite it", () => {
  vi.spyOn(productionDataPlatform, "state", "get").mockReturnValue("authoritative");
  vi.spyOn(productionDataPlatform, "isOwnerReady").mockReturnValue(false);
  const write = vi.spyOn(productionDataPlatform, "writeSourceCollection");
  const read = vi.spyOn(productionDataPlatform, "readSourceCollection");
  localStorage.setItem("hearthland.weather.history.v1", JSON.stringify([{ id: "saved", provider: "open_meteo", location: "Synthetic", fetchedAt: "2026-09-18T12:00:00Z" }]));
  expect(readWeatherHistory()).toEqual([]);
  recordWeatherObservation({
    provider: "open_meteo", location: "Synthetic", temperature: 50, apparentTemperature: 50, high: 60, low: 40,
    rainChance: 0, windSpeed: 5, weatherCode: 0, unit: "°F", windUnit: "mph", fetchedAt: "2026-09-18T13:00:00Z", stale: false,
  });
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  expect(localStorage.getItem("hearthland.weather.history.v1")).toContain("saved");
});
