import { synchronizeBasemapSettings } from "./settingsRegistry";
import { getCapabilityState } from "./settingsRegistry";
import { productionDataPlatform } from "./dataPlatformRuntime";

export type GeoPoint = { type: "Point"; coordinates: [number, number] };
export type GeoLine = { type: "LineString"; coordinates: Array<[number, number]> };
export type GeoPolygon = { type: "Polygon"; coordinates: Array<Array<[number, number]>> };
export type LandGeometry = GeoPoint | GeoLine | GeoPolygon;

export type LandFeatureKind =
  | "property-boundary"
  | "paddock"
  | "garden"
  | "orchard"
  | "woodland"
  | "perimeter-fence"
  | "cross-fence"
  | "creek"
  | "creek-bank"
  | "pond"
  | "gate"
  | "water-station"
  | "well"
  | "hydrant"
  | "mineral-station"
  | "feed-station"
  | "outbuilding"
  | "utility"
  | "hazard"
  | "other";

export type LandFeature = {
  id: string;
  kind: LandFeatureKind;
  name: string;
  geometry: LandGeometry;
  accuracyMeters: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type BasemapSettings = {
  provider: "openstreetmap" | "custom";
  tileUrl: string;
  attribution: string;
  allowOffline: boolean;
};

const mapSettingsKey = "hearthland.land.map-settings.v1";
export const defaultBasemapSettings: BasemapSettings = {
  provider: "openstreetmap",
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: "© OpenStreetMap contributors · ODbL",
  allowOffline: false,
};

function readLegacyBasemapSettings(): BasemapSettings {
  try {
    const authoritative = productionDataPlatform.readDocument<BasemapSettings>("settings", mapSettingsKey);
    if (authoritative) return { ...defaultBasemapSettings, ...authoritative };
    return { ...defaultBasemapSettings, ...JSON.parse(localStorage.getItem(mapSettingsKey) ?? "{}") };
  } catch {
    return defaultBasemapSettings;
  }
}

export function readBasemapSettings(): BasemapSettings {
  const legacy = readLegacyBasemapSettings();
  const provider = getCapabilityState("capability.basemap-provider");
  const offline = getCapabilityState("capability.basemap-offline");
  return { ...legacy, provider: provider.value as BasemapSettings["provider"], allowOffline: offline.enabled && offline.value === true };
}

export function saveBasemapSettings(settings: BasemapSettings): void {
  synchronizeBasemapSettings(settings);
  if (!productionDataPlatform.writeDocument("settings", mapSettingsKey, "basemap-settings", settings)) localStorage.setItem(mapSettingsKey, JSON.stringify(settings));
}

const storageKey = "hearthland.land.features.v1";

export function readLandFeatures(): LandFeature[] {
  const authoritative = productionDataPlatform.readSourceCollection<LandFeature>("property", storageKey);
  if (authoritative) return authoritative;
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function saveLandFeatures(features: LandFeature[]): void {
  if (!productionDataPlatform.writeSourceCollection("property", storageKey, "land-feature", features)) localStorage.setItem(storageKey, JSON.stringify(features));
  window.dispatchEvent(new Event("hearthland-land-change"));
}

export function featureGeometryForKind(kind: LandFeatureKind): LandGeometry["type"] {
  if (["property-boundary", "paddock", "garden", "orchard", "woodland", "pond"].includes(kind)) return "Polygon";
  if (["perimeter-fence", "cross-fence", "creek", "creek-bank"].includes(kind)) return "LineString";
  return "Point";
}

export function approximateFeature(feature: LandFeature): boolean {
  return feature.accuracyMeters === null || feature.accuracyMeters > 3;
}

