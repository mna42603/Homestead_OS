import type { WeatherConfig } from "./WeatherSettings";
import { fetchOpenMeteo, weatherLocationCandidates, type Forecast } from "./weatherClient";
import { invokeExternalAdapter } from "./application/externalAdapters";
const cacheKey = "hearthland.weather.forecast.v1";
const get = (provider: WeatherConfig["provider"], url: string, init?: RequestInit) => invokeExternalAdapter({ providerId: provider, url, init });
const q = (c: WeatherConfig) =>
  c.locationMode === "postal" ? c.postalCode.trim() : c.address.trim();
export const parseWindSpeed = (v: string | number) =>
  typeof v === "number" ? v : Number(v.match(/[\d.]+/)?.[0] ?? 0);
const code = (s: string) =>
  /thunder/i.test(s)
    ? 95
    : /snow/i.test(s)
      ? 71
      : /rain|shower/i.test(s)
        ? 61
        : /fog/i.test(s)
          ? 45
          : /cloud/i.test(s)
            ? 2
            : 0;
async function coords(c: WeatherConfig) {
  for (const query of weatherLocationCandidates(c)) {
    const u = new URL("https://geocoding-api.open-meteo.com/v1/search");
    u.searchParams.set("name", query);
    u.searchParams.set("count", "1");
    u.searchParams.set("countryCode", "US");
    const r = await get(c.provider, u.toString());
    if (!r.ok) throw new Error("Location lookup service is unavailable. Try again shortly; your saved location has not changed.");
    const d = (await r.json()) as { results?: Array<{ latitude: number; longitude: number; name: string; admin1?: string }> };
    if (r.ok && d.results?.[0]) return d.results[0];
  }
  throw new Error("Location not found. Include a city and state or a 5-digit ZIP code.");
}
async function nws(c: WeatherConfig): Promise<Forecast> {
  const p = await coords(c);
  const headers = {
    Accept: "application/geo+json",
    "User-Agent": "Hearthland/0.1 local self-hosted application",
  };
  const pr = await get(c.provider,
    `https://api.weather.gov/points/${p.latitude},${p.longitude}`,
    { headers },
  );
  const pd = (await pr.json()) as { properties?: { forecast?: string } };
  if (!pr.ok || !pd.properties?.forecast)
    throw new Error("NWS location lookup failed.");
  const r = await get(c.provider, pd.properties.forecast, { headers });
  const d = (await r.json()) as {
    properties?: {
      periods?: Array<{
        temperature: number;
        windSpeed: string;
        shortForecast: string;
        probabilityOfPrecipitation?: { value?: number };
        isDaytime: boolean;
      }>;
    };
  };
  const periods = d.properties?.periods ?? [];
  if (!r.ok || !periods.length) throw new Error("NWS forecast is unavailable.");
  const cur = periods[0],
    day = periods.find((x) => x.isDaytime) ?? cur,
    night = periods.find((x) => !x.isDaytime) ?? cur,
    celsius = c.temperatureUnit === "celsius",
    cv = (n: number) => (celsius ? ((n - 32) * 5) / 9 : n);
  return {
    provider: "nws",
    location: [p.name, p.admin1].filter(Boolean).join(", "),
    temperature: cv(cur.temperature),
    apparentTemperature: cv(cur.temperature),
    high: cv(day.temperature),
    low: cv(night.temperature),
    rainChance: cur.probabilityOfPrecipitation?.value ?? 0,
    windSpeed: parseWindSpeed(cur.windSpeed) * (celsius ? 1.60934 : 1),
    weatherCode: code(cur.shortForecast),
    unit: celsius ? "°C" : "°F",
    windUnit: celsius ? "km/h" : "mph",
    fetchedAt: new Date().toISOString(),
    stale: false,
    daily: periods.filter((period) => period.isDaytime).slice(0, 5).map((period, index) => {
      const night = periods.slice(periods.indexOf(period) + 1).find((item) => !item.isDaytime) ?? period;
      return {
        date: new Date(Date.now() + index * 86_400_000).toISOString().slice(0, 10),
        high: cv(period.temperature),
        low: cv(night.temperature),
        rainChance: period.probabilityOfPrecipitation?.value ?? 0,
        windSpeed: parseWindSpeed(period.windSpeed) * (celsius ? 1.60934 : 1),
        weatherCode: code(period.shortForecast),
      };
    }),
  };
}
async function visual(c: WeatherConfig): Promise<Forecast> {
  const group = c.temperatureUnit === "fahrenheit" ? "us" : "metric",
    u = new URL(
      `https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${encodeURIComponent(q(c))}/today`,
    );
  u.searchParams.set("unitGroup", group);
  u.searchParams.set("include", "current,days");
  u.searchParams.set("key", c.apiKey);
  u.searchParams.set("contentType", "json");
  const r = await get(c.provider, u.toString());
  const d = (await r.json()) as {
    resolvedAddress?: string;
    currentConditions?: {
      temp: number;
      feelslike: number;
      windspeed: number;
      precipprob: number;
      conditions: string;
    };
    days?: Array<{
      tempmax: number;
      tempmin: number;
      precipprob: number;
      conditions: string;
    }>;
  };
  const x = d.currentConditions,
    y = d.days?.[0];
  if (!r.ok || !x || !y)
    throw new Error("Visual Crossing forecast is unavailable.");
  return {
    provider: "visual_crossing",
    location: d.resolvedAddress ?? q(c),
    temperature: x.temp,
    apparentTemperature: x.feelslike,
    high: y.tempmax,
    low: y.tempmin,
    rainChance: x.precipprob ?? y.precipprob,
    windSpeed: x.windspeed,
    weatherCode: code(x.conditions),
    unit: group === "us" ? "°F" : "°C",
    windUnit: group === "us" ? "mph" : "km/h",
    fetchedAt: new Date().toISOString(),
    stale: false,
  };
}
async function local(c: WeatherConfig): Promise<Forecast> {
  if (c.provider === "mqtt")
    throw new Error(
      "MQTT requires the desktop background service and topic configuration.",
    );
  const base = c.serviceUrl.replace(/\/$/, ""),
    url =
      c.provider === "home_assistant"
        ? `${base}/api/states/weather.home`
        : base,
    r = await get(c.provider,
      url,
      c.apiKey
        ? { headers: { Authorization: `Bearer ${c.apiKey}` } }
        : undefined,
    ),
    raw = (await r.json()) as Record<string, unknown>,
    a = (c.provider === "home_assistant" ? raw.attributes : raw) as Record<
      string,
      unknown
    >,
    t = Number(a.temperature);
  if (!r.ok || !Number.isFinite(t))
    throw new Error("Local source did not provide a numeric temperature.");
  const unit = String(a.temperature_unit ?? "°F") === "°C" ? "°C" : "°F";
  return {
    provider: c.provider,
    location: String(a.friendly_name ?? "Local weather station"),
    temperature: t,
    apparentTemperature: Number(a.apparent_temperature ?? t),
    high: Number(a.temperature_high ?? t),
    low: Number(a.temperature_low ?? t),
    rainChance: Number(a.precipitation_probability ?? 0),
    windSpeed: Number(a.wind_speed ?? 0),
    weatherCode: code(String(raw.state ?? a.condition ?? "")),
    unit,
    windUnit: unit === "°F" ? "mph" : "km/h",
    fetchedAt: new Date().toISOString(),
    stale: false,
  };
}
export async function fetchConfiguredWeather(
  c: WeatherConfig,
  force = false,
): Promise<Forecast> {
  if (c.provider.startsWith("open_meteo")) return fetchOpenMeteo(c, force);
  let cached: Forecast | null = null;
  try {
    cached = JSON.parse(
      localStorage.getItem(cacheKey) ?? "null",
    ) as Forecast | null;
  } catch {
    cached = null;
  }
  if (
    !force &&
    cached?.provider === c.provider &&
    Date.now() - Date.parse(cached.fetchedAt) < c.refreshMinutes * 60000
  )
    return { ...cached, stale: false };
  try {
    let f: Forecast;
    if (["nws", "visual_crossing"].includes(c.provider)) {
      try {
        type ServiceForecast = Omit<Forecast, "unit" | "windUnit" | "rainChance" | "windSpeed" | "weatherCode" | "apparentTemperature"> & { temperature_unit: "°F" | "°C"; wind_unit: "mph" | "km/h"; rain_chance: number; wind_speed: number; condition: string; apparent_temperature: number };
        let data: ServiceForecast | null = null;
        let providerError = "Local weather service rejected every saved location candidate.";
        for (const location of weatherLocationCandidates(c)) {
          const response = await invokeExternalAdapter({ providerId: c.provider, url: "http://127.0.0.1:4173/api/weather/forecast", init: {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider: c.provider, location, temperature_unit: c.temperatureUnit, force_refresh: force }),
          }});
          if (response.ok) { data = await response.json() as ServiceForecast; break; }
          try { providerError = ((await response.json()) as {error?:string}).error ?? providerError; } catch { /* Try the next candidate. */ }
        }
        if (!data) throw new Error(providerError);
        f = { ...data, unit: data.temperature_unit, windUnit: data.wind_unit, rainChance: data.rain_chance, windSpeed: data.wind_speed, apparentTemperature: data.apparent_temperature, weatherCode: code(data.condition) };      } catch {
        f = c.provider === "nws" ? await nws(c) : await visual(c);
      }
    } else f =
      c.provider === "nws"
        ? await nws(c)
        : c.provider === "visual_crossing"
          ? await visual(c)
          : await local(c);
    localStorage.setItem(cacheKey, JSON.stringify(f));
    return f;
  } catch (e) {
    if (cached?.provider === c.provider) return { ...cached, stale: true, staleReason: e instanceof Error ? e.message : "Weather refresh failed." };
    throw e;
  }
}
