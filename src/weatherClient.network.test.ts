// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordProviderConsent } from "./application/externalAdapters";
import { fetchOpenMeteo } from "./weatherClient";
import type { WeatherConfig } from "./WeatherSettings";

const config: WeatherConfig = { enabled:true, provider:"open_meteo", locationMode:"address", address:"123 Farm Road, Ames, IA 50010", postalCode:"50010", temperatureUnit:"fahrenheit", serviceUrl:"", apiKey:"", refreshMinutes:60, latitude:41.999, longitude:-93.999 };

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe("Weather network privacy", () => {
  it("reports a service failure separately from an unmatched location", async () => {
    recordProviderConsent("open_meteo");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Unavailable", { status: 503 }));
    await expect(fetchOpenMeteo(config, true)).rejects.toThrow("Location lookup service is unavailable");
  });
  it("geocodes a regional location instead of transmitting saved exact coordinates", async () => {
    recordProviderConsent("open_meteo");
    const fetcher = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ results:[{ name:"Ames", admin1:"Iowa", latitude:42.03, longitude:-93.62 }] }), { status:200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ current:{temperature_2m:70,apparent_temperature:70,weather_code:0,wind_speed_10m:2}, daily:{time:["2026-07-28"],temperature_2m_max:[75],temperature_2m_min:[60],precipitation_probability_max:[0],wind_speed_10m_max:[2],weather_code:[0]} }), { status:200 }));
    await fetchOpenMeteo(config, true);
    const first = String(fetcher.mock.calls[0][0]), second = String(fetcher.mock.calls[1][0]);
    expect(first).toContain("Ames%2C+IA");
    expect(first).not.toContain("123+Farm");
    expect(second).toContain("latitude=42.03");
    expect(second).not.toContain("41.999");
  });
});
