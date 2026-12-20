import { getCapabilityState } from "./settingsRegistry";
import {
  breedCatalog,
  breedDefinition,
  purposeIds,
  speciesCatalog,
  speciesDefinition,
} from "./livestockCatalog";
import {
  LIVESTOCK_ANIMALS_KEY,
  LIVESTOCK_BREEDING_KEY,
  LIVESTOCK_HEALTH_KEY,
  LIVESTOCK_HISTORY_KEY,
  LIVESTOCK_MOVEMENTS_KEY,
  LIVESTOCK_OFFSPRING_KEY,
  livestockStorage,
} from "./livestockStorage";
import type { ModuleRoutineMetadata } from "./moduleScheduleAdapters";
import { policyPermissionFor } from "./authorizationPolicy";
import { loadSessionAccount, type UserAccount } from "./userAccounts";
import { listTasks } from "./taskRepository";
import { allEvents } from "./eventRepository";
import { localApiRequest } from "./localApi";
import type { SharedDocument } from "./documentClient";

export type PoultryIdentityFields = {
  flockId?: string;
  hatchDate?: string;
  legBand?: string;
  layingStatus?: "not-recorded" | "not-laying" | "laying";
};

export type AnimalIdentity = {
  schemaVersion: 1;
  trackingMode?: "individual";
  id: string;
  name: string;
  speciesId: string | null;
  breedId: string | null;
  purposeIds: string[];
  tag: string;
  age: string;
  sex: string;
  location: string;
  currentLocationId?: string | null;
  housingAssetIds?: string[];
  weight: string;
  status: "Healthy" | "Watch";
  lifecycleStatus?: AnimalLifecycleStatus;
  archivedAt?: string | null;
  poultry?: PoultryIdentityFields;
  legacySpeciesLabel?: string;
  legacyBreedLabel?: string;
  careRoutines?: ModuleRoutineMetadata[];
  breedDetail?: AnimalBreedDetail;
  birth?: AnimalBirthInfo;
  origin?: AnimalOrigin;
  identifiers?: AnimalIdentifier[];
  intakeNotes?: string;
};

export type AnimalBirthInfo = { precision: "exact" | "estimated" | "range" | "unknown"; exactDate: string | null; rangeStart: string | null; rangeEnd: string | null };
export type AnimalBreedDetail = { kind: "catalog" | "mixed" | "unknown" | "other"; description: string | null };
export type AnimalOrigin = { kind: "born-on-farm" | "purchased-farm" | "auction" | "rescue-transfer" | "other" | "unknown"; acquisitionDate: string | null; sourceSnapshot: string; birthReference: string | null; recordedAt: string };
export type AnimalIdentifier = { id: string; type: "farm-ear-tag" | "official-tag" | "rfid" | "tattoo" | "registration-number" | "other"; value: string; color: string | null; issuingContext: string | null; state: "active" | "replaced" | "lost"; effectiveFrom: string | null; effectiveTo: string | null };
export type AnimalLifecycleStatus = "active" | "sold" | "deceased" | "archived";
export type AnimalHealthStatus = "Healthy" | "Watch";
export type AnimalEditInput = { name: string; speciesId: string; sex: string; tag: string; notes?: string; status?: AnimalHealthStatus; lifecycleStatus?: AnimalLifecycleStatus; location?: string };
export type AnimalDependency = { kind: string; id: string; label: string };
export type LinkedAnimalDocument = Pick<SharedDocument, "id" | "fileName">;
export type AnimalMutationResult = { ok: true; value: AnimalIdentity } | { ok: false; error: string };
const lifecycleStatuses = new Set<AnimalLifecycleStatus>(["active", "sold", "deceased", "archived"]);
export const animalLifecycleStatus = (animal: Pick<AnimalIdentity, "lifecycleStatus" | "archivedAt">): AnimalLifecycleStatus => animal.archivedAt || animal.lifecycleStatus === "archived" ? "archived" : animal.lifecycleStatus && lifecycleStatuses.has(animal.lifecycleStatus) ? animal.lifecycleStatus : "active";
export const isAnimalArchived = (animal: Pick<AnimalIdentity, "lifecycleStatus" | "archivedAt">) => animalLifecycleStatus(animal) === "archived";
export const animalDisplayStatus = (animal: Pick<AnimalIdentity, "status" | "lifecycleStatus" | "archivedAt">) => {
  const lifecycle = animalLifecycleStatus(animal);
  if (lifecycle === "archived") return "Archived";
  if (lifecycle === "sold") return "Sold";
  if (lifecycle === "deceased") return "Deceased";
  return animal.status;
};
export function livestockAnimalCanManage(account: UserAccount | null = loadSessionAccount()) {
  if (!account) return true;
  if (!account.active) return false;
  if (account.role === "owner" || account.role === "parent") return true;
  const level = policyPermissionFor(account, "livestock");
  return level === "participate" || level === "manage";
}
const manageDenied = (account: UserAccount | null) => livestockAnimalCanManage(account) ? null : "You do not have permission to change animal records.";
export type IndividualAnimalIntake = { id?: string; name: string; speciesId: string; breedId: string | null; breedDetail: AnimalBreedDetail; sex: string; birth: AnimalBirthInfo; origin: AnimalOrigin; identifiers: AnimalIdentifier[]; purposeIds?: string[]; location?: string; notes?: string };
export type LivestockMigrationConflict = {
  sourceKey: string;
  recordId: string;
  code: "ambiguous-poultry-species" | "duplicate-animal-id" | "duplicate-group-id" | "unknown-species" | "invalid-record";
  message: string;
};

