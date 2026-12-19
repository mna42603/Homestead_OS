import { agricultureRegistry } from "./agricultureConfig";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { defaultDimensionUnit, dimensionKind, measurement, type DimensionMap } from "./agricultureMeasurements";

export const GROWING_AREA_STORAGE_KEY = "hearthland.garden.growing-areas.v2";
export const LEGACY_GROWING_AREA_STORAGE_KEY = "hearthland.garden.growing-areas.v1";
export const GROWING_AREA_SCHEMA_VERSION = 3;

export type GrowingAreaStatus = "active" | "planned" | "inactive" | "archived";
export type GrowingAreaSource = { kind: "user" | "import" | "migration"; sourceId: string | null };
export type GrowingAreaLocation = { latitude: number; longitude: number };
export type GrowingArea = {
  id: string;
  homesteadId: string;
  name: string;
  description: string;
  typeId: string;
  configurationSchemaVersion: number;
  status: GrowingAreaStatus;
  shape: string;
  dimensions: DimensionMap;
  quantity: number;
  capacity: number | null;
  parentAreaId: string | null;
  mapLocationId: string | null;
  location?: GrowingAreaLocation | null;
  attributes: Record<string, unknown>;
  tags: string[];
  userOverrides: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  source: GrowingAreaSource;
};

export type GardenCatalogOverride = {
  id: string;
  entityType: "plant" | "variety" | "growing-environment" | "propagation-method" | "cover-crop";
  entityId: string;
  values: Record<string, unknown>;
  updatedAt: string;
};

export type GardenRepositoryDocument = {
  schemaVersion: number;
  catalogVersion: string;
  areas: GrowingArea[];
  catalogOverrides: GardenCatalogOverride[];
  migratedAt: string;
};

export type GrowingAreaDraft = Omit<GrowingArea, "id" | "configurationSchemaVersion" | "createdAt" | "updatedAt" | "archivedAt" | "source"> & { id?: string };
export type GrowingAreaValidationError = { field: string; code: string; message: string };
export type GrowingAreaDependency = { kind: string; id: string; label: string; protected: boolean; reassignable: boolean };
export type MutationContext = { canManage?: boolean };
export type MutationResult =
  | { ok: true; area: GrowingArea | null }
  | { ok: false; reason: "forbidden" | "missing" | "conflict" | "validation" | "referenced"; message: string; errors?: GrowingAreaValidationError[]; dependencies?: GrowingAreaDependency[] };

const now = () => new Date().toISOString();
const nextTimestamp = (previous: string) => {
  const current = now();
  return current > previous ? current : new Date(new Date(previous).getTime() + 1).toISOString();
};
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback;

function migrateDimensions(value: unknown): DimensionMap {
  if (!isRecord(value)) return {};
  const result: DimensionMap = {};
  for (const [id, raw] of Object.entries(value)) {
    if (typeof raw === "number" && Number.isFinite(raw)) result[id] = measurement(raw, defaultDimensionUnit(id), dimensionKind(id));
    else if (isRecord(raw) && Number.isFinite(Number(raw.value))) {
      const unit = text(raw.unit, defaultDimensionUnit(id));
      result[id] = measurement(Number(raw.value), unit, dimensionKind(id));
    }
  }
  return result;
}

export function migrateGrowingArea(value: unknown, stamp = now()): GrowingArea {
  if (!isRecord(value) || !text(value.id) || !text(value.name) || !text(value.typeId)) throw new Error("Growing area is missing a stable ID, name, or type.");
  const status = ["active", "planned", "inactive", "archived"].includes(text(value.status)) ? text(value.status) as GrowingAreaStatus : "active";
  const type = agricultureRegistry.typeById.get(text(value.typeId));
  const dimensions = migrateDimensions(value.dimensions);
  const rawLocation = isRecord(value.location) ? value.location : null;
  const latitude = Number(rawLocation?.latitude), longitude = Number(rawLocation?.longitude);
  const location = rawLocation && Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
  return {
    id: text(value.id),
    homesteadId: text(value.homesteadId, "local"),
    name: text(value.name).trim(),
    description: text(value.description),
    typeId: text(value.typeId),
    configurationSchemaVersion: agricultureRegistry.schemaVersion,
    status,
    shape: text(value.shape, type?.supportedShapes[0] ?? "rectangle"),
    dimensions,
    quantity: Math.max(1, Number(value.quantity) || 1),
    capacity: value.capacity === null || value.capacity === undefined ? null : Number(value.capacity),
    parentAreaId: text(value.parentAreaId) || null,
    mapLocationId: text(value.mapLocationId) || null,
    location,
    attributes: isRecord(value.attributes) ? value.attributes : {},
    tags: Array.isArray(value.tags) ? value.tags.filter((item): item is string => typeof item === "string") : [],
    userOverrides: isRecord(value.userOverrides) ? value.userOverrides : {},
    createdAt: text(value.createdAt, stamp),
    updatedAt: text(value.updatedAt, text(value.createdAt, stamp)),
    archivedAt: status === "archived" ? text(value.archivedAt, stamp) : null,
    source: isRecord(value.source) && ["user", "import", "migration"].includes(text(value.source.kind))
      ? { kind: text(value.source.kind) as GrowingAreaSource["kind"], sourceId: text(value.source.sourceId) || null }
      : { kind: "migration", sourceId: null },
  };
}

