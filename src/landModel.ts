import { activeFarmContextId } from "./contextModel";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { getCapabilityState, synchronizeBasemapSettings } from "./settingsRegistry";
import type { Participant } from "./participants";
import { loadSessionAccount } from "./userAccounts";

export type GeoPoint = { type: "Point"; coordinates: [number, number] };
export type GeoLine = { type: "LineString"; coordinates: Array<[number, number]> };
export type GeoPolygon = { type: "Polygon"; coordinates: Array<Array<[number, number]>> };
export type LandGeometry = GeoPoint | GeoLine | GeoPolygon;
export type LocationGeometryKind = "point" | "line" | "polygon" | "logical";
export type LandFeatureKind =
  | "property-boundary" | "field" | "pasture" | "paddock" | "barn" | "coop"
  | "greenhouse" | "garden" | "bed" | "orchard" | "woodland" | "pond"
  | "well" | "tank" | "trough" | "perimeter-fence" | "cross-fence" | "fence"
  | "creek" | "creek-bank" | "gate" | "lane" | "water-station" | "hydrant"
  | "mineral-station" | "feed-station" | "storage" | "workshop" | "outbuilding"
  | "utility" | "hazard" | "temporary-zone" | "other"
  | "trail" | "atv-trail" | "zipline" | "treehouse" | "bridge" | "creek-crossing" | "spring" | "tree" | "planned-clearing" | "house";
export const landFeatureKinds: LandFeatureKind[] = [
  "property-boundary", "field", "pasture", "paddock", "barn", "coop", "greenhouse", "garden", "bed", "orchard", "woodland", "pond", "well", "tank", "trough", "perimeter-fence", "cross-fence", "fence", "creek", "creek-bank", "gate", "lane", "water-station", "hydrant", "mineral-station", "feed-station", "storage", "workshop", "outbuilding", "utility", "hazard", "temporary-zone", "other", "trail", "atv-trail", "zipline", "treehouse", "bridge", "creek-crossing", "spring", "tree", "planned-clearing", "house",
];
export type LocationAccess = {
  visibility: "household" | "workforce" | "restricted";
  allowedParticipantIds: string[];
  safetySensitive: boolean;
};
export type LocationHistory = {
  id: string;
  changedAt: string;
  reason: string;
  snapshot: {
    name: string;
    description: string;
    geometry: LandGeometry | null;
    parentId: string | null;
    type: LandFeatureKind;
    subtype: string;
    active: boolean;
  };
};
export type LandFeature = {
  schemaVersion: 1;
  id: string;
  farmContextId: string;
  householdId: string | null;
  kind: LandFeatureKind;
  type: LandFeatureKind;
  subtype: string;
  name: string;
  description: string;
  active: boolean;
  geometryKind: LocationGeometryKind;
  geometry: LandGeometry | null;
  accuracyMeters: number | null;
  parentId: string | null;
  aliases: string[];
  history: LocationHistory[];
  access: LocationAccess;
  safetyNotes: string;
  source: { owner: string; recordId: string | null };
  temporary: boolean;
  seasonal: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
};
export type LocationInput = Omit<LandFeature, "schemaVersion" | "id" | "farmContextId" | "kind" | "history" | "createdAt" | "updatedAt" | "archivedAt"> & { id?: string };
type StorageLike = Pick<Storage, "getItem" | "setItem">;
const storageKey = "hearthland.land.features.v1";
const stamp = () => new Date().toISOString();
const cloneGeometry = (geometry: LandGeometry | null) => geometry ? structuredClone(geometry) : null;

export type BasemapSettings = { provider: "openstreetmap" | "custom"; tileUrl: string; attribution: string; allowOffline: boolean };
const mapSettingsKey = "hearthland.land.map-settings.v1";
export const defaultBasemapSettings: BasemapSettings = {
  provider: "openstreetmap", tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: "© OpenStreetMap contributors · ODbL", allowOffline: false,
};
function readLegacyBasemapSettings(): BasemapSettings {
  try {
    const authoritative = productionDataPlatform.readDocument<BasemapSettings>("settings", mapSettingsKey);
    if (authoritative) return { ...defaultBasemapSettings, ...authoritative };
    return { ...defaultBasemapSettings, ...JSON.parse(localStorage.getItem(mapSettingsKey) ?? "{}") };
  } catch { return defaultBasemapSettings; }
}
export function readBasemapSettings(): BasemapSettings {
  const legacy = readLegacyBasemapSettings(), provider = getCapabilityState("capability.basemap-provider"), offline = getCapabilityState("capability.basemap-offline");
  return { ...legacy, provider: provider.value as BasemapSettings["provider"], allowOffline: offline.enabled && offline.value === true };
}
export function saveBasemapSettings(settings: BasemapSettings) {
  synchronizeBasemapSettings(settings);
  if (!productionDataPlatform.writeDocument("settings", mapSettingsKey, "basemap-settings", settings)) localStorage.setItem(mapSettingsKey, JSON.stringify(settings));
}

