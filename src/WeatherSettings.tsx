import { useState } from "react";
import {
  CloudSun,
  Eye,
  EyeOff,
  LockKeyhole,
  MapPin,
  Save,
  Thermometer,
  WifiOff,
} from "lucide-react";
import { loadHomesteadProfile } from "./homesteadProfile";
import { localApiRequest } from "./localApi";
import { synchronizeWeatherSettings } from "./settingsRegistry";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { getCapabilityState } from "./settingsRegistry";
import { externalProviderState, hasProviderConsent, providerHealth, providerMetadata } from "./application/externalAdapters";
import "./weatherSettings.css";
import "./weatherProviders.css";

export type WeatherConfig = {
  enabled: boolean;
  provider: "open_meteo" | "open_meteo_noaa" | "open_meteo_ecmwf" | "nws" | "visual_crossing" | "home_assistant" | "mqtt" | "personal_station";
  locationMode: "postal" | "address";
  postalCode: string;
  address: string;
  temperatureUnit: "fahrenheit" | "celsius";
  serviceUrl: string;
  apiKey: string;
  refreshMinutes: 60 | 180 | 360;
  latitude: number | null;
  longitude: number | null;
};
const defaults: WeatherConfig = {
  enabled: false,
  provider: "nws",
  locationMode: "postal",
  postalCode: "",
  address: "",
  temperatureUnit: "fahrenheit",
  serviceUrl: "",
  apiKey: "",
  refreshMinutes: 180,
  latitude: null,
  longitude: null,
};
const storageKey = "hearthland.weather.config.v1";
function loadConfig(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): WeatherConfig {
  try {
    const authoritative = storage === localStorage ? productionDataPlatform.readDocument<WeatherConfig>("settings", storageKey) : null;
    const value = authoritative ? JSON.stringify(authoritative) : storage.getItem(storageKey);
    if (!value) return defaults;
    const parsed = { ...defaults, ...(JSON.parse(value) as Partial<WeatherConfig>) };
    if (parsed.apiKey) {
      const redacted = { ...parsed, apiKey: "" };
      storage.setItem(storageKey, JSON.stringify(redacted));
      return redacted;
    }
    return parsed;
  } catch {
    return defaults;
  }
}

export function loadWeatherConfig(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): WeatherConfig {
  const legacy = loadConfig(storage);
  const integration = getCapabilityState("capability.weather-integration", storage);
  const provider = getCapabilityState("capability.weather-provider", storage);
  return { ...legacy, enabled: integration.enabled && integration.value === true, provider: provider.value as WeatherConfig["provider"] };
}
function withHomesteadLocation(config: WeatherConfig): WeatherConfig {
  const profile = loadHomesteadProfile();
  return { ...config, locationMode: profile.address.trim() ? "address" : "postal", address: profile.address, postalCode: profile.postalCode, latitude: profile.latitude, longitude: profile.longitude };
}

export function validateWeatherConfig(config: WeatherConfig): string[] {
  const errors: string[] = [];
  if (
    config.locationMode === "postal" &&
    !/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/.test(config.postalCode.trim())
  )
    errors.push("Enter a postal code or use a full address.");
  if (
    config.locationMode === "address" &&
    (config.address.trim().length < 5 ||
      (!/\b\d{5}(?:-\d{4})?\b/.test(config.address) &&
        !/,[^,]+,?\s+[A-Za-z]{2}\b/.test(config.address)))
  )
    errors.push("Include a city and region or postal code so weather can find the area.");
  if (config.enabled && config.provider === "visual_crossing" && !config.apiKey.trim())
    errors.push("Visual Crossing requires a user-supplied API key.");
  if (config.enabled && config.provider === "home_assistant" && !config.apiKey.trim())
    errors.push("Home Assistant requires a long-lived access token.");
  const needsEndpoint = ["home_assistant", "mqtt", "personal_station"].includes(config.provider);
  if (config.enabled && needsEndpoint) {
    try {
      const url = new URL(config.serviceUrl);
      if (
        url.protocol !== "https:" &&
        url.hostname !== "localhost" &&
        url.hostname !== "127.0.0.1"
      )
        errors.push("Weather service must use HTTPS or a local address.");
    } catch {
      errors.push("Enter a valid local-source URL before enabling weather.");
    }
  }
  return errors;
}


