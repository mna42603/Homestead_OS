import { describe, expect, it } from "vitest";
import { validateWeatherConfig } from "./WeatherSettings";
const config = { enabled: true, provider: "open_meteo" as const, locationMode: "postal" as const, postalCode: "", address: "", temperatureUnit: "fahrenheit" as const, serviceUrl: "", apiKey: "", refreshMinutes: 180 as const, latitude: null, longitude: null };

describe("Weather location contract", () => {
  it("can save units with weather off and no location, approval, or credential", () => {
    expect(validateWeatherConfig({ ...config, enabled: false, provider: "visual_crossing" })).toEqual([]);
  });
  it("accepts a postal code without treating a ZIP label as identity", () => {
    expect(validateWeatherConfig({ ...config, postalCode: "SW1A 1AA" })).toEqual([]);
    expect(validateWeatherConfig({ ...config, postalCode: "?" })).toContain("Enter a postal code or use a full address.");
  });
});