export type LivestockMigrationInventory = {
  sourceKey: string;
  recordCount: number;
  status: "ready" | "conflict" | "unsupported";
  conflicts: LivestockMigrationConflict[];
};

export const LEGACY_POULTRY_KEYS = [
  "homestead.poultry.animals.v1",
  "hearthland.poultry.animals.v1",
  "homestead.poultry.flocks.v1",
] as const;

const speciesAliases: Record<string, string> = {
  cattle: "cattle", cow: "cattle", cows: "cattle",
  goat: "goats", goats: "goats", sheep: "sheep",
  pig: "pigs", pigs: "pigs", swine: "pigs",
  horse: "horses", horses: "horses",
  rabbit: "rabbits", rabbits: "rabbits",
  bee: "bees", bees: "bees",
  chicken: "chickens", chickens: "chickens", hen: "chickens", hens: "chickens",
  duck: "ducks", ducks: "ducks", turkey: "turkeys", turkeys: "turkeys",
  goose: "geese", geese: "geese", quail: "quail",
};

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const array = (value: unknown) => Array.isArray(value) ? value : [];
const recordId = (value: unknown, index: number) => text(value) || "legacy-animal-" + (index + 1);

function resolveSpecies(value: unknown) {
  const label = text(value);
  const normalized = label.toLowerCase();
  if (normalized === "poultry") return { id: null, label, code: "ambiguous-poultry-species" as const };
  const id = speciesAliases[normalized] ?? (speciesDefinition(normalized) ? normalized : null);
  return id ? { id, label, code: null } : { id: null, label, code: "unknown-species" as const };
}

function resolveBreed(value: unknown, speciesId: string | null) {
  const label = text(value);
  if (!label || !speciesId) return { id: null, label };
  const normalized = label.toLowerCase();
  const match = breedCatalog.find((item) =>
    item.speciesId === speciesId && (item.id === normalized || item.label.toLowerCase() === normalized),
  );
  return { id: match?.id ?? null, label };
}