export function saveWeatherConfig(config: WeatherConfig, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  const stored = { ...config, apiKey: "" };
  synchronizeWeatherSettings(stored, storage);
  const browserStorage = typeof localStorage !== "undefined" && storage === localStorage;
  if (!(browserStorage && productionDataPlatform.writeDocument("settings", storageKey, "weather-config", stored))) storage.setItem(storageKey, JSON.stringify(stored));
}
export function WeatherSettings() {
  const [config, setConfig] = useState(() => withHomesteadLocation(loadWeatherConfig()));
  const homestead = loadHomesteadProfile();
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [showKey, setShowKey] = useState(false);
  const providers = {
    open_meteo: { name: "Open-Meteo Best Match", role: "Free / no key · automatic multi-model" },
    open_meteo_noaa: { name: "NOAA GFS & HRRR", role: "Free / no key · Open-Meteo model feed" },
    open_meteo_ecmwf: { name: "ECMWF Open Data", role: "Free / no key · Open-Meteo model feed" },
    nws: { name: "National Weather Service", role: "U.S. production default" },
    visual_crossing: { name: "Visual Crossing", role: "Global fallback · your API key" },
    home_assistant: { name: "Home Assistant", role: "Local source" },
    mqtt: { name: "MQTT", role: "Local source" },
    personal_station: { name: "Personal weather station", role: "Local source" },
  } as const;
  const localProvider = ["home_assistant", "mqtt", "personal_station"].includes(config.provider);
  const providerDisclosure = providerMetadata(config.provider);
  const providerState = externalProviderState(config.provider);
  const providerStatus = providerHealth(config.provider);
  const lastConnection = providerStatus.lastSuccessAt ? new Date(providerStatus.lastSuccessAt).toLocaleString() : "Never";
  function update<K extends keyof WeatherConfig>(
    key: K,
    value: WeatherConfig[K],
  ) {
    setConfig((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }
  function save(event: React.FormEvent) {
    event.preventDefault();
    const synced = withHomesteadLocation(config);
    setConfig(synced);
    const nextErrors = validateWeatherConfig(synced);
    setErrors(nextErrors);
    if (nextErrors.length) return;
    if (synced.enabled && !hasProviderConsent(synced.provider)) { setErrors(["Review and approve this provider in External services before enabling it."]); return; }
    if (synced.apiKey.trim() && ["visual_crossing", "home_assistant"].includes(synced.provider)) {
      void localApiRequest<void>("/api/weather/credentials", { method: "POST", body: JSON.stringify({ provider: synced.provider, secret: synced.apiKey }) }).catch((error: unknown) => setErrors([error instanceof Error ? error.message : "Weather credential could not be protected."]));
    }
    saveWeatherConfig(synced);
    setConfig((current) => ({ ...current, apiKey: "" }));
    setSaved(true);
  }
  return (
    <div className="weather-settings-page">
      <section className="page-title">
        <div>
          <span className="eyebrow">Settings</span>
          <h1>Weather & units</h1>
          <p>
            Configure local forecasts and the measurement units used around your
            homestead.
          </p>
        </div>
      </section>
      <form onSubmit={save} className="settings-form">
        <section className="settings-card">
          <div className="settings-card-head">
            <span>
              <CloudSun />
            </span>
            <div>
              <h2>Local weather</h2>
              <p>Weather connections are disabled until you turn them on.</p>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(event) => update("enabled", event.target.checked)}
              />
              <i />
              <b>{config.enabled ? "Enabled" : "Disabled"}</b>
            </label>
          </div>
          <div className="settings-body">
            <div className="saved-weather-location">
              <MapPin />
              <div>
                <b>{homestead.address.trim() || (homestead.postalCode.trim() ? "Postal " + homestead.postalCode.trim() : "No homestead location saved")}</b>
                <p>{homestead.address.trim() ? "Using the full address saved in Homestead Setup for more precise local weather." : homestead.postalCode.trim() ? "Using the postal code saved in Homestead Setup. Forecasts are regional rather than property-specific." : "Add a postal code or full address once in Homestead Setup."}</p>
                <a href="#setup">Change location in Homestead Setup</a>
              </div>
            </div>            <div className="privacy-callout">
              <LockKeyhole />
              <div>
                <b>Stored locally</b>
                <p>
                  Your location stays on this computer. When weather is enabled,
                  only the city/state or ZIP needed for matching is sent to your
                  configured weather service.
                </p>
              </div>
            </div>
          </div>
        </section>
        <section className="settings-card">
          <div className="settings-card-head">
            <span>
              <Thermometer />
            </span>
            <div>
              <h2>Units</h2>
              <p>Used for forecasts and animal temperature records.</p>
            </div>
          </div>
          <div className="settings-body two-col">
            <label className="field">
              Temperature
              <select
                value={config.temperatureUnit}
                onChange={(event) =>
                  update(
                    "temperatureUnit",
                    event.target.value as WeatherConfig["temperatureUnit"],
                  )
                }
              >
                <option value="fahrenheit">Fahrenheit (°F)</option>
                <option value="celsius">Celsius (°C)</option>
              </select>
            </label>
            <label className="field">
              Forecast refresh
              <select
                value={config.refreshMinutes}
                onChange={(event) =>
                  update(
                    "refreshMinutes",
                    Number(
                      event.target.value,
                    ) as WeatherConfig["refreshMinutes"],
                  )
                }
              >
                <option value={60}>Every hour</option>
                <option value={180}>Every 3 hours</option>
                <option value={360}>Every 6 hours</option>
              </select>
            </label>
          </div>
        </section>
        <section className="settings-card">
          <div className="settings-card-head">
            <span>
              <WifiOff />
            </span>
            <div>
              <h2>Weather service</h2>
              <p>
                Bring your own provider. Hearthland does not proxy or receive
                these requests.
              </p>
            </div>
          </div>
          <div className="settings-body two-col">
            <label className="field">
              Provider
              <select value={config.provider} onChange={(event) => update("provider", event.target.value as WeatherConfig["provider"])}>
                {Object.entries(providers).map(([id, provider]) => <option value={id} key={id}>{provider.name} — {provider.role}</option>)}
              </select>
            </label>
            <div className="provider-role"><b>{providers[config.provider].name}</b><span>{providers[config.provider].role}</span><small>Data sent: {providerDisclosure.dataClasses.join(", ")}. Offline: {providerDisclosure.offlineBehavior.replace("-", " ")}. Consent: {providerState.status}. Connection: {providerStatus.status}{providerStatus.stale ? " (stale)" : ""}.</small></div>
            {localProvider && <label className="field">
              Local source URL
              <input type="url" value={config.serviceUrl} onChange={(event) => update("serviceUrl", event.target.value)} placeholder="http://homeassistant.local:8123" />
            </label>}
            {["visual_crossing", "home_assistant"].includes(config.provider) && <label className="field">
              {config.provider === "home_assistant" ? "Home Assistant access token" : "Visual Crossing API key"}{" "}
              <span className="secret-input">
                <input
                  type={showKey ? "text" : "password"}
                  value={config.apiKey}
                  onChange={(event) => update("apiKey", event.target.value)}
                  autoComplete="off"
                />
                <button
                  type="button"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  onClick={() => setShowKey((value) => !value)}
                >
                  {showKey ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>}
            <div className="provider-note">Free, no-key choices include NWS observations, Open-Meteo Best Match, NOAA GFS/HRRR, and ECMWF Open Data. Key-based and local sources remain optional.</div>
            <div className="connection-summary">
              <span>
                <b>Data sent</b>Selected location and forecast request
              </span>
              <span>
                <b>Destination</b>
                {localProvider ? config.serviceUrl || "Not configured" : providers[config.provider].name}
              </span>
              <span>
                <b>Last connection</b>{lastConnection}
              </span>
            </div>
          </div>
        </section>
        {errors.length > 0 && (
          <div className="settings-errors" role="alert">
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        )}
        <div className="settings-actions">
          <span>{saved && "Settings saved locally."}</span>
          <button className="primary" type="submit">
            <Save />
            Save settings
          </button>
        </div>
      </form>
    </div>
  );
}
