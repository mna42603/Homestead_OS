import { appRuntime } from "../demo/appMode";
import { composeRuntime } from "./runtimeComposition";

export type ExternalProviderId = "open_meteo" | "open_meteo_noaa" | "open_meteo_ecmwf" | "nws" | "visual_crossing" | "home_assistant" | "mqtt" | "personal_station" | "usda_hardiness" | "census_geocoder" | "usgs_imagery";
export type ProviderMetadata = { id: ExternalProviderId; disclosureVersion: string; dataClasses: readonly string[]; offlineBehavior: "cached-read-only" | "unavailable"; credentialRequired: boolean; allowedOrigins: readonly string[] };
export type ExternalRequest = { providerId: ExternalProviderId; url: string; init?: RequestInit; storage?: Pick<Storage,"getItem"> };

const consentKey = "hearthland.external-consent.v1";
const providers: Record<ExternalProviderId, ProviderMetadata> = {
  open_meteo: { id:"open_meteo", disclosureVersion:"weather.v1", dataClasses:["approximate location","units"], offlineBehavior:"cached-read-only", credentialRequired:false, allowedOrigins:["https://api.open-meteo.com","https://geocoding-api.open-meteo.com"] },
  open_meteo_noaa: { id:"open_meteo_noaa", disclosureVersion:"weather.v1", dataClasses:["approximate location","units"], offlineBehavior:"cached-read-only", credentialRequired:false, allowedOrigins:["https://api.open-meteo.com","https://geocoding-api.open-meteo.com"] },
  open_meteo_ecmwf: { id:"open_meteo_ecmwf", disclosureVersion:"weather.v1", dataClasses:["approximate location","units"], offlineBehavior:"cached-read-only", credentialRequired:false, allowedOrigins:["https://api.open-meteo.com","https://geocoding-api.open-meteo.com"] },
  nws: { id:"nws", disclosureVersion:"weather.v1", dataClasses:["approximate location","units"], offlineBehavior:"cached-read-only", credentialRequired:false, allowedOrigins:["https://api.weather.gov","https://geocoding-api.open-meteo.com","http://127.0.0.1:4173"] },
  visual_crossing: { id:"visual_crossing", disclosureVersion:"weather.v1", dataClasses:["location","units","credential"], offlineBehavior:"cached-read-only", credentialRequired:true, allowedOrigins:["https://weather.visualcrossing.com","http://127.0.0.1:4173"] },
  home_assistant: { id:"home_assistant", disclosureVersion:"weather.v1", dataClasses:["local endpoint","credential"], offlineBehavior:"cached-read-only", credentialRequired:true, allowedOrigins:[] },
  mqtt: { id:"mqtt", disclosureVersion:"weather.v1", dataClasses:["local endpoint"], offlineBehavior:"unavailable", credentialRequired:true, allowedOrigins:[] },
  personal_station: { id:"personal_station", disclosureVersion:"weather.v1", dataClasses:["local endpoint"], offlineBehavior:"cached-read-only", credentialRequired:false, allowedOrigins:[] },
  usda_hardiness: { id:"usda_hardiness", disclosureVersion:"map-climate.v1", dataClasses:["coordinates"], offlineBehavior:"unavailable", credentialRequired:false, allowedOrigins:["https://services1.arcgis.com"] },
  census_geocoder: { id:"census_geocoder", disclosureVersion:"map-climate.v1", dataClasses:["full address"], offlineBehavior:"unavailable", credentialRequired:false, allowedOrigins:["https://geocoding.geo.census.gov"] },
  usgs_imagery: { id:"usgs_imagery", disclosureVersion:"map-climate.v1", dataClasses:["coordinates","map bounds"], offlineBehavior:"cached-read-only", credentialRequired:false, allowedOrigins:["https://imagery.nationalmap.gov"] },
};

export function providerMetadata(id: ExternalProviderId) { return providers[id]; }
export function recordProviderConsent(id: ExternalProviderId, storage: Pick<Storage,"getItem"|"setItem"> = localStorage) { const value = JSON.parse(storage.getItem(consentKey) ?? "{}"); storage.setItem(consentKey, JSON.stringify({ ...value, [id]: providers[id].disclosureVersion })); }
export function hasProviderConsent(id: ExternalProviderId, storage: Pick<Storage,"getItem"> = localStorage) { try { return JSON.parse(storage.getItem(consentKey) ?? "{}")[id] === providers[id].disclosureVersion; } catch { return false; } }
export async function invokeExternalAdapter({providerId,url,init,storage}: ExternalRequest): Promise<Response> { const metadata=providers[providerId]; if (!composeRuntime(appRuntime.isDemo ? "browser-demo" : "desktop", appRuntime).network.allowExternalAdapters) throw new Error("This runtime cannot contact external providers."); if (!hasProviderConsent(providerId, storage)) throw new Error(`Provider consent is required before ${providerId} can be contacted.`); const target=new URL(url); const allowed=metadata.allowedOrigins.includes(target.origin) || ((providerId==="home_assistant"||providerId==="personal_station") && (target.protocol==="https:"||target.hostname==="localhost"||target.hostname==="127.0.0.1")); if(!allowed) throw new Error(`The configured ${providerId} adapter rejected this destination.`); return fetch(target,init); }