const validDate = (value: string | null | undefined) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value);
const clean = (value: unknown) => text(value).slice(0, 240);
const birthInfo = (value: unknown): AnimalBirthInfo | undefined => { if (!value || typeof value !== "object" || Array.isArray(value)) return undefined; const input = value as Record<string, unknown>, precision = input.precision; if (precision !== "exact" && precision !== "estimated" && precision !== "range" && precision !== "unknown") return undefined; return { precision, exactDate: validDate(text(input.exactDate)) ? text(input.exactDate) || null : null, rangeStart: validDate(text(input.rangeStart)) ? text(input.rangeStart) || null : null, rangeEnd: validDate(text(input.rangeEnd)) ? text(input.rangeEnd) || null : null }; };
const breedDetail = (value: unknown, breedId: string | null): AnimalBreedDetail | undefined => { if (!value || typeof value !== "object" || Array.isArray(value)) return undefined; const input = value as Record<string, unknown>, kind = input.kind; if (kind !== "catalog" && kind !== "mixed" && kind !== "unknown" && kind !== "other") return undefined; return { kind: breedId ? "catalog" : kind, description: clean(input.description) || null }; };
const originInfo = (value: unknown): AnimalOrigin | undefined => { if (!value || typeof value !== "object" || Array.isArray(value)) return undefined; const input = value as Record<string, unknown>, kind = input.kind; if (!["born-on-farm", "purchased-farm", "auction", "rescue-transfer", "other", "unknown"].includes(String(kind))) return undefined; return { kind: kind as AnimalOrigin["kind"], acquisitionDate: validDate(text(input.acquisitionDate)) ? text(input.acquisitionDate) || null : null, sourceSnapshot: clean(input.sourceSnapshot), birthReference: clean(input.birthReference) || null, recordedAt: text(input.recordedAt) || new Date().toISOString() }; };
const identifiers = (value: unknown): AnimalIdentifier[] | undefined => { if (!Array.isArray(value)) return undefined; const acceptedTypes = new Set<AnimalIdentifier["type"]>(["farm-ear-tag", "official-tag", "rfid", "tattoo", "registration-number", "other"]), acceptedStates = new Set<AnimalIdentifier["state"]>(["active", "replaced", "lost"]); return value.flatMap((entry): AnimalIdentifier[] => { if (!entry || typeof entry !== "object" || Array.isArray(entry)) return []; const input = entry as Record<string, unknown>, type = input.type as AnimalIdentifier["type"], state = input.state as AnimalIdentifier["state"], value = clean(input.value); if (!acceptedTypes.has(type) || !acceptedStates.has(state) || !value) return []; return [{ id: clean(input.id) || crypto.randomUUID(), type, value, color: clean(input.color) || null, issuingContext: clean(input.issuingContext) || null, state, effectiveFrom: validDate(text(input.effectiveFrom)) ? text(input.effectiveFrom) || null : null, effectiveTo: validDate(text(input.effectiveTo)) ? text(input.effectiveTo) || null : null }]; }); };
export const birthLabel = (birth: AnimalBirthInfo | undefined) => { if (!birth || birth.precision === "unknown") return "Birth date unknown"; if (birth.precision === "range") return `Birth range: ${birth.rangeStart ?? "?"} to ${birth.rangeEnd ?? "?"}`; return `${birth.precision === "estimated" ? "Estimated " : ""}${birth.exactDate ?? "birth date unknown"}`; };
export const originLabel = (origin: AnimalOrigin | undefined) => origin ? ({ "born-on-farm": "Born on this farm", "purchased-farm": "Purchased from another farm", auction: "Auction", "rescue-transfer": "Rescue or transfer", other: "Other origin", unknown: "Origin not recorded" })[origin.kind] : "Origin not recorded";
export function validateIndividualAnimalIntake(input: IndividualAnimalIntake, existing: AnimalIdentity[]) { if (!input.name.trim()) return "An animal name or working label is required."; if (!speciesDefinition(input.speciesId)) return "Choose an enabled livestock species."; if (input.breedId && breedDefinition(input.breedId)?.speciesId !== input.speciesId) return "Choose a breed that belongs to this species."; if (input.breedDetail.kind === "other" && !input.breedDetail.description?.trim()) return "Describe the other or unlisted breed locally."; const birth = input.birth; if (!validDate(birth.exactDate) || !validDate(birth.rangeStart) || !validDate(birth.rangeEnd)) return "Birth dates need the YYYY-MM-DD format."; if ((birth.precision === "exact" || birth.precision === "estimated") && !birth.exactDate) return "Enter the known or estimated birth date."; if (birth.precision === "range" && (!birth.rangeStart || !birth.rangeEnd || birth.rangeStart > birth.rangeEnd)) return "Enter a valid earliest and latest birth date."; if (input.origin.kind === "born-on-farm" && !input.origin.birthReference?.trim()) return "Link a farm-born animal to its birth or hatch origin."; if (input.origin.kind !== "born-on-farm" && input.origin.kind !== "unknown" && !input.origin.acquisitionDate) return "Enter the acquisition date for an acquired animal."; if (!validDate(input.origin.acquisitionDate)) return "Acquisition date needs the YYYY-MM-DD format."; const seen = new Set<string>(); for (const identifier of input.identifiers) { const value = identifier.value.trim(), scope = identifier.issuingContext?.trim().toLowerCase() ?? "", key = `${identifier.type}:${scope}:${value.toLowerCase()}`; if (!value) return "Each identifier needs a value."; if (seen.has(key)) return "Each identifier can be entered only once."; seen.add(key); if (!validDate(identifier.effectiveFrom) || !validDate(identifier.effectiveTo) || (identifier.effectiveFrom && identifier.effectiveTo && identifier.effectiveFrom > identifier.effectiveTo)) return "Identifier effective dates are invalid."; if (identifier.state === "active" && existing.some(animal => animal.id !== input.id && (animal.identifiers ?? []).some(other => other.state === "active" && `${other.type}:${other.issuingContext?.trim().toLowerCase() ?? ""}:${other.value.trim().toLowerCase()}` === key))) return `An active ${identifier.type.replaceAll("-", " ")} with this value already exists in the same issuing context.`; } return null; }
export function createIndividualAnimal(input: IndividualAnimalIntake, existing: AnimalIdentity[]): { ok: true; value: AnimalIdentity } | { ok: false; error: string } { const error = validateIndividualAnimalIntake(input, existing); if (error) return { ok: false, error }; const firstActive = input.identifiers.find(identifier => identifier.state === "active"); return { ok: true, value: { schemaVersion: 1, trackingMode: "individual", id: input.id ?? crypto.randomUUID(), name: input.name.trim(), speciesId: input.speciesId, breedId: input.breedId, breedDetail: { kind: input.breedId ? "catalog" : input.breedDetail.kind, description: input.breedDetail.description?.trim() || null }, purposeIds: [...new Set(input.purposeIds ?? [])].filter(purpose => purposeIds.includes(purpose)), tag: firstActive?.value ?? "", age: birthLabel(input.birth), sex: input.sex.trim() || "Unknown", location: input.location?.trim() || "Unassigned", weight: "Not recorded", status: "Healthy", birth: input.birth, origin: { ...input.origin, sourceSnapshot: input.origin.sourceSnapshot.trim(), birthReference: input.origin.birthReference?.trim() || null, recordedAt: input.origin.recordedAt || new Date().toISOString() }, identifiers: input.identifiers.map(identifier => ({ ...identifier, id: identifier.id || crypto.randomUUID(), value: identifier.value.trim(), color: identifier.color?.trim() || null, issuingContext: identifier.issuingContext?.trim() || null })), ...(input.notes?.trim() ? { intakeNotes: input.notes.trim() } : {}) } }; }
export function normalizeAnimalRecord(value: unknown, index: number, sourceKey: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      animal: null,
      conflict: {
        sourceKey,
        recordId: "legacy-animal-" + (index + 1),
        code: "invalid-record" as const,
        message: "The legacy animal entry is not an object.",
      },
    };
  }
  const input = value as Record<string, unknown>;
  const id = recordId(input.id, index);
  const stableSpecies = text(input.speciesId);
  const resolvedSpecies = speciesDefinition(stableSpecies)
    ? { id: stableSpecies, label: "", code: null }
    : resolveSpecies(input.species);
  const stableBreed = text(input.breedId);
  const resolvedBreed = breedDefinition(stableBreed)?.speciesId === resolvedSpecies.id
    ? { id: stableBreed, label: "" }
    : resolveBreed(input.breed, resolvedSpecies.id);
  const validPurposes = array(input.purposeIds)
    .map(text)
    .filter((purpose): purpose is string => purposeIds.includes(purpose));
  const poultry = input.poultry && typeof input.poultry === "object"
    ? input.poultry as PoultryIdentityFields
    : undefined;
  const animal: AnimalIdentity = {
    schemaVersion: 1,
    trackingMode: "individual",
    id,
    name: text(input.name) || "Unnamed animal",
    speciesId: resolvedSpecies.id,
    breedId: resolvedBreed.id,
    purposeIds: validPurposes,
    tag: text(input.tag),
    age: text(input.age) || "Not recorded",
    sex: text(input.sex) || "Unknown",
    location: text(input.location) || "Unassigned",
    ...(Object.prototype.hasOwnProperty.call(input, "currentLocationId") ? { currentLocationId: text(input.currentLocationId) || null } : {}),
    ...(Array.isArray(input.housingAssetIds) ? { housingAssetIds: array(input.housingAssetIds).map(text).filter(Boolean) } : {}),
    weight: text(input.weight) || "Not recorded",
    status: input.status === "Watch" ? "Watch" : "Healthy",
    ...(lifecycleStatuses.has(input.lifecycleStatus as AnimalLifecycleStatus) ? { lifecycleStatus: input.lifecycleStatus as AnimalLifecycleStatus } : {}),
    ...(Object.prototype.hasOwnProperty.call(input, "archivedAt") ? { archivedAt: text(input.archivedAt) || null } : {}),
    ...(poultry ? { poultry } : {}),
    ...(resolvedSpecies.label ? { legacySpeciesLabel: resolvedSpecies.label } : {}),
    ...(resolvedBreed.label && !resolvedBreed.id ? { legacyBreedLabel: resolvedBreed.label } : {}),
    ...(Array.isArray(input.careRoutines) ? { careRoutines: input.careRoutines as ModuleRoutineMetadata[] } : {}),
    ...(breedDetail(input.breedDetail, resolvedBreed.id) ? { breedDetail: breedDetail(input.breedDetail, resolvedBreed.id)! } : {}),
    ...(birthInfo(input.birth) ? { birth: birthInfo(input.birth)! } : {}),
    ...(originInfo(input.origin) ? { origin: originInfo(input.origin)! } : {}),
    ...(identifiers(input.identifiers) ? { identifiers: identifiers(input.identifiers)! } : {}),
    ...(clean(input.intakeNotes) ? { intakeNotes: clean(input.intakeNotes) } : {}),
  };
  return {
    animal,
    conflict: resolvedSpecies.code ? {
      sourceKey,
      recordId: id,
      code: resolvedSpecies.code,
      message: resolvedSpecies.code === "ambiguous-poultry-species"
        ? "Choose a specific poultry species before migrating this animal."
        : "Map the legacy species label to a catalog species before migration.",
    } : null,
  };
}

