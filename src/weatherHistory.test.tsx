// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { summarizeWeatherForPlants, type WeatherObservation } from "./weatherHistory";
import { WeatherHistoryPage } from "./WeatherHistoryPage";

const observation = (patch: Partial<WeatherObservation> = {}): WeatherObservation => ({ id: "test-weather", provider: "open_meteo", location: "Synthetic location", temperature: 50, apparentTemperature: 50, high: 68, low: 32, rainChance: 0, windSpeed: 20, unit: "°F", windUnit: "mph", fetchedAt: new Date().toISOString(), ...patch });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 8, 14, 12)); (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => vi.useRealTimers());

it("excludes old, future, invalid-time, and incomplete observations", () => {
  const summary = summarizeWeatherForPlants([observation({ fetchedAt: "2026-08-01" }), observation({ fetchedAt: "2099-01-01" }), observation({ fetchedAt: "bad" }), observation({ high: NaN })]);
  expect(summary.observationCount).toBe(0);
  expect(summary.averageHigh).toBeNull();
});
it("normalizes mixed temperature units and evaluates wind in each observation's unit", () => {
  const summary = summarizeWeatherForPlants([observation(), observation({ unit: "°C", high: 20, low: 0, windUnit: "km/h", windSpeed: 25 })]);
  expect(summary.averageHigh).toBe(68);
  expect(summary.averageLow).toBe(32);
  expect(summary.freezingNights).toBe(2);
  expect(summary.windyDays).toBe(1);
});
it("shows unknown risks and withholds outdoor-work guidance for an old forecast", async () => {
  localStorage.setItem("hearthland.weather.forecast.v1", JSON.stringify({ ...observation({ fetchedAt: "2026-08-01" }), stale: false, daily: [{ date: "2026-09-14", high: 70, low: 50, rainChance: 0, windSpeed: 0 }] }));
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<WeatherHistoryPage />));
    expect(host.textContent).toContain("risk are unknown");
    expect(host.textContent).toContain("Forecast needs a refresh");
    expect(host.textContent).not.toContain("Good outdoor work window");
    expect(host.textContent).not.toContain("No freezing observations");
  } finally { await act(async () => root.unmount()); }
});