export function migrateGardenRepository(value: unknown, stamp = now()): GardenRepositoryDocument {
  const rawAreas = Array.isArray(value) ? value : isRecord(value) && Array.isArray(value.areas) ? value.areas : [];
  const overrides = isRecord(value) && Array.isArray(value.catalogOverrides) ? value.catalogOverrides : [];
  const areas = rawAreas.map((area) => migrateGrowingArea(area, stamp));
  const uniqueAreas = [...new Map(areas.map((area) => [area.id, area])).values()];
  const catalogOverrides = overrides.filter(isRecord).map((item) => ({
    id: text(item.id),
    entityType: text(item.entityType) as GardenCatalogOverride["entityType"],
    entityId: text(item.entityId),
    values: isRecord(item.values) ? item.values : {},
    updatedAt: text(item.updatedAt, stamp),
  })).filter((item) => item.id && item.entityId);
  return { schemaVersion: GROWING_AREA_SCHEMA_VERSION, catalogVersion: agricultureRegistry.datasetVersion, areas: uniqueAreas, catalogOverrides, migratedAt: isRecord(value) ? text(value.migratedAt, stamp) : stamp };
}

function persist(document: GardenRepositoryDocument, storage: Storage = localStorage) {
  if (storage === localStorage && productionDataPlatform.writeDocument("garden", GROWING_AREA_STORAGE_KEY, "growing-area-repository", document)) {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-garden-change"));
    return;
  }
  storage.setItem(GROWING_AREA_STORAGE_KEY, JSON.stringify(document));
  if (storage.getItem(LEGACY_GROWING_AREA_STORAGE_KEY) !== null) storage.removeItem(LEGACY_GROWING_AREA_STORAGE_KEY);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-garden-change"));
}

export function loadGardenRepository(storage: Storage = localStorage): GardenRepositoryDocument {
  const authoritative = storage === localStorage ? productionDataPlatform.readDocument<GardenRepositoryDocument>("garden", GROWING_AREA_STORAGE_KEY) : null;
  const current = authoritative ? JSON.stringify(authoritative) : storage.getItem(GROWING_AREA_STORAGE_KEY);
  const legacy = storage.getItem(LEGACY_GROWING_AREA_STORAGE_KEY);
  let parsed: unknown = {};
  try { parsed = JSON.parse(current ?? legacy ?? "{}"); } catch { parsed = {}; }
  const migrated = migrateGardenRepository(parsed);
  if (current === null || JSON.stringify(parsed) !== JSON.stringify(migrated)) persist(migrated, storage);
  return migrated;
}

export function loadGrowingAreas(options: { includeArchived?: boolean } = {}, storage: Storage = localStorage): GrowingArea[] {
  const areas = loadGardenRepository(storage).areas;
  return options.includeArchived ? areas : areas.filter((area) => area.status !== "archived");
}

export function saveGrowingAreas(values: GrowingArea[], storage: Storage = localStorage) {
  const document = loadGardenRepository(storage);
  persist({ ...document, areas: values.map((area) => migrateGrowingArea(area)) }, storage);
}