function parsedRecords(storage: Pick<Storage, "getItem">, key: string) {
  const raw = storage.getItem(key);
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : false;
  } catch {
    return false;
  }
}

export function inventoryLivestockMigration(
  storage: Pick<Storage, "getItem"> = globalThis.localStorage,
): LivestockMigrationInventory[] {
  const keys = [LIVESTOCK_ANIMALS_KEY, ...LEGACY_POULTRY_KEYS];
  const seen = new Map<string, { sourceKey: string; animal: AnimalIdentity }>();
  const inventory: LivestockMigrationInventory[] = [];
  for (const sourceKey of keys) {
    const records = parsedRecords(storage, sourceKey);
    if (records === null) continue;
    if (records === false) {
      inventory.push({ sourceKey, recordCount: 0, status: "unsupported", conflicts: [] });
      continue;
    }
    const conflicts: LivestockMigrationConflict[] = [];
    records.forEach((record, index) => {
      const result = normalizeAnimalRecord(record, index, sourceKey);
      if (result.conflict) conflicts.push(result.conflict);
      if (result.animal) {
        const previous = seen.get(result.animal.id);
        if (previous && (previous.animal.name !== result.animal.name || previous.animal.speciesId !== result.animal.speciesId)) conflicts.push({
          sourceKey,
          recordId: result.animal.id,
          code: "duplicate-animal-id",
          message: "Animal ID also exists in " + previous.sourceKey + ". Resolve the collision before migration.",
        });
        else if (!previous) seen.set(result.animal.id, { sourceKey, animal: result.animal });
      }
    });
    inventory.push({
      sourceKey,
      recordCount: records.length,
      status: conflicts.length ? "conflict" : "ready",
      conflicts,
    });
  }
  return inventory;
}

