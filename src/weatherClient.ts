import { loadWeatherConfig, type WeatherConfig } from "./WeatherSettings";
import {loadHomesteadProfile} from "./homesteadProfile";
import { externalFetch, grantProviderConsent, type ProviderId } from "./externalAdapters";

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
  staleReason?: string;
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

const stateCodes:Record<string,string>={alabama:"AL",alaska:"AK",arizona:"AZ",arkansas:"AR",california:"CA",colorado:"CO",connecticut:"CT",delaware:"DE",florida:"FL",georgia:"GA",hawaii:"HI",idaho:"ID",illinois:"IL",indiana:"IN",iowa:"IA",kansas:"KS",kentucky:"KY",louisiana:"LA",maine:"ME",maryland:"MD",massachusetts:"MA",michigan:"MI",minnesota:"MN",mississippi:"MS",missouri:"MO",montana:"MT",nebraska:"NE",nevada:"NV","new hampshire":"NH","new jersey":"NJ","new mexico":"NM","new york":"NY","north carolina":"NC","north dakota":"ND",ohio:"OH",oklahoma:"OK",oregon:"OR",pennsylvania:"PA","rhode island":"RI","south carolina":"SC","south dakota":"SD",tennessee:"TN",texas:"TX",utah:"UT",vermont:"VT",virginia:"VA",washington:"WA","west virginia":"WV",wisconsin:"WI",wyoming:"WY"};
export function weatherLocationCandidates(config: WeatherConfig): string[] {
  if (config.locationMode === "postal") return [config.postalCode.trim()];
  const address = config.address.trim();
  const zip = address.match(/\b\d{5}(?:-\d{4})?\b/)?.[0] ?? "";
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const city = parts.length >= 2 ? parts[parts.length - 2] : "";
  const statePart=(parts.at(-1)??"").replace(zip,"").trim();
  const state=/^[A-Za-z]{2}$/.test(statePart)?statePart.toUpperCase():stateCodes[statePart.toLowerCase()]??"";
  const broad = city && state ? `${city}, ${state}` : "";
  const nonStreetPlace = /^\d+\s/.test(address) ? "" : address;
  return [...new Set([broad, zip, city, nonStreetPlace].filter(Boolean))];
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
    const saved=loadWeatherConfig();
    const profile=loadHomesteadProfile();
    return {...saved,address:saved.address||profile.address,postalCode:saved.postalCode||profile.postalCode,latitude:saved.latitude??profile.latitude,longitude:saved.longitude??profile.longitude};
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
function request(provider: ProviderId, url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10_000);
  return externalFetch(provider, url, { signal: controller.signal }).finally(() =>
    window.clearTimeout(timer),
  );
}

export async function fetchOpenMeteo(
  config: WeatherConfig,
  force = false,
): Promise<Forecast> {
  if (config.enabled) { grantProviderConsent("weather"); grantProviderConsent("geocoding"); }
  const cached = readCachedForecast();
  const age = cached
    ? Date.now() - Date.parse(cached.fetchedAt)
    : Number.POSITIVE_INFINITY;
  if (!force && cached?.provider === config.provider && age < config.refreshMinutes * 60_000)
    return { ...cached, stale: false };
  try {
    let place: GeocodeResponse["results"] extends Array<infer P> | undefined ? P | undefined : never;
    if(Number.isFinite(config.latitude)&&Number.isFinite(config.longitude)) place={name:config.address.trim()||config.postalCode.trim()||"Saved homestead",latitude:config.latitude!,longitude:config.longitude!};
    for (const locationQuery of weatherLocationCandidates(config)) {
      const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
      geoUrl.searchParams.set("name", locationQuery);
      geoUrl.searchParams.set("count", "1");
      geoUrl.searchParams.set("language", "en");
      geoUrl.searchParams.set("countryCode", "US");
      const geoResponse = await request("geocoding", geoUrl.toString());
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
    const endpoint=config.provider==="open_meteo_noaa"?"https://api.open-meteo.com/v1/gfs":config.provider==="open_meteo_ecmwf"?"https://api.open-meteo.com/v1/ecmwf":"https://api.open-meteo.com/v1/forecast";
    const forecastUrl = new URL(endpoint);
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
    const response = await request("weather", forecastUrl.toString());
    if (!response.ok) throw new Error("Forecast request failed.");
    const data = (await response.json()) as ForecastResponse;
    if (
      !data.current ||
      !data.daily?.temperature_2m_max?.length ||
      !data.daily.temperature_2m_min?.length
    )
      throw new Error("Weather service returned incomplete data.");
    const result: Forecast = {
      provider: config.provider,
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
    if (cached) return { ...cached, stale: true, staleReason: error instanceof Error ? error.message : "Weather refresh failed." };
    throw error;
  }
}
