import { weatherLocationCandidates } from "./weatherClient";
import { geocodeCensusAddress } from "./landMapService";
import { invokeExternalAdapter } from "./application/externalAdapters";

export type HardinessZoneResult = {
  zone: string;
  latitude: number;
  longitude: number;
  place: string;
  source: "automatic";
  dataYear: 2023;
  precision: "address" | "place" | "postal";
  warning: string;
};

type GeocodedLocation = {
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
};

const zoneLayer = "https://services1.arcgis.com/vdxp8SwMGji0hqly/ArcGIS/rest/services/Plant_Hardiness_Zones_/FeatureServer/0/query";

async function fetchJson(providerId: "open_meteo" | "usda_hardiness", url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await invokeExternalAdapter({ providerId, url, init: { signal: controller.signal } });
    if (!response.ok) throw new Error("Lookup service did not respond.");
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

export function postalCodeFromAddress(address: string) { return address.match(/\b\d{5}(?:-\d{4})?\b/)?.[0] ?? ""; }

async function geocodeFullAddress(address: string): Promise<GeocodedLocation | null> {
  if (!address.trim()) return null;
  try { const match = await geocodeCensusAddress(address); return { latitude: match.latitude, longitude: match.longitude, name: match.label }; }
  catch { return null; }
}

async function geocodePlace(address: string, postalCode: string): Promise<{ location: GeocodedLocation | null; precision: "place" | "postal" }> {
  const addressCandidates = address.trim() ? weatherLocationCandidates({ locationMode: "address", address, postalCode } as never) : [];
  const postalCandidates = postalCode.trim() ? weatherLocationCandidates({ locationMode: "postal", address, postalCode } as never) : [];
  for (const query of [...new Set([...addressCandidates, ...postalCandidates])]) {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", query);
    url.searchParams.set("count", "1");
    url.searchParams.set("countryCode", "US");
    const data = (await fetchJson("open_meteo", url.toString())) as { results?: GeocodedLocation[] };
    if (data.results?.[0]) return { location: data.results[0], precision: addressCandidates.includes(query) ? "place" : "postal" };
  }
  return { location: null, precision: "postal" };
}

export async function lookupHardinessZone(address: string, postalCode: string): Promise<HardinessZoneResult> {
  const addressPostalCode = postalCodeFromAddress(address), savedPostalCode = postalCode.trim();
  const conflict = Boolean(addressPostalCode && savedPostalCode && addressPostalCode.slice(0, 5) !== savedPostalCode.slice(0, 5));
  let location = await geocodeFullAddress(address), precision: HardinessZoneResult["precision"] = "address";
  if (!location) { const fallback = await geocodePlace(address, postalCode); location = fallback.location; precision = fallback.precision; }
  if (!location) throw new Error("Location not found. Add a five-digit ZIP or city and state.");
  const query = new URL(zoneLayer);
  query.searchParams.set("geometry", `${location.longitude},${location.latitude}`);
  query.searchParams.set("geometryType", "esriGeometryPoint");
  query.searchParams.set("inSR", "4326");
  query.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  query.searchParams.set("outFields", "zone");
  query.searchParams.set("returnGeometry", "false");
  query.searchParams.set("f", "json");
  const zoneData = (await fetchJson("usda_hardiness", query.toString())) as { features?: Array<{ attributes?: { zone?: string } }> };
  const zone = zoneData.features?.[0]?.attributes?.zone?.toLowerCase() ?? "";
  if (!/^(?:[1-9]|1[0-3])[ab]$/.test(zone)) throw new Error("No 2023 hardiness zone was found. Choose the zone manually.");
  const warning = conflict ? `The full address was used because its ZIP ${addressPostalCode} differs from the separate ZIP field ${savedPostalCode}. Update the ZIP field to keep weather and regional settings consistent.` : "";
  return { zone, latitude: location.latitude, longitude: location.longitude, place: [location.name, location.admin1].filter(Boolean).join(", "), source: "automatic", dataYear: 2023, precision, warning };
}

export function officialZoneLookupUrl(): string {
  return "https://planthardiness.ars.usda.gov/";
}