export function validateGrowingArea(draft: GrowingAreaDraft, areas: GrowingArea[], editingId?: string): GrowingAreaValidationError[] {
  const errors: GrowingAreaValidationError[] = [];
  const type = agricultureRegistry.typeById.get(draft.typeId);
  if (!draft.name.trim()) errors.push({ field: "name", code: "required", message: "Name is required." });
  if (!type || type.deprecated) errors.push({ field: "typeId", code: "unknown", message: "Choose an available growing-area type." });
  if (type && !type.supportedShapes.includes(draft.shape)) errors.push({ field: "shape", code: "unsupported", message: `${type.name} does not support the selected shape.` });
  const detailsLater = draft.userOverrides.detailsLater === true;
  if (type) for (const id of type.requiredDimensions) if (!(draft.dimensions[id]?.value > 0) && (!detailsLater || draft.dimensions[id] !== undefined)) errors.push({ field: id, code: "positive", message: `${id} must be greater than zero.` });
  if (type && !detailsLater) for (const id of type.requiredFields) { const value = draft.attributes[id]; if (value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)) errors.push({ field: id, code: "required", message: `${agricultureRegistry.fieldById.get(id)?.name ?? id} is required.` }); }
  if (draft.quantity < 1 || !Number.isInteger(draft.quantity)) errors.push({ field: "quantity", code: "range", message: "Quantity must be a whole number of at least one." });
  if (draft.location && (draft.location.latitude < -90 || draft.location.latitude > 90 || draft.location.longitude < -180 || draft.location.longitude > 180)) errors.push({ field: "location", code: "coordinates", message: "Choose a valid latitude and longitude." });
  if (draft.parentAreaId) {
    if (draft.parentAreaId === editingId) errors.push({ field: "parentAreaId", code: "cycle", message: "A growing area cannot contain itself." });
    const byId = new Map(areas.map((area) => [area.id, area]));
    let cursor: string | null = draft.parentAreaId;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor === editingId || seen.has(cursor)) { errors.push({ field: "parentAreaId", code: "cycle", message: "That parent would create a growing-area hierarchy cycle." }); break; }
      seen.add(cursor); cursor = byId.get(cursor)?.parentAreaId ?? null;
    }
  }
  if (draft.attributes.heated === true && !draft.attributes["heating-method"]) errors.push({ field: "heating-method", code: "capability", message: "Choose a heating method when active heat is enabled." });
  if (draft.attributes.heated === true && !draft.attributes["minimum-temperature"]) errors.push({ field: "minimum-temperature", code: "capability", message: "Enter a maintained minimum temperature when active heat is enabled." });
  if (draft.attributes["artificial-lighting"] === true && type && ![...type.requiredFields, ...type.optionalFields].includes("artificial-lighting")) errors.push({ field: "artificial-lighting", code: "capability", message: "The selected environment does not support artificial-lighting configuration." });
  return errors;
}

function authorize(context: MutationContext): MutationResult | null {
  return context.canManage === false ? { ok: false, reason: "forbidden", message: "You do not have permission to manage growing areas." } : null;
}

export function createGrowingArea(draft: GrowingAreaDraft, context: MutationContext = {}, storage: Storage = localStorage): MutationResult {
  const denied = authorize(context); if (denied) return denied;
  const document = loadGardenRepository(storage);
  const errors = validateGrowingArea(draft, document.areas);
  if (errors.length) return { ok: false, reason: "validation", message: "Review the growing-area details.", errors };
  const stamp = now();
  const area = migrateGrowingArea({ ...draft, id: draft.id || crypto.randomUUID(), createdAt: stamp, updatedAt: stamp, source: { kind: "user", sourceId: null } }, stamp);
  if (document.areas.some((item) => item.id === area.id)) return { ok: false, reason: "conflict", message: "A growing area with this stable ID already exists." };
  persist({ ...document, areas: [...document.areas, area] }, storage);
  return { ok: true, area };
}

export function copyGrowingArea(id: string, newName: string, context: MutationContext = {}, storage: Storage = localStorage): MutationResult {
  const denied = authorize(context); if (denied) return denied;
  const document = loadGardenRepository(storage), source = document.areas.find((area) => area.id === id);
  if (!source) return { ok: false, reason: "missing", message: "The growing area is no longer available." };
  const name = newName.trim();
  if (!name) return { ok: false, reason: "validation", message: "Enter a name for the copied growing area.", errors: [{ field: "name", code: "required", message: "A new name is required." }] };
  if (name.localeCompare(source.name, undefined, { sensitivity: "accent" }) === 0 || document.areas.some((area) => area.name.localeCompare(name, undefined, { sensitivity: "accent" }) === 0)) return { ok: false, reason: "validation", message: "Use a new, unique name for the copied growing area.", errors: [{ field: "name", code: "unique", message: "A new, unique name is required." }] };
  const stamp = now();
  const area = migrateGrowingArea({ ...source, id: crypto.randomUUID(), name, quantity: 1, status: source.status === "archived" ? "active" : source.status, createdAt: stamp, updatedAt: stamp, archivedAt: null, source: { kind: "user", sourceId: source.id } }, stamp);
  persist({ ...document, areas: [...document.areas, area] }, storage);
  return { ok: true, area };
}

