import { productionDataPlatform } from "./dataPlatformRuntime";
import { rememberBootstrapDefault } from "./bootstrapDefaults";
export const CONTEXT_REGISTRY_STORAGE_KEY = "hearthland.context.registry.v1";
export const CONTEXT_SCHEMA_VERSION = 1;
export const CONTEXT_PRODUCT_MODE = "single-farm-v1" as const;

export type ContextStatus = "active" | "inactive" | "suspended" | "pending" | "archived";
export type MembershipRole = "owner" | "manager" | "member" | "worker" | "advisor" | "veterinarian" | "educator" | "contractor" | "administrator";
export type InstallationContext = { id: string; label: string; createdAt: string };
export type HouseholdContext = { id: string; installationId: string; name: string; status: ContextStatus; createdAt: string };
export type FarmContext = { id: string; householdId: string; name: string; status: ContextStatus; createdAt: string; archivedAt: string | null };
export type PropertyContext = { id: string; farmContextId: string; name: string; status: ContextStatus; createdAt: string; archivedAt: string | null };
export type ContextMembership = { id: string; participantId: string; farmContextId: string; roles: MembershipRole[]; status: ContextStatus; createdAt: string; updatedAt?: string; archivedAt: string | null };
export type ContextRegistry = {
  schemaVersion: 1;
  productMode: typeof CONTEXT_PRODUCT_MODE;
  installation: InstallationContext;
  households: HouseholdContext[];
  farms: FarmContext[];
  properties: PropertyContext[];
  memberships: ContextMembership[];
  activeFarmContextId: string;
  migratedLegacyAliases: string[];
  updatedAt: string;
};

export class ContextIsolationError extends Error {
  constructor(message = "That record belongs to a different farm context.") { super(message); this.name = "ContextIsolationError"; }
}
export class ContextRegistryError extends Error {
  constructor(message: string) { super(message); this.name = "ContextRegistryError"; }
}

const defaultId = (kind: string) => `${kind}:${crypto.randomUUID()}`;
const validId = (value: unknown) => typeof value === "string" && value.length >= 8 && !["local", "demo"].includes(value);
const stamp = () => new Date().toISOString();

export function createContextRegistry(options: { now?: string; idFactory?: (kind: string) => string; farmName?: string; participantId?: string | null } = {}): ContextRegistry {
  const now = options.now ?? stamp(), id = options.idFactory ?? defaultId;
  const installationId = id("installation"), householdId = id("household"), farmContextId = id("farm"), propertyId = id("property");
  const participantId = options.participantId?.trim() || null;
  return {
    schemaVersion: CONTEXT_SCHEMA_VERSION,
    productMode: CONTEXT_PRODUCT_MODE,
    installation: { id: installationId, label: "Primary installation", createdAt: now },
    households: [{ id: householdId, installationId, name: "Household", status: "active", createdAt: now }],
    farms: [{ id: farmContextId, householdId, name: options.farmName?.trim() || "Homestead", status: "active", createdAt: now, archivedAt: null }],
    properties: [{ id: propertyId, farmContextId, name: "Primary property", status: "active", createdAt: now, archivedAt: null }],
    memberships: participantId ? [{ id: id("membership"), participantId, farmContextId, roles: ["owner"], status: "active", createdAt: now, archivedAt: null }] : [],
    activeFarmContextId: farmContextId,
    migratedLegacyAliases: ["local"],
    updatedAt: now,
  };
}

export function validateContextRegistry(value: unknown): ContextRegistry {
  const registry = value as Partial<ContextRegistry> | null;
  if (!registry || registry.schemaVersion !== 1 || registry.productMode !== CONTEXT_PRODUCT_MODE || !registry.installation || !validId(registry.installation.id)) throw new ContextRegistryError("The saved context registry is invalid and was not replaced.");
  if (!Array.isArray(registry.households) || !Array.isArray(registry.farms) || !Array.isArray(registry.properties) || !Array.isArray(registry.memberships)) throw new ContextRegistryError("The saved context collections are invalid and were not replaced.");
  const households = registry.households as HouseholdContext[], farms = registry.farms as FarmContext[], properties = registry.properties as PropertyContext[], memberships = registry.memberships as ContextMembership[];
  if (!validId(registry.activeFarmContextId) || !farms.some(item => item.id === registry.activeFarmContextId && item.status === "active")) throw new ContextRegistryError("The active farm context is missing or archived.");
  if (farms.some(farm => !households.some(household => household.id === farm.householdId))) throw new ContextRegistryError("A farm context references an unavailable household.");
  if (properties.some(property => !farms.some(farm => farm.id === property.farmContextId))) throw new ContextRegistryError("A property references an unavailable farm context.");
  if (memberships.some(member => !farms.some(farm => farm.id === member.farmContextId))) throw new ContextRegistryError("A membership references an unavailable farm context.");
  return registry as ContextRegistry;
}

