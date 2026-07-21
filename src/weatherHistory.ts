import type { Forecast } from "./weatherClient";
import { productionDataPlatform } from "./dataPlatformRuntime";

export type WeatherObservation = Pick<
  Forecast,
  | "provider"
  | "location"
  | "temperature"
  | "apparentTemperature"
  | "high"
  | "low"
  | "rainChance"
  | "windSpeed"
  | "unit"
  | "windUnit"
  | "fetchedAt"
> & { id: string };

export type PlantWeatherSummary = {
  observationCount: number;
  averageHigh: number | null;
  averageLow: number | null;
  rainRiskDays: number;
  freezingNights: number;
  hotDays: number;
  windyDays: number;
};

const historyKey = "hearthland.weather.history.v1";
const maxHistoryDays = 30;

export function readWeatherHistory(): WeatherObservation[] {
  const authoritative = productionDataPlatform.readSourceCollection<WeatherObservation>("weather", historyKey);
  if (authoritative) return authoritative.map(item => ({ ...item, id: item.id || `weather:${item.provider}:${item.location}:${item.fetchedAt}` }));
  try {
    const value = JSON.parse(localStorage.getItem(historyKey) ?? "[]");
    return Array.isArray(value) ? value.map(item => ({ ...item, id: item.id || `weather:${item.provider}:${item.location}:${item.fetchedAt}` })) : [];
  } catch {
    return [];
  }
}

export function recordWeatherObservation(forecast: Forecast): void {
  if (forecast.stale) return;
  const observation: WeatherObservation = {
    id: `weather:${forecast.provider}:${forecast.location}:${forecast.fetchedAt}`,
    provider: forecast.provider,
    location: forecast.location,
    temperature: forecast.temperature,
    apparentTemperature: forecast.apparentTemperature,
    high: forecast.high,
    low: forecast.low,
    rainChance: forecast.rainChance,
    windSpeed: forecast.windSpeed,
    unit: forecast.unit,
    windUnit: forecast.windUnit,
    fetchedAt: forecast.fetchedAt,
  };
  const cutoff = Date.now() - maxHistoryDays * 86_400_000;
  const sameHour = (item: WeatherObservation) =>
    item.provider === observation.provider &&
    item.location === observation.location &&
    Math.abs(Date.parse(item.fetchedAt) - Date.parse(observation.fetchedAt)) < 3_600_000;
  const next = [observation, ...readWeatherHistory().filter((item) =>
    Date.parse(item.fetchedAt) >= cutoff && !sameHour(item),
  )].slice(0, 240);
  if (!productionDataPlatform.writeSourceCollection("weather", historyKey, "weather-observation", next)) localStorage.setItem(historyKey, JSON.stringify(next));
  window.dispatchEvent(new Event("hearthland-weather-history"));
}

export function summarizeWeatherForPlants(
  history = readWeatherHistory(),
): PlantWeatherSummary {
  const recent = history.filter(
    (item) => Date.now() - Date.parse(item.fetchedAt) <= 7 * 86_400_000,
  );
  const fahrenheit = recent[0]?.unit !== "°C";
  const freeze = fahrenheit ? 32 : 0;
  const hot = fahrenheit ? 90 : 32;
  const windy = fahrenheit ? 20 : 32;
  const average = (values: number[]) =>
    values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  return {
    observationCount: recent.length,
    averageHigh: average(recent.map((item) => item.high)),
    averageLow: average(recent.map((item) => item.low)),
    rainRiskDays: recent.filter((item) => item.rainChance >= 50).length,
    freezingNights: recent.filter((item) => item.low <= freeze).length,
    hotDays: recent.filter((item) => item.high >= hot).length,
    windyDays: recent.filter((item) => item.windSpeed >= windy).length,
  };
}

