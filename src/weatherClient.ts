import type { WeatherConfig } from "./WeatherSettings";

export type Forecast = {
  provider: WeatherConfig["provider"];
  location: string;
  temperature: number;
  apparentTemperature: number;
  high: number;
  low: number;
  rainChance: number;
  windSpeed: number;
  weatherCode: number;
  unit: "°F" | "°C";
  windUnit: "mph" | "km/h";
  fetchedAt: string;
  stale: boolean;
  daily?: ForecastDay[];
};
export type ForecastDay = {
  date: string;
  high: number;
  low: number;
  rainChance: number;
  windSpeed: number;
  weatherCode: number;
};
type GeocodeResponse = {
  results?: Array<{
    name: string;
    latitude: number;
    longitude: number;
    admin1?: string;
  }>;
};
type ForecastResponse = {
  current?: {
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  daily?: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
    weather_code: number[];
  };
};
const cacheKey = "hearthland.weather.forecast.v1";

export function weatherLocationCandidates(config: WeatherConfig): string[] {
  if (config.locationMode === "postal") return [config.postalCode.trim()];
  const address = config.address.trim();
  const zip = address.match(/\b\d{5}(?:-\d{4})?\b/)?.[0] ?? "";
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const city = parts.length >= 2 ? parts[parts.length - 2] : "";
  const state = parts.at(-1)?.match(/\b[A-Za-z]{2}\b/)?.[0].toUpperCase() ?? "";
  const broad = city && state ? `${city}, ${state}` : "";
  const nonStreetPlace = /^\d+\s/.test(address) ? "" : address;
  return [...new Set([broad, zip, nonStreetPlace].filter(Boolean))];
}

export function weatherDescription(code: number): string {
  if (code === 0) return "Clear sky";
  if ([1, 2, 3].includes(code)) return "Partly cloudy";
  if ([45, 48].includes(code)) return "Foggy";
  if (code >= 51 && code <= 67) return "Rain or drizzle";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 95) return "Thunderstorms";
  return "Current conditions";
}
export function readWeatherConfig(): WeatherConfig | null {
  try {
    const value = localStorage.getItem("hearthland.weather.config.v1");
    return value ? (JSON.parse(value) as WeatherConfig) : null;
  } catch {
    return null;
  }
}
export function readCachedForecast(): Forecast | null {
  try {
    const value = localStorage.getItem(cacheKey);
    return value ? (JSON.parse(value) as Forecast) : null;
  } catch {
    return null;
  }
}
function request(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10_000);
  return fetch(url, { signal: controller.signal }).finally(() =>
    window.clearTimeout(timer),
  );
}

export async function fetchOpenMeteo(
  config: WeatherConfig,
  force = false,
): Promise<Forecast> {
  const cached = readCachedForecast();
  const age = cached
    ? Date.now() - Date.parse(cached.fetchedAt)
    : Number.POSITIVE_INFINITY;
  if (!force && cached?.provider === "open_meteo" && age < config.refreshMinutes * 60_000)
    return { ...cached, stale: false };
  try {
    let place: GeocodeResponse["results"] extends Array<infer P> | undefined ? P | undefined : never;
    for (const locationQuery of weatherLocationCandidates(config)) {
      const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
      geoUrl.searchParams.set("name", locationQuery);
      geoUrl.searchParams.set("count", "1");
      geoUrl.searchParams.set("language", "en");
      geoUrl.searchParams.set("countryCode", "US");
      const geoResponse = await request(geoUrl.toString());
      if (!geoResponse.ok) continue;
      const geo = (await geoResponse.json()) as GeocodeResponse;
      const candidate = geo.results?.[0];
      if (candidate && Number.isFinite(candidate.latitude) && Number.isFinite(candidate.longitude)) {
        place = candidate;
        break;
      }
    }
    if (!place) throw new Error("Location not found. Include a city and state or a 5-digit ZIP code.");
    const fahrenheit = config.temperatureUnit === "fahrenheit";
    const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
    forecastUrl.searchParams.set("latitude", String(place.latitude));
    forecastUrl.searchParams.set("longitude", String(place.longitude));
    forecastUrl.searchParams.set(
      "current",
      "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
    );
    forecastUrl.searchParams.set(
      "daily",
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,weather_code",
    );
    forecastUrl.searchParams.set(
      "temperature_unit",
      fahrenheit ? "fahrenheit" : "celsius",
    );
    forecastUrl.searchParams.set("wind_speed_unit", fahrenheit ? "mph" : "kmh");
    forecastUrl.searchParams.set("timezone", "auto");
    forecastUrl.searchParams.set("forecast_days", "5");
    const response = await request(forecastUrl.toString());
    if (!response.ok) throw new Error("Forecast request failed.");
    const data = (await response.json()) as ForecastResponse;
    if (
      !data.current ||
      !data.daily?.temperature_2m_max?.length ||
      !data.daily.temperature_2m_min?.length
    )
      throw new Error("Weather service returned incomplete data.");
    const result: Forecast = {
      provider: "open_meteo",
      location: [place.name, place.admin1].filter(Boolean).join(", "),
      temperature: data.current.temperature_2m,
      apparentTemperature: data.current.apparent_temperature,
      high: data.daily.temperature_2m_max[0],
      low: data.daily.temperature_2m_min[0],
      rainChance: data.daily.precipitation_probability_max?.[0] ?? 0,
      windSpeed: data.current.wind_speed_10m,
      weatherCode: data.current.weather_code,
      unit: fahrenheit ? "°F" : "°C",
      windUnit: fahrenheit ? "mph" : "km/h",
      fetchedAt: new Date().toISOString(),
      stale: false,
      daily: data.daily.time.map((date, index) => ({
        date,
        high: data.daily!.temperature_2m_max[index],
        low: data.daily!.temperature_2m_min[index],
        rainChance: data.daily!.precipitation_probability_max?.[index] ?? 0,
        windSpeed: data.daily!.wind_speed_10m_max?.[index] ?? 0,
        weatherCode: data.daily!.weather_code?.[index] ?? 0,
      })),
    };
    localStorage.setItem(cacheKey, JSON.stringify(result));
    return result;
  } catch (error) {
    if (cached) return { ...cached, stale: true };
    throw error;
  }
}
