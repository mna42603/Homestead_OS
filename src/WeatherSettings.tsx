import { useRef, useState } from "react";
import {
  CloudSun,
  Eye,
  EyeOff,
  LockKeyhole,
  MapPin,
  WifiOff,
} from "lucide-react";
import { loadHomesteadProfile, saveHomesteadProfile } from "./homesteadProfile";
import { localApiRequest } from "./localApi";
import { synchronizeWeatherSettings } from "./settingsRegistry";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { getCapabilityState } from "./settingsRegistry";
import { hasProviderConsent, providerHealth } from "./application/externalAdapters";
import "./weatherSettings.css";
import "./weatherProviders.css";
import "./setupSimplification.css";
import { SetupSaveStatus, useSetupAutosave } from "./useSetupAutosave";
import { ExternalServicesPanel } from "./ExternalServicesPanel";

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
      const { apiKey: _secret, ...redacted } = parsed;
      storage.setItem(storageKey, JSON.stringify(redacted));
      return { ...redacted, apiKey: "" };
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
  if (!config.enabled) return errors;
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
  const { apiKey: _secret, ...stored } = config;
  synchronizeWeatherSettings(stored, storage);
  const browserStorage = typeof localStorage !== "undefined" && storage === localStorage;
  if (!(browserStorage && productionDataPlatform.writeDocument("settings", storageKey, "weather-config", stored))) storage.setItem(storageKey, JSON.stringify(stored));
}
export function WeatherSettings() {
  const [config, setConfig] = useState(() => withHomesteadLocation(loadWeatherConfig()));
  const [savingCredential, setSavingCredential] = useState(false);
  const [errors, setErrors] = useState<string[]>([]), [showKey, setShowKey] = useState(false);
  const [, refreshConsent] = useState(0);
  const credentialReady = useRef(new Set(config.enabled ? [config.provider] : []));
  const { apiKey: _secret, ...automatic } = config;
  const autosave = useSetupAutosave(automatic, async value => {
    const next = { ...value, apiKey: "", locationMode: value.address.trim() ? "address" as const : "postal" as const };
    const issues = validateWeatherConfig({ ...next, apiKey: credentialReady.current.has(next.provider) ? "stored" : "" });
    if (next.enabled && !hasProviderConsent(next.provider)) issues.push("Approve the selected service in step 2 before turning weather on.");
    if (issues.length) throw new Error(issues.join(" "));
    await productionDataPlatform.runAtomic(() => {
      const profile = loadHomesteadProfile();
      if (profile.address !== next.address || profile.postalCode !== next.postalCode) saveHomesteadProfile({ ...profile, address: next.address, postalCode: next.postalCode, latitude: null, longitude: null });
      const current = loadWeatherConfig();
      if (Object.entries(next).some(([key,value]) => key !== "apiKey" && JSON.stringify(current[key as keyof WeatherConfig]) !== JSON.stringify(value))) saveWeatherConfig(next);
    });
  });
  async function saveCredential() {
    if (savingCredential || !config.apiKey.trim()) return;
    const provider = config.provider, secret = config.apiKey;
    setSavingCredential(true); setErrors([]);
    try {
      await localApiRequest<void>("/api/weather/credentials", { method: "POST", body: JSON.stringify({ provider, secret }) });
      credentialReady.current.add(provider);
      setConfig(current => current.provider === provider && current.apiKey === secret ? { ...current, apiKey: "" } : current);
      await autosave.retry();
    } catch (error) { setErrors([error instanceof Error ? error.message : "Credential could not be protected. Your entry is still here."]); }
    finally { setSavingCredential(false); }
  }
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
  const consented = hasProviderConsent(config.provider), health = providerHealth(config.provider);
  const locationReady = Boolean(config.address.trim() || config.postalCode.trim());
  const nextStep = !locationReady ? "For online weather, enter a postal code or address below. You can leave weather off and save units without a location." : !consented ? "Review the selected service and approve its disclosure below. Then turn weather on." : !config.enabled ? "Your selected service is approved. Turn weather on below when you want forecasts." : autosave.state === "saved" ? "Weather settings saved. Open Home to view the forecast and its connection status." : "Changes save automatically. Approval alone does not turn weather on.";
  function update<K extends keyof WeatherConfig>(key: K, value: WeatherConfig[K]) {
    setConfig(current => ({ ...current, [key]: value, ...(["address", "postalCode"].includes(key) ? { latitude: null, longitude: null } : {}) }));
    setErrors([]);
  }
  return <div className="weather-settings-page weather-setup-flow">
    <section className="page-title"><div><span className="eyebrow">Optional setup</span><h1>Set up weather</h1><p>Location, service approval, and units stay on this page. A hardiness zone, acreage, and a logo are not needed for weather.</p></div></section>
    <p className="setup-next-step" role="status"><b>Next step: </b>{nextStep}</p>
    <SetupSaveStatus autosave={autosave}/>
    <form onSubmit={event=>{event.preventDefault();void autosave.flush()}} onBlur={()=>void autosave.flush()} className="settings-form">
      <section className="settings-card"><div className="settings-card-head"><span><MapPin/></span><div><h2>1. Choose your location</h2><p>Needed for online forecasts. Changes also update your Homestead profile automatically.</p></div></div>
        <div className="settings-body"><div className="weather-inline-location"><label>ZIP / postal code<input value={config.postalCode} autoComplete="postal-code" maxLength={12} onChange={event => update("postalCode", event.target.value)}/></label><label>Address or city and region (optional)<input value={config.address} autoComplete="street-address" maxLength={200} onChange={event => update("address", event.target.value)}/></label></div><p>{config.address.trim() ? "Weather uses the address above to find your region. Clear it to use only the postal code." : "A postal code is enough for regional weather."}</p><div className="privacy-callout"><LockKeyhole/><p>Saving a location does not approve an external service. Review what the selected provider receives in step 2.</p></div></div>
      </section>
      <section className="settings-card"><div className="settings-card-head"><span><WifiOff/></span><div><h2>2. Choose and approve a service</h2><p>Approve only the service you plan to use. You can change or revoke approval here.</p></div></div>
        <div className="settings-body two-col"><p className="provider-summary"><b>{providers[config.provider].name}</b><br/>{config.provider === "nws" ? "Forecasts for U.S. locations; no API key needed." : providers[config.provider].role}</p><details className="workflow-options"><summary>Change weather service (optional)</summary><label className="field">Provider<select aria-label="Weather provider" value={config.provider} onChange={event => update("provider", event.target.value as WeatherConfig["provider"])}>{Object.entries(providers).map(([id, provider]) => <option value={id} key={id}>{provider.name} - {provider.role}</option>)}</select></label></details><p className="provider-note">NWS and Open-Meteo choices do not need an API key. Key-based services and local sources are optional.</p>
          {localProvider && <label className="field">Local source URL<input type="url" value={config.serviceUrl} onChange={event => update("serviceUrl", event.target.value)} placeholder="https://your-local-service"/></label>}
          {["visual_crossing", "home_assistant"].includes(config.provider) && <label className="field">{config.provider === "home_assistant" ? "Home Assistant access token" : "Visual Crossing API key"}<span className="secret-input"><input type={showKey ? "text" : "password"} value={config.apiKey} onChange={event => update("apiKey", event.target.value)} autoComplete="off"/><button type="button" aria-label={showKey ? "Hide API key" : "Show API key"} onClick={() => setShowKey(value => !value)}>{showKey ? <EyeOff/> : <Eye/>}</button></span><button type="button" disabled={savingCredential || !config.apiKey.trim()} onClick={()=>void saveCredential()}>{savingCredential ? "Protecting credential..." : "Save provider credential"}</button><small>Credentials are submitted only with this button. Other settings save automatically.</small></label>}
          <ExternalServicesPanel compact providerIds={[config.provider]} onConsentChange={() => { refreshConsent(value => value + 1); if (!hasProviderConsent(config.provider)) update("enabled", false); else void autosave.retry(); }}/>
        </div>
      </section>
      <section className="settings-card"><div className="settings-card-head"><span><CloudSun/></span><div><h2>3. Enable weather</h2><p>Keep weather off if you do not need it. Other homestead tools remain available.</p></div></div>
        <div className="settings-body two-col"><label className="switch"><input type="checkbox" checked={config.enabled} onChange={event => update("enabled", event.target.checked)}/><i/><b>Enable weather</b></label><label className="field">Temperature<select value={config.temperatureUnit} onChange={event => update("temperatureUnit", event.target.value as WeatherConfig["temperatureUnit"])}><option value="fahrenheit">Fahrenheit</option><option value="celsius">Celsius</option></select></label><label className="field">Forecast refresh<select value={config.refreshMinutes} onChange={event => update("refreshMinutes", Number(event.target.value) as WeatherConfig["refreshMinutes"])}><option value={60}>Every hour</option><option value={180}>Every 3 hours</option><option value={360}>Every 6 hours</option></select></label><p>Last successful connection: {health.lastSuccessAt ? new Date(health.lastSuccessAt).toLocaleString() : "Not connected yet"}. Saving does not confirm a live connection.</p></div>
      </section>
      {errors.length > 0 && <div className="settings-errors" role="alert">{errors.map(error => <p key={error}>{error}</p>)}</div>}
      {autosave.state === "saved" && config.enabled && <a href="#overview">View weather on Home</a>}
    </form>
  </div>;
}
