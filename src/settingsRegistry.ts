import { activeFarmContextId, assertContextAccess } from "./contextModel";
import { assertCanManageSettings } from "./settingsAuthorization";
import { loadSessionAccount, type UserAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { rememberBootstrapDefault } from "./bootstrapDefaults";
import { appRuntime } from "./demo/appMode";
import { purposeIds, speciesIds } from "./livestockCatalog";

export const SETTINGS_SCHEMA_VERSION = 1 as const;
export const SETTINGS_STORAGE_KEY = "hearthland.settings.v1";
export const LEGACY_PROFILE_KEY = "hearthland.homestead.profile.v1";
export const LEGACY_WEATHER_KEY = "hearthland.weather.config.v1";
export const LEGACY_BASEMAP_KEY = "hearthland.land.map-settings.v1";

export type SettingValue = boolean | string | number | string[] | null;
export type SettingValueKind = "boolean" | "string" | "number" | "string-list";
export type ModuleDefinition = { id: string; name: string; defaultEnabled: boolean; required: boolean };
export type CapabilityDefinition = { id: string; moduleId: string; name: string; kind: SettingValueKind; defaultEnabled: boolean; defaultValue: SettingValue; allowedValues?: readonly string[] };
export type ModuleSetting = { enabled: boolean; [key: string]: unknown };
export type SetupReadinessStatus = "complete" | "not-needed" | "deferred" | "needs-attention";
export type SetupReadinessEntry = { status: SetupReadinessStatus; updatedAt: string };
export type CapabilitySetting = { enabled: boolean; value: SettingValue; [key: string]: unknown };
export type SettingsDocument = {
  schemaVersion: 1;
  farmContextId: string;
  revision: number;
  modules: Record<string, ModuleSetting>;
  capabilities: Record<string, CapabilitySetting>;
  readiness: Record<string, SetupReadinessEntry>;
  migratedLegacyKeys: string[];
  updatedAt: string;
  [key: string]: unknown;
};
export type SettingsValidationIssue = { path: string; code: "invalid-document" | "unsupported-version" | "foreign-context" | "unknown-id" | "invalid-value" | "invalid-legacy-source"; message: string };
export type SettingsConfigurationPatch = {
  modules?: Record<string, boolean>;
  capabilities?: Record<string, Partial<Pick<CapabilitySetting, "enabled" | "value">>>;
};

export class SettingsValidationError extends Error {
  readonly issues: SettingsValidationIssue[];
  constructor(issues: SettingsValidationIssue[]) {
    super(issues.map((issue) => issue.message).join(" "));
    this.name = "SettingsValidationError";
    this.issues = issues;
  }
}

const freeze = <T extends object>(values: T[]) => Object.freeze(values.map((value) => Object.freeze(value)));
export const moduleRegistry = freeze<ModuleDefinition>([
  { id: "module.shell", name: "Application shell", defaultEnabled: true, required: true },
  { id: "module.setup", name: "Homestead setup", defaultEnabled: true, required: true },
  { id: "module.tasks", name: "Tasks", defaultEnabled: true, required: true },
  { id: "module.calendar", name: "Calendar", defaultEnabled: true, required: true },
  { id: "module.livestock", name: "Livestock", defaultEnabled: true, required: false },
  { id: "module.garden", name: "Garden", defaultEnabled: true, required: false },
  { id: "module.property", name: "Property and assets", defaultEnabled: true, required: false },
  { id: "module.weather", name: "Weather", defaultEnabled: true, required: false },
  { id: "module.inventory", name: "Inventory", defaultEnabled: true, required: false },
  { id: "module.business", name: "Farm business", defaultEnabled: false, required: false },
  { id: "module.homeschool", name: "Homeschool", defaultEnabled: false, required: false },
]);
export const capabilityRegistry = freeze<CapabilityDefinition>([
  { id: "capability.device-onboarding", moduleId: "module.setup", name: "Device connection setup", kind: "string", defaultEnabled: true, defaultValue: "" },
  { id: "capability.overview", moduleId: "module.shell", name: "Overview", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.homestead-profile", moduleId: "module.setup", name: "Homestead profile", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.module-selection", moduleId: "module.setup", name: "Selected operating areas", kind: "string-list", defaultEnabled: true, defaultValue: [] },
  { id: "capability.operational-preferences", moduleId: "module.setup", name: "Operational preferences", kind: "string-list", defaultEnabled: true, defaultValue: ["household-visible-work"], allowedValues: ["household-visible-work", "workforce-assignment", "completion-verification", "seasonal-planning"] },
  { id: "capability.last-spring-frost", moduleId: "module.setup", name: "Average last spring frost", kind: "string", defaultEnabled: true, defaultValue: "" },
  { id: "capability.first-fall-frost", moduleId: "module.setup", name: "Average first fall frost", kind: "string", defaultEnabled: true, defaultValue: "" },
  { id: "capability.task-lifecycle", moduleId: "module.tasks", name: "Task lifecycle", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.workforce-management", moduleId: "module.tasks", name: "Workforce assignment", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.calendar-events", moduleId: "module.calendar", name: "Calendar events", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.calendar-week-start", moduleId: "module.calendar", name: "First day of Calendar week", kind: "string", defaultEnabled: true, defaultValue: "monday", allowedValues: ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"] },
  { id: "capability.livestock-records", moduleId: "module.livestock", name: "Livestock records", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.poultry-records", moduleId: "module.livestock", name: "Poultry identity fields", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.enabled-species", moduleId: "module.livestock", name: "Enabled species", kind: "string-list", defaultEnabled: true, defaultValue: [], allowedValues: speciesIds },
  { id: "capability.production-purposes", moduleId: "module.livestock", name: "Production purposes", kind: "string-list", defaultEnabled: true, defaultValue: [], allowedValues: purposeIds },
  { id: "capability.livestock-health", moduleId: "module.livestock", name: "Health and treatment records", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.livestock-breeding", moduleId: "module.livestock", name: "Breeding records", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.livestock-grazing", moduleId: "module.livestock", name: "Grazing and movement", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.livestock-withdrawal", moduleId: "module.livestock", name: "Medication withdrawal tracking", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.growing-areas", moduleId: "module.garden", name: "Garden growing areas", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.growing-environments", moduleId: "module.garden", name: "Growing environments", kind: "string-list", defaultEnabled: true, defaultValue: ["outdoor-beds"], allowedValues: ["outdoor-beds", "raised-beds", "containers", "greenhouse", "high-tunnel", "low-tunnel", "cold-frame", "indoor"] },
  { id: "capability.growing-protection", moduleId: "module.garden", name: "Growing protection", kind: "string-list", defaultEnabled: true, defaultValue: [], allowedValues: ["row-cover", "frost-cloth", "shade-cloth", "irrigation", "supplemental-heat", "grow-lights"] },
  { id: "capability.garden-heating", moduleId: "module.garden", name: "Protected-space heating", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.garden-seed-starting", moduleId: "module.garden", name: "Indoor seed starting", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.property-assets", moduleId: "module.property", name: "Property assets", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.land-map", moduleId: "module.property", name: "Land map", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.weather-history", moduleId: "module.weather", name: "Weather history", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.inventory-ledger", moduleId: "module.inventory", name: "Inventory ledger", kind: "boolean", defaultEnabled: true, defaultValue: true },
  { id: "capability.weather-integration", moduleId: "module.weather", name: "Weather integration", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.weather-provider", moduleId: "module.weather", name: "Weather provider", kind: "string", defaultEnabled: true, defaultValue: "nws", allowedValues: ["open_meteo", "open_meteo_noaa", "open_meteo_ecmwf", "nws", "visual_crossing", "home_assistant", "mqtt", "personal_station"] },
  { id: "capability.basemap-provider", moduleId: "module.property", name: "Basemap provider", kind: "string", defaultEnabled: true, defaultValue: "openstreetmap", allowedValues: ["openstreetmap", "custom"] },
  { id: "capability.basemap-offline", moduleId: "module.property", name: "Offline basemap", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.business-records", moduleId: "module.business", name: "Farm business records", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.homeschool-planning", moduleId: "module.homeschool", name: "Homeschool planning", kind: "boolean", defaultEnabled: false, defaultValue: false },
  { id: "capability.future-module-previews", moduleId: "module.shell", name: "Future module interests", kind: "string-list", defaultEnabled: true, defaultValue: [], allowedValues: ["farm-store", "food-preservation", "equipment-maintenance", "forestry"] },
]);

const moduleById = new Map(moduleRegistry.map((item) => [item.id, item]));
const capabilityById = new Map(capabilityRegistry.map((item) => [item.id, item]));
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const stamp = () => new Date().toISOString();
const failure = (path: string, code: SettingsValidationIssue["code"], message: string) => new SettingsValidationError([{ path, code, message }]);

function valueMatches(definition: CapabilityDefinition, value: unknown): value is SettingValue {
  if (definition.kind === "boolean") return typeof value === "boolean";
  if (definition.kind === "number") return typeof value === "number" && Number.isFinite(value);
  if (definition.kind === "string-list") return Array.isArray(value) && value.every((item) => typeof item === "string" && (!definition.allowedValues || definition.allowedValues.includes(item)));
  return typeof value === "string" && (!definition.allowedValues || definition.allowedValues.includes(value));
}
function createDefaults(farmContextId: string): SettingsDocument {
  return {
    schemaVersion: 1,
    farmContextId,
    revision: 1,
    modules: Object.fromEntries(moduleRegistry.map((item) => [item.id, { enabled: item.defaultEnabled }])),
    capabilities: Object.fromEntries(capabilityRegistry.map((item) => [item.id, { enabled: item.defaultEnabled, value: item.defaultValue }])),
    readiness: {},
    migratedLegacyKeys: [],
    updatedAt: stamp(),
  };
}
function normalize(value: unknown, farmContextId: string): SettingsDocument {
  if (!isRecord(value)) throw failure("settings", "invalid-document", "The saved settings document is unreadable and was not replaced.");
  if (value.schemaVersion !== 1) throw failure("schemaVersion", "unsupported-version", "The saved settings schema is not supported and was not replaced.");
  if (value.farmContextId !== farmContextId) throw failure("farmContextId", "foreign-context", "The saved settings belong to another farm context.");
  if (!isRecord(value.modules) || !isRecord(value.capabilities) || !Array.isArray(value.migratedLegacyKeys)) throw failure("settings", "invalid-document", "The saved settings collections are invalid and were not replaced.");
  assertContextAccess(value.farmContextId as string, farmContextId);
  const modules: Record<string, ModuleSetting> = {};
  for (const [id, entry] of Object.entries(value.modules)) {
    if (!isRecord(entry) || typeof entry.enabled !== "boolean") throw failure(`modules.${id}`, "invalid-document", `The saved module setting ${id} is invalid.`);
    modules[id] = { ...entry, enabled: entry.enabled };
  }
  for (const definition of moduleRegistry) modules[definition.id] ??= { enabled: definition.defaultEnabled };
  const capabilities: Record<string, CapabilitySetting> = {};
  for (const [id, entry] of Object.entries(value.capabilities)) {
    if (!isRecord(entry) || typeof entry.enabled !== "boolean") throw failure(`capabilities.${id}`, "invalid-document", `The saved capability setting ${id} is invalid.`);
    const definition = capabilityById.get(id);
    if (definition && !valueMatches(definition, entry.value)) throw failure(`capabilities.${id}.value`, "invalid-value", `The saved value for ${id} is invalid.`);
    capabilities[id] = { ...entry, enabled: entry.enabled, value: (entry.value ?? null) as SettingValue };
  }
  for (const definition of capabilityRegistry) capabilities[definition.id] ??= { enabled: definition.defaultEnabled, value: definition.defaultValue };
  const readiness: Record<string, SetupReadinessEntry> = {};
  if (isRecord(value.readiness)) for (const [key, entry] of Object.entries(value.readiness)) {
    if (isRecord(entry) && ["complete", "not-needed", "deferred", "needs-attention"].includes(String(entry.status)) && typeof entry.updatedAt === "string") readiness[key] = { status: entry.status as SetupReadinessStatus, updatedAt: entry.updatedAt };
  }
  return { ...value, schemaVersion: 1, farmContextId, revision: typeof value.revision === "number" && Number.isInteger(value.revision) && value.revision > 0 ? value.revision : 1, modules, capabilities, readiness, migratedLegacyKeys: [...new Set(value.migratedLegacyKeys.filter((key): key is string => typeof key === "string"))], updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "" } as SettingsDocument;
}
function parseLegacy(storage: Pick<Storage, "getItem" | "setItem">, key: string) {
  const raw = storage.getItem(key);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) throw new Error("not a document");
    return parsed;
  } catch {
    throw failure(key, "invalid-legacy-source", `Legacy settings in ${key} are unreadable; no settings migration was written.`);
  }
}
const interestModules: Record<string, string> = { livestock: "module.livestock", poultry: "module.livestock", garden: "module.garden", property: "module.property", weather: "module.weather", "farm-business": "module.business", homeschooling: "module.homeschool" };
function applyInterests(document: SettingsDocument, interests: string[]) {
  document.capabilities["capability.module-selection"] = { ...document.capabilities["capability.module-selection"], value: [...new Set(interests)] };
  for (const interest of interests) {
    const moduleId = interestModules[interest];
    if (moduleId) document.modules[moduleId] = { ...document.modules[moduleId], enabled: true };
  }
  if (interests.includes("poultry")) document.capabilities["capability.poultry-records"] = { ...document.capabilities["capability.poultry-records"], enabled: true, value: true };
  if (interests.includes("farm-business")) document.capabilities["capability.business-records"] = { ...document.capabilities["capability.business-records"], enabled: true, value: true };
  if (interests.includes("homeschooling")) document.capabilities["capability.homeschool-planning"] = { ...document.capabilities["capability.homeschool-planning"], enabled: true, value: true };
}
function write(storage: Pick<Storage, "getItem" | "setItem">, document: SettingsDocument) {
  if (typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeDocument("settings", SETTINGS_STORAGE_KEY, "settings-document", document)) {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-settings-change"));
    return document;
  }
  storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(document));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-settings-change"));
  return document;
}
function changed(document: SettingsDocument, before: string, storage: Pick<Storage, "getItem" | "setItem">) {
  if (before === JSON.stringify({ modules: document.modules, capabilities: document.capabilities })) return document;
  document.revision += 1;
  document.updatedAt = stamp();
  return write(storage, document);
}