export function loadContextRegistry(storage: Pick<Storage, "getItem" | "setItem"> = localStorage, create = createContextRegistry): ContextRegistry {
  const authoritative = typeof localStorage !== "undefined" && storage === localStorage
    ? productionDataPlatform.readDocument<ContextRegistry>("context", CONTEXT_REGISTRY_STORAGE_KEY)
    : null;
  const raw = authoritative ? JSON.stringify(authoritative) : storage.getItem(CONTEXT_REGISTRY_STORAGE_KEY);
  if (raw !== null) {
    try { return validateContextRegistry(JSON.parse(raw)); }
    catch (error) { if (error instanceof ContextRegistryError) throw error; throw new ContextRegistryError("The saved context registry is unreadable and was not replaced."); }
  }
  const registry = create();
  if (!(typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeDocument("context", CONTEXT_REGISTRY_STORAGE_KEY, "context-registry", registry))) {
    storage.setItem(CONTEXT_REGISTRY_STORAGE_KEY, JSON.stringify(registry));
    if (create === createContextRegistry) rememberBootstrapDefault(storage, CONTEXT_REGISTRY_STORAGE_KEY);
  }
  return registry;
}
export function saveContextRegistry(registry: ContextRegistry, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const validated = validateContextRegistry(registry);
  if (!(typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeDocument("context", CONTEXT_REGISTRY_STORAGE_KEY, "context-registry", validated))) {
    storage.setItem(CONTEXT_REGISTRY_STORAGE_KEY, JSON.stringify(validated));
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-context-change"));
  return validated;
}

export const activeFarmContextId = (storage: Pick<Storage, "getItem" | "setItem"> = localStorage) => loadContextRegistry(storage).activeFarmContextId;

export function selectActiveFarmContext(registry: ContextRegistry, farmContextId: string, participantId?: string | null): ContextRegistry {
  const farm = registry.farms.find(item => item.id === farmContextId);
  if (!farm || farm.status !== "active") throw new ContextIsolationError("The selected farm context is unavailable or archived.");
  if (registry.productMode === CONTEXT_PRODUCT_MODE && farmContextId !== registry.activeFarmContextId) throw new ContextIsolationError("Version one supports one active farm per installation. Export or transfer the current farm before activating another.");
  if (participantId && !registry.memberships.some(item => item.participantId === participantId && item.farmContextId === farmContextId && item.status === "active")) throw new ContextIsolationError("The participant is not an active member of that farm context.");
  return { ...registry, activeFarmContextId: farmContextId, updatedAt: stamp() };
}

export function assertContextAccess(recordFarmContextId: string, requestedFarmContextId = activeFarmContextId()): void {
  if (!recordFarmContextId || recordFarmContextId !== requestedFarmContextId) throw new ContextIsolationError();
}
export function recordsForContext<T extends { farmContextId: string }>(records: T[], requestedFarmContextId = activeFarmContextId()): T[] {
  return records.filter(record => record.farmContextId === requestedFarmContextId);
}

export function archiveFarmContext(registry: ContextRegistry, farmContextId: string): ContextRegistry {
  if (registry.activeFarmContextId === farmContextId) throw new ContextIsolationError("Export or transfer the active farm before archiving it.");
  if (!registry.farms.some(farm => farm.id === farmContextId)) throw new ContextIsolationError("The farm context was not found.");
  const now = stamp();
  return { ...registry, farms: registry.farms.map(farm => farm.id === farmContextId ? { ...farm, status: "archived", archivedAt: now } : farm), memberships: registry.memberships.map(member => member.farmContextId === farmContextId ? { ...member, status: "archived", archivedAt: now } : member), updatedAt: now };
}

export type ContextExportEnvelope = { schemaVersion: 1; installationId: string; farmContextId: string; generatedAt: string; purpose: "backup" | "transfer" | "report" | "sync"; records: Record<string, Array<Record<string, unknown> & { farmContextId: string }>> };
export function createContextExportEnvelope(registry: ContextRegistry, purpose: ContextExportEnvelope["purpose"], records: ContextExportEnvelope["records"], farmContextId = registry.activeFarmContextId): ContextExportEnvelope {
  if (!registry.farms.some(farm => farm.id === farmContextId)) throw new ContextIsolationError("The export farm context was not found.");
  for (const collection of Object.values(records)) collection.forEach(record => assertContextAccess(record.farmContextId, farmContextId));
  return { schemaVersion: 1, installationId: registry.installation.id, farmContextId, generatedAt: stamp(), purpose, records };
}
export function validateContextRestore(envelope: ContextExportEnvelope, registry: ContextRegistry) {
  if (envelope.schemaVersion !== 1) throw new ContextRegistryError("The context export schema is unsupported.");
  if (envelope.farmContextId !== registry.activeFarmContextId) throw new ContextIsolationError("This export belongs to another farm. Use an explicit transfer workflow instead of restoring it here.");
  for (const collection of Object.values(envelope.records)) collection.forEach(record => assertContextAccess(record.farmContextId, envelope.farmContextId));
  return envelope;
}

export type ContextOwnedRecord = Record<string, unknown> & { farmContextId?: unknown; homesteadId?: unknown };
export function migrateOwnedRecord<T extends ContextOwnedRecord>(record: T, farmContextId: string, aliases = ["local"]): T & { farmContextId: string } {
  const current = typeof record.farmContextId === "string" ? record.farmContextId : typeof record.homesteadId === "string" ? record.homesteadId : "";
  if (current && !aliases.includes(current)) return { ...record, farmContextId: current };
  return { ...record, farmContextId, ...(Object.prototype.hasOwnProperty.call(record, "homesteadId") ? { homesteadId: farmContextId } : {}) };
}

export type ContextMigrationTarget = { key: string; shape: "array" | "document"; collections?: string[] };
export const BROWSER_CONTEXT_MIGRATION_TARGETS: ContextMigrationTarget[] = [
  { key: "homestead.chores.v1", shape: "array" },
  { key: "hearthland.calendar.events.v1", shape: "array" },
  { key: "hearthland.schedule.v2", shape: "array" },
  { key: "homestead.livestock.animals.full", shape: "array" },
  { key: "homestead.livestock.history.v1", shape: "array" },
  { key: "homestead.livestock.groups.v1", shape: "array" },
  { key: "homestead.livestock.count-adjustments.v1", shape: "array" },
  { key: "homestead.livestock.health.v1", shape: "array" },
  { key: "homestead.livestock.breeding.v1", shape: "array" },
  { key: "homestead.livestock.incubation.v1", shape: "array" },
  { key: "homestead.livestock.offspring.v1", shape: "array" },
  { key: "homestead.livestock.production.v1", shape: "array" },
  { key: "homestead.livestock.production-corrections.v1", shape: "array" },
  { key: "hearthland.assets.v1", shape: "array" },
  { key: "hearthland.receipts.v1", shape: "array" },
  { key: "hearthland.expenses.v1", shape: "array" },
  { key: "hearthland.audit.v1", shape: "array" },
  { key: "hearthland.land.features.v1", shape: "array" },
  { key: "hearthland.garden.growing-areas.v2", shape: "document", collections: ["areas"] },
  { key: "hearthland.garden.records.v1", shape: "document", collections: ["placements", "specimens", "plans", "riskObservations", "mitigationPlans", "customPlants"] },
];

export function migrateBrowserContextOwnership(storage: Pick<Storage, "getItem" | "setItem">, registry: ContextRegistry, targets = BROWSER_CONTEXT_MIGRATION_TARGETS) {
  const planned: Array<[string, string]> = [];
  for (const target of targets) {
    const raw = storage.getItem(target.key);
    if (raw === null) continue;
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { throw new ContextRegistryError(`Context migration stopped because ${target.key} is unreadable.`); }
    if (target.shape === "array") {
      if (!Array.isArray(parsed)) throw new ContextRegistryError(`Context migration stopped because ${target.key} has an unexpected shape.`);
      planned.push([target.key, JSON.stringify(parsed.map(item => migrateOwnedRecord(item as ContextOwnedRecord, registry.activeFarmContextId)))]);
    } else {
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new ContextRegistryError(`Context migration stopped because ${target.key} has an unexpected shape.`);
      const document = { ...(parsed as Record<string, unknown>) };
      for (const collection of target.collections ?? []) {
        const records = document[collection];
        if (records === undefined) continue;
        if (!Array.isArray(records)) throw new ContextRegistryError(`Context migration stopped because ${target.key}.${collection} has an unexpected shape.`);
        document[collection] = records.map(item => migrateOwnedRecord(item as ContextOwnedRecord, registry.activeFarmContextId));
      }
      planned.push([target.key, JSON.stringify(document)]);
    }
  }
  for (const [key, value] of planned) storage.setItem(key, value);
  return { farmContextId: registry.activeFarmContextId, updatedKeys: planned.map(([key]) => key), recordWrites: planned.length };
}

export function initializeContextAuthority(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const registry = loadContextRegistry(storage);
  return { registry, migration: migrateBrowserContextOwnership(storage, registry) };
}