export function loadAnimalRecords(
  storage: Pick<Storage, "getItem"> = livestockStorage,
): AnimalIdentity[] {
  const records = parsedRecords(storage, LIVESTOCK_ANIMALS_KEY);
  if (!records) return [];
  return records.flatMap((record, index) => {
    const normalized = normalizeAnimalRecord(record, index, LIVESTOCK_ANIMALS_KEY);
    return normalized.animal ? [normalized.animal] : [];
  });
}

export function saveAnimalRecords(
  animals: AnimalIdentity[],
  storage: Pick<Storage, "setItem"> = livestockStorage,
) {
  storage.setItem(LIVESTOCK_ANIMALS_KEY, JSON.stringify(animals));
}

const parsedArray = (storage: Pick<Storage, "getItem">, key: string) => {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

function applyTag(animal: AnimalIdentity, tag: string): AnimalIdentifier[] | undefined {
  const nextTag = tag.trim();
  const identifiers = [...(animal.identifiers ?? [])];
  const activeIndex = identifiers.findIndex((item) => item.state === "active");
  if (!nextTag) return identifiers.length ? identifiers : animal.identifiers;
  if (activeIndex >= 0) identifiers[activeIndex] = { ...identifiers[activeIndex], value: nextTag };
  else identifiers.push({ id: crypto.randomUUID(), type: "farm-ear-tag", value: nextTag, color: null, issuingContext: null, state: "active", effectiveFrom: null, effectiveTo: null });
  return identifiers;
}

function persistAnimals(animals: AnimalIdentity[], storage: Pick<Storage, "getItem" | "setItem">) {
  saveAnimalRecords(animals, storage);
  return animals;
}

export function inspectAnimalDependencies(
  animalId: string,
  storage: Pick<Storage, "getItem"> = livestockStorage,
  linkedDocuments: LinkedAnimalDocument[] = [],
): AnimalDependency[] {
  const dependencies: AnimalDependency[] = [];
  for (const item of parsedArray(storage, LIVESTOCK_HISTORY_KEY) as Array<{ id?: string; animalId?: string; kind?: string; detail?: string }>) {
    if (item.animalId === animalId) dependencies.push({ kind: "History", id: String(item.id ?? animalId), label: item.detail || item.kind || "Animal history" });
  }
  for (const item of parsedArray(storage, LIVESTOCK_HEALTH_KEY) as Array<{ id?: string; target?: { ids?: string[] }; kind?: string }>) {
    if (item.target?.ids?.includes(animalId)) dependencies.push({ kind: "Health", id: String(item.id ?? animalId), label: item.kind || "Health record" });
  }
  for (const item of parsedArray(storage, LIVESTOCK_BREEDING_KEY) as Array<{ id?: string; parentAnimalIds?: string[]; animalIds?: string[] }>) {
    if (item.parentAnimalIds?.includes(animalId) || item.animalIds?.includes(animalId)) dependencies.push({ kind: "Breeding", id: String(item.id ?? animalId), label: "Breeding record" });
  }
  for (const item of parsedArray(storage, LIVESTOCK_OFFSPRING_KEY) as Array<{ id?: string; animalIds?: string[] }>) {
    if (item.animalIds?.includes(animalId)) dependencies.push({ kind: "Offspring", id: String(item.id ?? animalId), label: "Offspring generation" });
  }
  for (const item of parsedArray(storage, LIVESTOCK_MOVEMENTS_KEY) as Array<{ id?: string; subjectId?: string; kind?: string }>) {
    if (item.subjectId === animalId) dependencies.push({ kind: "Movement", id: String(item.id ?? animalId), label: item.kind || "Movement record" });
  }
  for (const item of listTasks({})) {
    if (item.source === "livestock" && item.sourceRecordId === animalId) dependencies.push({ kind: "Task", id: item.id, label: item.title || "Linked task" });
  }
  for (const item of allEvents()) {
    if (item.source === "livestock" && item.sourceRecordId === animalId) dependencies.push({ kind: "Calendar", id: item.id, label: item.title || "Linked event" });
  }
  for (const item of linkedDocuments) {
    dependencies.push({ kind: "Document", id: item.id, label: item.fileName || "Linked document" });
  }
  return dependencies;
}

export async function listLinkedAnimalDocuments(animalId: string): Promise<LinkedAnimalDocument[]> {
  const items = await localApiRequest<SharedDocument[]>(`/api/documents?owner=${encodeURIComponent("livestock")}&record_id=${encodeURIComponent(animalId)}`);
  return Array.isArray(items) ? items.map((item) => ({ id: item.id, fileName: item.fileName })) : [];
}

export function visibleAnimalDependencies(dependencies: AnimalDependency[], canViewHealth: boolean): AnimalDependency[] {
  if (canViewHealth) return dependencies;
  const health = dependencies.filter((item) => item.kind === "Health");
  const visible = dependencies.filter((item) => item.kind !== "Health");
  if (health.length) visible.push({ kind: "Health records", id: "health-records", label: health.length === 1 ? "Health records" : `Health records (${health.length})` });
  return visible;
}

export function updateIndividualAnimal(
  animalId: string,
  input: AnimalEditInput,
  existing: AnimalIdentity[] = loadAnimalRecords(),
  account: UserAccount | null = loadSessionAccount(),
  storage: Pick<Storage, "getItem" | "setItem"> = livestockStorage,
): AnimalMutationResult {
  const denied = manageDenied(account); if (denied) return { ok: false, error: denied };
  const current = existing.find((animal) => animal.id === animalId);
  if (!current) return { ok: false, error: "That animal record was not found." };
  const name = input.name.trim();
  if (!name) return { ok: false, error: "An animal name or working label is required." };
  if (!speciesDefinition(input.speciesId)) return { ok: false, error: "Choose an enabled livestock species." };
  const tag = input.tag.trim();
  const identifiers = applyTag(current, tag);
  if (tag && identifiers?.some((identifier) => identifier.state === "active" && existing.some((animal) => animal.id !== animalId && (animal.tag.trim().toLowerCase() === tag.toLowerCase() || (animal.identifiers ?? []).some((other) => other.state === "active" && other.value.trim().toLowerCase() === tag.toLowerCase()))))) {
    return { ok: false, error: "An active identifier with this value already exists." };
  }
  const speciesChanged = current.speciesId !== input.speciesId;
  const breedStillValid = !speciesChanged && current.breedId && breedDefinition(current.breedId)?.speciesId === input.speciesId;
  const lifecycleStatus = input.lifecycleStatus && lifecycleStatuses.has(input.lifecycleStatus) ? input.lifecycleStatus : animalLifecycleStatus(current);
  const updated: AnimalIdentity = {
    ...current,
    name,
    speciesId: input.speciesId,
    breedId: breedStillValid ? current.breedId : speciesChanged ? null : current.breedId,
    ...(speciesChanged ? { breedDetail: { kind: "unknown" as const, description: null }, legacySpeciesLabel: undefined, legacyBreedLabel: undefined } : {}),
    sex: input.sex.trim() || "Unknown",
    tag,
    identifiers,
    status: input.status === "Watch" ? "Watch" : input.status === "Healthy" ? "Healthy" : current.status,
    lifecycleStatus,
    archivedAt: lifecycleStatus === "archived" ? current.archivedAt || new Date().toISOString() : null,
    location: input.location?.trim() || current.location,
    ...(input.notes !== undefined ? { intakeNotes: input.notes.trim() || undefined } : {}),
  };
  persistAnimals(existing.map((animal) => animal.id === animalId ? updated : animal), storage);
  return { ok: true, value: updated };
}

export function setAnimalLifecycleStatus(
  animalId: string,
  lifecycleStatus: AnimalLifecycleStatus,
  existing: AnimalIdentity[] = loadAnimalRecords(),
  account: UserAccount | null = loadSessionAccount(),
  storage: Pick<Storage, "getItem" | "setItem"> = livestockStorage,
): AnimalMutationResult {
  const denied = manageDenied(account); if (denied) return { ok: false, error: denied };
  if (!lifecycleStatuses.has(lifecycleStatus)) return { ok: false, error: "Choose a valid animal status." };
  const current = existing.find((animal) => animal.id === animalId);
  if (!current) return { ok: false, error: "That animal record was not found." };
  const updated: AnimalIdentity = { ...current, lifecycleStatus, archivedAt: lifecycleStatus === "archived" ? current.archivedAt || new Date().toISOString() : null };
  persistAnimals(existing.map((animal) => animal.id === animalId ? updated : animal), storage);
  return { ok: true, value: updated };
}

export function archiveAnimalRecord(
  animalId: string,
  existing: AnimalIdentity[] = loadAnimalRecords(),
  account: UserAccount | null = loadSessionAccount(),
  storage: Pick<Storage, "getItem" | "setItem"> = livestockStorage,
) {
  return setAnimalLifecycleStatus(animalId, "archived", existing, account, storage);
}

export function restoreAnimalRecord(
  animalId: string,
  existing: AnimalIdentity[] = loadAnimalRecords(),
  account: UserAccount | null = loadSessionAccount(),
  storage: Pick<Storage, "getItem" | "setItem"> = livestockStorage,
) {
  return setAnimalLifecycleStatus(animalId, "active", existing, account, storage);
}

export function removeAnimalRecord(
  animalId: string,
  confirmed: boolean,
  existing: AnimalIdentity[] = loadAnimalRecords(),
  account: UserAccount | null = loadSessionAccount(),
  storage: Pick<Storage, "getItem" | "setItem"> = livestockStorage,
  linkedDocuments: LinkedAnimalDocument[] = [],
): { ok: true; removedId: string } | { ok: false; error: string; dependencies?: AnimalDependency[] } {
  const denied = manageDenied(account); if (denied) return { ok: false, error: denied };
  if (!confirmed) return { ok: false, error: "Confirm permanent removal before deleting this animal record." };
  const current = existing.find((animal) => animal.id === animalId);
  if (!current) return { ok: false, error: "That animal record was not found." };
  const dependencies = inspectAnimalDependencies(animalId, storage, linkedDocuments);
  if (dependencies.length) return { ok: false, error: "Dependent records prevent permanent deletion. Archive this animal instead.", dependencies };
  persistAnimals(existing.filter((animal) => animal.id !== animalId), storage);
  return { ok: true, removedId: animalId };
}

export function enabledSpecies(
  storage: Pick<Storage, "getItem" | "setItem"> = globalThis.localStorage,
) {
  const configured = getCapabilityState("capability.enabled-species", storage).value;
  const ids = Array.isArray(configured) ? configured.filter((id): id is string => typeof id === "string") : [];
  return speciesCatalog.filter((species) => ids.includes(species.id));
}

export const animalSpeciesLabel = (animal: Pick<AnimalIdentity, "speciesId" | "legacySpeciesLabel">) =>
  speciesDefinition(animal.speciesId)?.label ?? animal.legacySpeciesLabel ?? "Species needs review";
export const animalBreedLabel = (animal: Pick<AnimalIdentity, "breedId" | "legacyBreedLabel">) =>
  breedDefinition(animal.breedId)?.label ?? animal.legacyBreedLabel ?? "Breed not recorded";