function raw(storage: Pick<Storage, "getItem">): unknown[] {
  const authoritative = typeof localStorage !== "undefined" && storage === localStorage
    ? productionDataPlatform.readSourceCollection<Record<string, unknown>>("property", storageKey)
    : null;
  if (authoritative) return authoritative;
  try {
    const value = JSON.parse(storage.getItem(storageKey) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
function geometryKind(geometry: LandGeometry | null): LocationGeometryKind {
  return geometry?.type === "Point" ? "point" : geometry?.type === "LineString" ? "line" : geometry?.type === "Polygon" ? "polygon" : "logical";
}
function normalize(value: unknown, storage: StorageLike): LandFeature | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Partial<LandFeature> & { kind?: LandFeatureKind };
  if (typeof item.id !== "string" || typeof item.name !== "string") return null;
  const type = item.type ?? item.kind ?? "other", now = typeof item.updatedAt === "string" ? item.updatedAt : stamp();
  const geometry = item.geometry && ["Point", "LineString", "Polygon"].includes(item.geometry.type) ? item.geometry : null;
  return {
    schemaVersion: 1,
    id: item.id,
    farmContextId: typeof item.farmContextId === "string" ? item.farmContextId : activeFarmContextId(storage),
    householdId: typeof item.householdId === "string" ? item.householdId : null,
    kind: type,
    type,
    subtype: typeof item.subtype === "string" ? item.subtype : "",
    name: item.name.trim() || "Unnamed location",
    description: typeof item.description === "string" ? item.description : "",
    active: item.active !== false && !item.archivedAt,
    geometryKind: item.geometryKind ?? geometryKind(geometry),
    geometry: geometry as LandGeometry | null,
    accuracyMeters: typeof item.accuracyMeters === "number" ? item.accuracyMeters : null,
    parentId: typeof item.parentId === "string" ? item.parentId : null,
    aliases: Array.isArray(item.aliases) ? [...new Set(item.aliases.filter((alias): alias is string => typeof alias === "string" && Boolean(alias.trim())))] : [],
    history: Array.isArray(item.history) ? item.history : [],
    access: item.access && typeof item.access === "object" ? {
      visibility: item.access.visibility ?? "household",
      allowedParticipantIds: Array.isArray(item.access.allowedParticipantIds) ? [...new Set(item.access.allowedParticipantIds)] : [],
      safetySensitive: item.access.safetySensitive === true,
    } : { visibility: "household", allowedParticipantIds: [], safetySensitive: false },
    safetyNotes: typeof item.safetyNotes === "string" ? item.safetyNotes : "",
    source: item.source && typeof item.source === "object" ? { owner: item.source.owner ?? "property", recordId: item.source.recordId ?? null } : { owner: "legacy-farm-map", recordId: item.id },
    temporary: item.temporary === true || type === "temporary-zone",
    seasonal: item.seasonal === true,
    notes: typeof item.notes === "string" ? item.notes : "",
    createdAt: typeof item.createdAt === "string" ? item.createdAt : now,
    updatedAt: now,
    archivedAt: typeof item.archivedAt === "string" ? item.archivedAt : null,
  };
}
function write(features: LandFeature[], storage: StorageLike) {
  if (!(typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeSourceCollection("property", storageKey, "farm-location", features))) {
    storage.setItem(storageKey, JSON.stringify(features));
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-land-change"));
}
export function initializeLocationRepository(storage: StorageLike = localStorage) {
  const source = raw(storage);
  const normalized = source.flatMap((item) => {
    const feature = normalize(item, storage);
    return feature ? [feature] : [];
  });
  const changed = JSON.stringify(source) !== JSON.stringify(normalized);
  if (changed) write(normalized, storage);
  return { locations: normalized, migrated: changed, sourceCount: source.length };
}
export function readLandFeatures(storage: StorageLike = localStorage) { return initializeLocationRepository(storage).locations; }
export function saveLandFeatures(features: LandFeature[], storage: StorageLike = localStorage) { write(features, storage); }
export function sessionLocationViewer(): Participant | null {
  const account = loadSessionAccount();
  if (!account) return null;
  return { id: account.id, accountId: account.id, displayName: account.display_name, color: account.color, type: account.role === "parent" ? "adult" : account.role === "child" ? "dependent" : account.role, active: account.active, updatedAt: account.updated_at, inactiveLabel: account.display_name };
}
export function listLocations(input: { includeArchived?: boolean; type?: LandFeatureKind | ""; parentId?: string | null; query?: string; viewer?: Participant | null; authorizedLocationIds?: string[] } = {}, storage: StorageLike = localStorage) {
  const authorized = new Set(input.authorizedLocationIds ?? []);
  return readLandFeatures(storage).filter((location) => {
    if (!input.includeArchived && location.archivedAt) return false;
    if (input.type && location.type !== input.type) return false;
    if (input.parentId !== undefined && location.parentId !== input.parentId) return false;
    if (input.query && ![location.name, location.description, location.subtype, ...location.aliases].join(" ").toLowerCase().includes(input.query.toLowerCase())) return false;
    const viewer = input.viewer;
    if (!viewer || viewer.type === "owner" || viewer.type === "adult") return true;
    const explicitlyAllowed = location.access.allowedParticipantIds.includes(viewer.id);
    if (location.access.visibility === "restricted" || location.access.safetySensitive) return explicitlyAllowed;
    if (["employee", "volunteer", "contractor"].includes(viewer.type)) return explicitlyAllowed || authorized.has(location.id);
    return location.access.visibility === "household" || explicitlyAllowed || authorized.has(location.id);
  });
}
export function getLocation(id: string, storage: StorageLike = localStorage) { return readLandFeatures(storage).find((item) => item.id === id) ?? null; }
function validateParent(id: string, parentId: string | null, locations: LandFeature[]) {
  if (!parentId) return "";
  if (parentId === id || !locations.some((item) => item.id === parentId)) return "Choose an available parent location.";
  let cursor: string | null = parentId;
  const seen = new Set([id]);
  while (cursor) {
    if (seen.has(cursor)) return "Location hierarchy cannot contain a cycle.";
    seen.add(cursor);
    cursor = locations.find((item) => item.id === cursor)?.parentId ?? null;
  }
  return "";
}
function validGeometry(kind: LocationGeometryKind, geometry: LandGeometry | null) {
  if (kind === "logical") return geometry === null;
  return kind === geometryKind(geometry);
}
export function createLocation(input: LocationInput, storage: StorageLike = localStorage) {
  const locations = readLandFeatures(storage), id = input.id ?? "location:" + crypto.randomUUID();
  if (locations.some((item) => item.id === id)) return { ok: false as const, error: "Location ID already exists." };
  if (!input.name.trim() || !validGeometry(input.geometryKind, input.geometry)) return { ok: false as const, error: "Name and matching geometry are required." };
  if (locations.some((item) => !item.archivedAt && item.parentId === input.parentId && item.type === input.type && item.name.toLowerCase() === input.name.trim().toLowerCase())) return { ok: false as const, error: "A matching active location already exists under that parent." };
  const hierarchy = validateParent(id, input.parentId, locations);
  if (hierarchy) return { ok: false as const, error: hierarchy };
  const now = stamp();
  const location: LandFeature = { ...input, schemaVersion: 1, id, farmContextId: activeFarmContextId(storage), kind: input.type, name: input.name.trim(), geometry: cloneGeometry(input.geometry), aliases: [...new Set(input.aliases)], history: [], createdAt: now, updatedAt: now, archivedAt: null };
  write([...locations, location], storage);
  return { ok: true as const, location, replayed: false };
}
export function createMapFeature(input: { kind: LandFeatureKind; name: string; geometry: LandGeometry; accuracyMeters: number | null; notes?: string; parentId?: string | null }, storage: StorageLike = localStorage) {
  return createLocation({
    householdId: null,
    type: input.kind,
    subtype: "",
    name: input.name,
    description: "",
    active: true,
    geometryKind: geometryKind(input.geometry),
    geometry: input.geometry,
    accuracyMeters: input.accuracyMeters,
    parentId: input.parentId ?? null,
    aliases: [],
    access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false },
    safetyNotes: "",
    source: { owner: "property", recordId: null },
    temporary: input.kind === "temporary-zone",
    seasonal: false,
    notes: input.notes ?? "",
  }, storage);
}
function snapshot(location: LandFeature, reason: string): LocationHistory {
  return { id: "location-history:" + crypto.randomUUID(), changedAt: stamp(), reason, snapshot: { name: location.name, description: location.description, geometry: cloneGeometry(location.geometry), parentId: location.parentId, type: location.type, subtype: location.subtype, active: location.active } };
}
export function updateLocation(id: string, patch: Partial<Omit<LandFeature, "id" | "farmContextId" | "history" | "createdAt">>, reason: string, storage: StorageLike = localStorage) {
  const locations = readLandFeatures(storage), current = locations.find((item) => item.id === id);
  if (!current) return { ok: false as const, error: "Location not found." };
  const next = { ...current, ...patch, id: current.id, farmContextId: current.farmContextId, kind: patch.type ?? current.type, aliases: [...new Set(patch.aliases ?? current.aliases)], geometry: patch.geometry === undefined ? current.geometry : cloneGeometry(patch.geometry), updatedAt: stamp(), history: [...current.history, snapshot(current, reason.trim() || "Location updated.")] };
  const hierarchy = validateParent(id, next.parentId, locations);
  if (hierarchy) return { ok: false as const, error: hierarchy };
  if (!next.name.trim() || !validGeometry(next.geometryKind, next.geometry)) return { ok: false as const, error: "Name and matching geometry are required." };
  write(locations.map((item) => item.id === id ? next : item), storage);
  return { ok: true as const, location: next };
}
export function archiveLocation(id: string, reason: string, storage: StorageLike = localStorage) {
  const current = getLocation(id, storage);
  if (!current) return { ok: false as const, error: "Location not found." };
  if (current.archivedAt) return { ok: true as const, location: current, replayed: true };
  return updateLocation(id, { active: false, archivedAt: stamp() }, reason || "Location archived.", storage);
}
export function restoreLocation(id: string, reason: string, storage: StorageLike = localStorage) {
  const current = getLocation(id, storage);
  if (!current) return { ok: false as const, error: "Location not found." };
  if (!current.archivedAt) return { ok: true as const, location: current, replayed: true };
  return updateLocation(id, { active: true, archivedAt: null }, reason || "Location restored.", storage);
}
const referenceKeys = ["homestead.chores.v1", "hearthland.calendar.events.v1", "homestead.livestock.animals.full", "homestead.livestock.groups.v1", "hearthland.garden.growing-areas.v2", "hearthland.assets.v1"];
export function protectedDeleteLocation(id: string, storage: StorageLike = localStorage) {
  const locations = readLandFeatures(storage), current = locations.find((item) => item.id === id);
  if (!current) return { ok: false as const, error: "Location not found." };
  const child = locations.some((item) => item.parentId === id);
  const referenced = referenceKeys.some((key) => (storage.getItem(key) ?? "").includes(id));
  if (child || referenced || current.history.length || current.source.owner !== "property") return { ok: false as const, error: "Location is protected by hierarchy, references, source migration, or history. Archive it instead." };
  write(locations.filter((item) => item.id !== id), storage);
  return { ok: true as const };
}
export function openLocationOnMap(id: string) {
  sessionStorage.setItem("hearthland.open-location", id);
  window.location.hash = "land";
  window.dispatchEvent(new CustomEvent("hearthland-open-location", { detail: { id } }));
}
export function featureGeometryForKind(kind: LandFeatureKind): LandGeometry["type"] {
  if (["property-boundary", "field", "pasture", "paddock", "garden", "bed", "orchard", "woodland", "pond", "temporary-zone", "planned-clearing", "house"].includes(kind)) return "Polygon";
  if (["perimeter-fence", "cross-fence", "fence", "creek", "creek-bank", "lane", "trail", "atv-trail", "zipline", "bridge"].includes(kind)) return "LineString";
  return "Point";
}
export function approximateFeature(feature: LandFeature) { return feature.accuracyMeters === null || feature.accuracyMeters > 3; }