export function initializeSettingsAuthority(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): SettingsDocument {
  if (
    typeof localStorage !== "undefined"
    && storage === localStorage
    && !appRuntime.isDemo
    && loadSessionAccount()
    && (productionDataPlatform.state === "starting" || productionDataPlatform.state === "blocked")
    && !productionDataPlatform.compatibilityFallback
  ) {
    throw new Error("Saved settings are still loading from the local service.");
  }
  const farmContextId = activeFarmContextId(storage);
  const authoritative = typeof localStorage !== "undefined" && storage === localStorage
    ? productionDataPlatform.readDocument<SettingsDocument>("settings", SETTINGS_STORAGE_KEY)
    : null;
  const raw = authoritative ? JSON.stringify(authoritative) : storage.getItem(SETTINGS_STORAGE_KEY);
  let current: SettingsDocument;
  if (raw === null) current = createDefaults(farmContextId);
  else {
    try { current = normalize(JSON.parse(raw) as unknown, farmContextId); }
    catch (error) { if (error instanceof SettingsValidationError) throw error; throw failure("settings", "invalid-document", "The saved settings document is unreadable and was not replaced."); }
  }
  const legacyKeys = [LEGACY_PROFILE_KEY, LEGACY_WEATHER_KEY, LEGACY_BASEMAP_KEY];
  const pending = legacyKeys.filter((key) => !current.migratedLegacyKeys.includes(key));
  if (raw !== null && pending.length === 0) return current;
  const parsed = new Map(pending.map((key) => [key, parseLegacy(storage, key)]));
  const next: SettingsDocument = { ...current, modules: Object.fromEntries(Object.entries(current.modules).map(([id, setting]) => [id, { ...setting }])), capabilities: Object.fromEntries(Object.entries(current.capabilities).map(([id, setting]) => [id, { ...setting, value: Array.isArray(setting.value) ? [...setting.value] : setting.value }])) };
  const profile = parsed.get(LEGACY_PROFILE_KEY);
  if (profile && Array.isArray(profile.interests)) applyInterests(next, profile.interests.filter((item): item is string => typeof item === "string"));
  const weather = parsed.get(LEGACY_WEATHER_KEY);
  if (weather) {
    if (typeof weather.enabled === "boolean") next.capabilities["capability.weather-integration"] = { ...next.capabilities["capability.weather-integration"], enabled: weather.enabled, value: weather.enabled };
    const definition = capabilityById.get("capability.weather-provider")!;
    if (valueMatches(definition, weather.provider)) next.capabilities[definition.id] = { ...next.capabilities[definition.id], value: weather.provider };
  }
  const basemap = parsed.get(LEGACY_BASEMAP_KEY);
  if (basemap) {
    const definition = capabilityById.get("capability.basemap-provider")!;
    if (valueMatches(definition, basemap.provider)) next.capabilities[definition.id] = { ...next.capabilities[definition.id], value: basemap.provider };
    if (typeof basemap.allowOffline === "boolean") next.capabilities["capability.basemap-offline"] = { ...next.capabilities["capability.basemap-offline"], enabled: basemap.allowOffline, value: basemap.allowOffline };
  }
  next.migratedLegacyKeys = [...new Set([...current.migratedLegacyKeys, ...pending])];
  next.updatedAt = stamp();
  const result = write(storage, next);
  if (raw === null && legacyKeys.every(key => storage.getItem(key) === null)) rememberBootstrapDefault(storage, SETTINGS_STORAGE_KEY);
  return result;
}
export const loadSettings = (storage: Pick<Storage, "getItem" | "setItem"> = localStorage) => initializeSettingsAuthority(storage);
export function listModuleStates(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const document = loadSettings(storage);
  return moduleRegistry.map((definition) => ({ ...definition, enabled: document.modules[definition.id].enabled }));
}
export function getModuleState(moduleId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const definition = moduleById.get(moduleId);
  if (!definition) throw failure("moduleId", "unknown-id", `Unknown module ID: ${moduleId}.`);
  return { ...definition, enabled: loadSettings(storage).modules[moduleId].enabled };
}
export function updateModuleState(moduleId: string, enabled: boolean, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const definition = moduleById.get(moduleId);
  if (!definition) throw failure("moduleId", "unknown-id", `Unknown module ID: ${moduleId}.`);
  if (typeof enabled !== "boolean") throw failure(`modules.${moduleId}.enabled`, "invalid-value", `The enabled state for ${moduleId} must be true or false.`);
  if (definition.required && !enabled) throw failure("modules." + moduleId + ".enabled", "invalid-value", definition.name + " is required and cannot be disabled.");
  const document = loadSettings(storage);
  if (document.modules[moduleId].enabled === enabled) return { ...definition, enabled };
  document.modules[moduleId] = { ...document.modules[moduleId], enabled };
  document.revision += 1;
  document.updatedAt = stamp();
  write(storage, document);
  return { ...definition, enabled };
}
export function updateSettingsConfiguration(patch: SettingsConfigurationPatch, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const document = loadSettings(storage);
  const modules = Object.fromEntries(Object.entries(document.modules).map(([id, value]) => [id, { ...value }]));
  const capabilities = Object.fromEntries(Object.entries(document.capabilities).map(([id, value]) => [id, { ...value, value: Array.isArray(value.value) ? [...value.value] : value.value }]));
  const issues: SettingsValidationIssue[] = [];
  for (const [id, enabled] of Object.entries(patch.modules ?? {})) {
    const definition = moduleById.get(id);
    if (!definition) issues.push({ path: "modules." + id, code: "unknown-id", message: "Unknown module ID: " + id + "." });
    else if (typeof enabled !== "boolean" || (definition.required && !enabled)) issues.push({ path: "modules." + id + ".enabled", code: "invalid-value", message: definition.required ? definition.name + " is required and cannot be disabled." : "The enabled state for " + id + " must be true or false." });
    else modules[id] = { ...modules[id], enabled };
  }
  for (const [id, patchValue] of Object.entries(patch.capabilities ?? {})) {
    const definition = capabilityById.get(id);
    if (!definition) {
      issues.push({ path: "capabilities." + id, code: "unknown-id", message: "Unknown capability ID: " + id + "." });
      continue;
    }
    if (patchValue.enabled !== undefined && typeof patchValue.enabled !== "boolean") issues.push({ path: "capabilities." + id + ".enabled", code: "invalid-value", message: "The enabled state for " + id + " must be true or false." });
    if (patchValue.value !== undefined && !valueMatches(definition, patchValue.value)) issues.push({ path: "capabilities." + id + ".value", code: "invalid-value", message: "The value for " + id + " must be a registered " + definition.kind + "." });
    if (!issues.some((issue) => issue.path.startsWith("capabilities." + id + "."))) capabilities[id] = { ...capabilities[id], ...patchValue };
  }
  if (issues.length) throw new SettingsValidationError(issues);
  const before = JSON.stringify({ modules: document.modules, capabilities: document.capabilities });
  document.modules = modules;
  document.capabilities = capabilities;
  return changed(document, before, storage);
}
export function listCapabilityStates(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const document = loadSettings(storage);
  return capabilityRegistry.map((definition) => ({ ...definition, ...document.capabilities[definition.id] }));
}
export function getCapabilityState(capabilityId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const definition = capabilityById.get(capabilityId);
  if (!definition) throw failure("capabilityId", "unknown-id", `Unknown capability ID: ${capabilityId}.`);
  return { ...definition, ...loadSettings(storage).capabilities[capabilityId] };
}
export function updateCapabilityState(capabilityId: string, patch: Partial<Pick<CapabilitySetting, "enabled" | "value">>, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const definition = capabilityById.get(capabilityId);
  if (!definition) throw failure("capabilityId", "unknown-id", `Unknown capability ID: ${capabilityId}.`);
  if (patch.enabled !== undefined && typeof patch.enabled !== "boolean") throw failure(`capabilities.${capabilityId}.enabled`, "invalid-value", `The enabled state for ${capabilityId} must be true or false.`);
  if (patch.value !== undefined && !valueMatches(definition, patch.value)) throw failure(`capabilities.${capabilityId}.value`, "invalid-value", `The value for ${capabilityId} must be a valid ${definition.kind}.`);
  const document = loadSettings(storage);
  const current = document.capabilities[capabilityId], next = { ...current, ...patch };
  if (JSON.stringify(current) === JSON.stringify(next)) return { ...definition, ...current };
  document.capabilities[capabilityId] = next;
  document.revision += 1;
  document.updatedAt = stamp();
  write(storage, document);
  return { ...definition, ...next };
}
export function getSetupReadiness(sectionId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  return loadSettings(storage).readiness[sectionId] ?? null;
}
export function updateSetupReadiness(sectionId: string, status: SetupReadinessStatus, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  if (!sectionId.trim()) throw failure("readiness.sectionId", "invalid-value", "A setup section is required.");
  if (!["complete", "not-needed", "deferred", "needs-attention"].includes(status)) throw failure("readiness.status", "invalid-value", "The setup readiness status is invalid.");
  const document = loadSettings(storage), current = document.readiness[sectionId];
  if (current?.status === status) return current;
  const next = { status, updatedAt: stamp() };
  document.readiness = { ...document.readiness, [sectionId]: next };
  document.revision += 1;
  document.updatedAt = stamp();
  write(storage, document);
  return next;
}
export function synchronizeModuleInterests(interests: string[], storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const document = loadSettings(storage), before = JSON.stringify({ modules: document.modules, capabilities: document.capabilities });
  applyInterests(document, interests.filter((item) => typeof item === "string"));
  return changed(document, before, storage);
}
export function synchronizeWeatherSettings(settings: { enabled: boolean; provider: string }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const definition = capabilityById.get("capability.weather-provider")!;
  if (!valueMatches(definition, settings.provider)) throw failure("weather.provider", "invalid-value", "The weather provider is not registered.");
  const document = loadSettings(storage), before = JSON.stringify({ modules: document.modules, capabilities: document.capabilities });
  document.capabilities["capability.weather-integration"] = { ...document.capabilities["capability.weather-integration"], enabled: settings.enabled, value: settings.enabled };
  document.capabilities[definition.id] = { ...document.capabilities[definition.id], value: settings.provider };
  return changed(document, before, storage);
}
export function synchronizeBasemapSettings(settings: { provider: string; allowOffline: boolean }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const definition = capabilityById.get("capability.basemap-provider")!;
  if (!valueMatches(definition, settings.provider)) throw failure("basemap.provider", "invalid-value", "The basemap provider is not registered.");
  const document = loadSettings(storage), before = JSON.stringify({ modules: document.modules, capabilities: document.capabilities });
  document.capabilities[definition.id] = { ...document.capabilities[definition.id], value: settings.provider };
  document.capabilities["capability.basemap-offline"] = { ...document.capabilities["capability.basemap-offline"], enabled: settings.allowOffline, value: settings.allowOffline };
  return changed(document, before, storage);
}
