import { weatherLocationCandidates } from "./weatherClient";

export type HardinessZoneResult = {
  zone: string;
  latitude: number;
  longitude: number;
  place: string;
  source: "automatic";
  dataYear: 2023;
};

type GeocodedLocation = {
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
};

const zoneLayer = "https://services1.arcgis.com/vdxp8SwMGji0hqly/ArcGIS/rest/services/Plant_Hardiness_Zones_/FeatureServer/0/query";

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("Lookup service did not respond.");
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

export async function lookupHardinessZone(address: string, postalCode: string): Promise<HardinessZoneResult> {
  const config = postalCode.trim()
    ? { locationMode: "postal", postalCode, address }
    : { locationMode: "address", postalCode, address };
  let location: GeocodedLocation | null = null;
  for (const query of weatherLocationCandidates(config as never)) {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", query);
    url.searchParams.set("count", "1");
    url.searchParams.set("countryCode", "US");
    const data = (await fetchJson(url.toString())) as { results?: GeocodedLocation[] };
    if (data.results?.[0]) { location = data.results[0]; break; }
  }
  if (!location) throw new Error("Location not found. Add a five-digit ZIP or city and state.");
  const query = new URL(zoneLayer);
  query.searchParams.set("geometry", `${location.longitude},${location.latitude}`);
  query.searchParams.set("geometryType", "esriGeometryPoint");
  query.searchParams.set("inSR", "4326");
  query.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  query.searchParams.set("outFields", "zone");
  query.searchParams.set("returnGeometry", "false");
  query.searchParams.set("f", "json");
  const zoneData = (await fetchJson(query.toString())) as { features?: Array<{ attributes?: { zone?: string } }> };
  const zone = zoneData.features?.[0]?.attributes?.zone?.toLowerCase() ?? "";
  if (!/^(?:[1-9]|1[0-3])[ab]$/.test(zone)) throw new Error("No 2023 hardiness zone was found. Choose the zone manually.");
  return { zone, latitude: location.latitude, longitude: location.longitude, place: [location.name, location.admin1].filter(Boolean).join(", "), source: "automatic", dataYear: 2023 };
}

export function officialZoneLookupUrl(): string {
  return "https://planthardiness.ars.usda.gov/";
}