export function updateGrowingArea(id: string, draft: GrowingAreaDraft, expectedUpdatedAt: string, context: MutationContext = {}, storage: Storage = localStorage): MutationResult {
  const denied = authorize(context); if (denied) return denied;
  const document = loadGardenRepository(storage), current = document.areas.find((area) => area.id === id);
  if (!current) return { ok: false, reason: "missing", message: "The growing area is no longer available." };
  if (current.updatedAt !== expectedUpdatedAt) return { ok: false, reason: "conflict", message: "This growing area changed after you opened it. Reopen the form and review the latest values." };
  const errors = validateGrowingArea(draft, document.areas, id);
  if (errors.length) return { ok: false, reason: "validation", message: "Review the growing-area details.", errors };
  const updatedAt = nextTimestamp(current.updatedAt);
  const area = migrateGrowingArea({ ...current, ...draft, id: current.id, createdAt: current.createdAt, updatedAt, archivedAt: draft.status === "archived" ? current.archivedAt ?? updatedAt : null, source: current.source });
  persist({ ...document, areas: document.areas.map((item) => item.id === id ? area : item) }, storage);
  return { ok: true, area };
}

export function archiveGrowingArea(id: string, context: MutationContext = {}, storage: Storage = localStorage): MutationResult {
  const current = loadGardenRepository(storage).areas.find((area) => area.id === id);
  return current ? updateGrowingArea(id, { ...current, status: "archived" }, current.updatedAt, context, storage) : { ok: false, reason: "missing", message: "The growing area is no longer available." };
}

export function restoreGrowingArea(id: string, context: MutationContext = {}, storage: Storage = localStorage): MutationResult {
  const current = loadGardenRepository(storage).areas.find((area) => area.id === id);
  return current ? updateGrowingArea(id, { ...current, status: "active" }, current.updatedAt, context, storage) : { ok: false, reason: "missing", message: "The growing area is no longer available." };
}

export function permanentlyDeleteGrowingArea(id: string, dependencies: GrowingAreaDependency[], context: MutationContext = {}, storage: Storage = localStorage): MutationResult {
  const denied = authorize(context); if (denied) return denied;
  const document = loadGardenRepository(storage), current = document.areas.find((area) => area.id === id);
  if (!current) return { ok: false, reason: "missing", message: "The growing area is no longer available." };
  if (dependencies.length) return { ok: false, reason: "referenced", message: "Referenced growing areas cannot be permanently deleted.", dependencies };
  persist({ ...document, areas: document.areas.filter((area) => area.id !== id) }, storage);
  return { ok: true, area: null };
}

export function listCatalogOverrides(storage: Storage = localStorage) { return loadGardenRepository(storage).catalogOverrides; }
export function saveCatalogOverride(override: Omit<GardenCatalogOverride, "updatedAt">, storage: Storage = localStorage) {
  const document = loadGardenRepository(storage), value = { ...override, updatedAt: now() };
  persist({ ...document, catalogOverrides: [...document.catalogOverrides.filter((item) => item.id !== value.id), value] }, storage);
  return value;
}

export function materialChangePreview(current: GrowingArea, draft: GrowingAreaDraft, dependencies: GrowingAreaDependency[]) {
  const changed = ["typeId", "shape", "dimensions", "quantity", "parentAreaId", "mapLocationId", "location", "attributes"].filter((field) => JSON.stringify(field === "location" ? current.location ?? null : current[field as keyof GrowingArea]) !== JSON.stringify(field === "location" ? draft.location ?? null : draft[field as keyof GrowingAreaDraft]));
  return { changedFields: changed, futureRecordsAffected: dependencies.filter((item) => !item.protected).length, completedHistoryPreserved: dependencies.filter((item) => item.protected).length };
}

export function serializeGrowingArea(value: GrowingArea) { return JSON.stringify(value); }
export function deserializeGrowingArea(value: string) { return migrateGrowingArea(JSON.parse(value)); }
