import { loadAnimalRecords, normalizeAnimalRecord, saveAnimalRecords, LEGACY_POULTRY_KEYS, type AnimalIdentity, type LivestockMigrationConflict } from "./livestockDomain";
import { createLivestockGroup, loadLivestockGroups } from "./livestockGroups";
import { livestockStorage } from "./livestockStorage";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import { repairTaskScheduleLinks } from "./taskScheduleSync";

type Store = Pick<Storage, "getItem" | "setItem">;
export const POULTRY_MIGRATION_VERSION = 1 as const;
export type PoultryMigrationResult = { migrationVersion: typeof POULTRY_MIGRATION_VERSION; migratedAnimals: number; migratedGroups: number; replayed: number; conflicts: LivestockMigrationConflict[]; sourcePreserved: true };
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const records = (storage: Pick<Storage, "getItem">, key: string) => {
  const raw = storage.getItem(key); if (raw === null) return [] as unknown[];
  try { const value = JSON.parse(raw); return Array.isArray(value) ? value : [Symbol.for("invalid")]; }
  catch { return [Symbol.for("invalid")]; }
};
const number = (...values: unknown[]) => values.find((value) => typeof value === "number" && Number.isInteger(value) && value > 0) as number | undefined;

function conflict(sourceKey: string, recordId: string, code: LivestockMigrationConflict["code"], message: string): LivestockMigrationConflict { return { sourceKey, recordId, code, message }; }

export function migrateLegacyPoultryRecords(storage: Store = livestockStorage): PoultryMigrationResult {
  const result: PoultryMigrationResult = { migrationVersion: POULTRY_MIGRATION_VERSION, migratedAnimals: 0, migratedGroups: 0, replayed: 0, conflicts: [], sourcePreserved: true };
  const animals = loadAnimalRecords(storage), byAnimalId = new Map(animals.map((item) => [item.id, item])), additions: AnimalIdentity[] = [];
  for (const sourceKey of LEGACY_POULTRY_KEYS.filter((key) => !key.endsWith("flocks.v1"))) records(storage, sourceKey).forEach((value, index) => {
    const recordId = value && typeof value === "object" && !Array.isArray(value) ? text((value as Record<string, unknown>).id) || `legacy-animal-${index + 1}` : `legacy-animal-${index + 1}`;
    const normalized = normalizeAnimalRecord(value, index, sourceKey);
    if (!normalized.animal) { result.conflicts.push(normalized.conflict!); return; }
    if (normalized.conflict) { result.conflicts.push(normalized.conflict); return; }
    const existing = byAnimalId.get(normalized.animal.id);
    if (existing) {
      if (existing.name === normalized.animal.name && existing.speciesId === normalized.animal.speciesId) { result.replayed += 1; synchronizeLivestockRecord(existing); }
      else result.conflicts.push(conflict(sourceKey, recordId, "duplicate-animal-id", "Animal ID already belongs to a different canonical record."));
      return;
    }
    additions.push(normalized.animal); byAnimalId.set(normalized.animal.id, normalized.animal); result.migratedAnimals += 1;
  });
  if (additions.length) saveAnimalRecords([...animals, ...additions], storage);
  additions.forEach(synchronizeLivestockRecord);

  const groups = loadLivestockGroups(storage), byGroupId = new Map(groups.map((item) => [item.id, item])), flockKey = LEGACY_POULTRY_KEYS.find((key) => key.endsWith("flocks.v1"))!;
  records(storage, flockKey).forEach((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) { result.conflicts.push(conflict(flockKey, `legacy-flock-${index + 1}`, "invalid-record", "The legacy flock entry is not an object.")); return; }
    const input = value as Record<string, unknown>, id = text(input.id) || `legacy-flock-${index + 1}`, name = text(input.name) || "Unnamed flock";
    const probe = normalizeAnimalRecord({ id, name, speciesId: input.speciesId, species: input.species, breedId: input.breedId, breed: input.breed }, index, flockKey);
    if (!probe.animal?.speciesId || probe.conflict) { result.conflicts.push(conflict(flockKey, id, probe.conflict?.code ?? "unknown-species", "Choose a specific catalog poultry species before migrating this flock.")); return; }
    const count = number(input.count, input.birdCount, input.quantity, input.total);
    if (!count) { result.conflicts.push(conflict(flockKey, id, "invalid-record", "Flock count must be a positive whole number.")); return; }
    const existing = byGroupId.get(id);
    if (existing) {
      if (existing.name === name && existing.composition.some((item) => item.speciesId === probe.animal!.speciesId)) { result.replayed += 1; synchronizeLivestockRecord(existing); }
      else result.conflicts.push(conflict(flockKey, id, "duplicate-group-id", "Flock ID already belongs to a different canonical group."));
      return;
    }
    const female = typeof input.femaleCount === "number" && input.femaleCount >= 0 ? Math.floor(input.femaleCount) : 0, male = typeof input.maleCount === "number" && input.maleCount >= 0 ? Math.floor(input.maleCount) : 0;
    const created = createLivestockGroup({ name, groupType: "flock", composition: [{ speciesId: probe.animal.speciesId, breedId: probe.animal.breedId, count }], sexDistribution: female + male <= count ? { female, male, unknown: count - female - male } : { female: 0, male: 0, unknown: count }, ageRange: { minimum: null, maximum: null, unit: "years" }, hatchRange: null, purposeIds: Array.isArray(input.purposeIds) ? input.purposeIds.filter((item): item is string => typeof item === "string") : [], status: input.status === "closed" ? "closed" : "active", source: `Legacy Poultry · ${flockKey}`, location: text(input.location) || "Unassigned", currentLocationId: text(input.currentLocationId) || null, housingAssetIds: Array.isArray(input.housingAssetIds) ? input.housingAssetIds.filter((item): item is string => typeof item === "string") : [], careRoutines: Array.isArray(input.careRoutines) ? input.careRoutines as never[] : [] }, { operationId: `migration:${flockKey}:${id}`, groupId: id, occurredAt: text(input.createdAt) || undefined }, storage);
    if (!created.ok) { result.conflicts.push(conflict(flockKey, id, "invalid-record", created.error)); return; }
    byGroupId.set(id, created.value); result.migratedGroups += 1; synchronizeLivestockRecord(created.value);
  });
  repairTaskScheduleLinks();
  return result;
}
