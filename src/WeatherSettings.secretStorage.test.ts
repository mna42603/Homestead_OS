import { describe, expect, it } from "vitest";
import { saveWeatherConfig, type WeatherConfig } from "./WeatherSettings";

const config: WeatherConfig = {
  enabled: true, provider: "visual_crossing", locationMode: "postal", postalCode: "12345", address: "",
  temperatureUnit: "fahrenheit", serviceUrl: "", apiKey: "weather-secret-marker", refreshMinutes: 180,
  latitude: null, longitude: null,
};

describe("weather credential persistence", () => {
  it("never writes a provider credential to browser settings storage", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    saveWeatherConfig(config, storage);
    expect([...values.values()].join("\n")).not.toContain("weather-secret-marker");
    expect(JSON.parse(values.get("hearthland.weather.config.v1")!)).not.toHaveProperty("apiKey");
  });
});
