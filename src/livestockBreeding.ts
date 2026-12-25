import { loadAnimalRecords, saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import {
  createLivestockGroup,
  loadLivestockGroups,
  type LivestockGroup,
} from "./livestockGroups";
import { speciesDefinition } from "./livestockCatalog";
import {
  LIVESTOCK_BREEDING_KEY,
  LIVESTOCK_INCUBATION_KEY,
  LIVESTOCK_OFFSPRING_KEY,
  livestockStorage,
} from "./livestockStorage";
import { synchronizeSourceRoutine, type SourceSyncResult } from "./sourceSynchronization";
import { loadAssets } from "./assetStorage";

type Store = Pick<Storage, "getItem" | "setItem">;
export type BreedingLifecycle = "mammal-birth" | "poultry-hatch";
export type BreedingRecord = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  lifecycle: BreedingLifecycle;
  speciesId: string;
  breedingGroupId: string | null;
  parentAnimalIds: string[];
  parentGroupIds: string[];
  exposureDate: string;
  serviceDate: string;
  expectedWindow: { start: string; end: string; basisDate: string; durationDays: number; toleranceDays: number };
  actionableFollowUp: { enabled: boolean; title: string; assigneeIds: string[] };
  status: "planned" | "exposed" | "expecting" | "complete" | "cancelled";
  createdAt: string;
  updatedAt: string;
};
export type CandlingCheck = {
  operationId: string;
  date: string;
  fertileEggs: number;
  removedFailedEggs: number;
  notes: string;
};
export type IncubationBatch = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  breedingRecordId: string;
  eggsSet: number;
  setDate: string;
  candlingChecks: CandlingCheck[];
  removedFailedEggs: number;
  lockdownDate: string;
  hatchDates: string[];
  hatchedCount: number;
  status: "incubating" | "lockdown" | "hatching" | "complete" | "failed";
  incubatorRef: string | null;
  brooderRef: string | null;
  referenceIntegration: "placeholder-until-inventory-property" | "shared-assets-v1";
  appliedOperationIds: string[];
  createdAt: string;
  updatedAt: string;
};
export type OffspringGeneration = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  breedingRecordId: string;
  incubationBatchId: string | null;
  mode: "individuals" | "cohort";
  count: number;
  animalIds: string[];
  cohortId: string | null;
  createdAt: string;
};
type Result<T> = { ok: true; value: T; replayed: boolean; syncResults?: SourceSyncResult[] } | { ok: false; error: string };

const stamp = () => new Date().toISOString();
const read = <T>(storage: Pick<Storage, "getItem">, key: string) => {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value as T[] : [];
  } catch {
    return [];
  }
};
const write = (storage: Pick<Storage, "setItem">, key: string, values: unknown[]) => storage.setItem(key, JSON.stringify(values));
const addDays = (date: string, days: number) => {
  const value = new Date(date + "T00:00:00.000Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
export const loadBreedingRecords = (storage: Pick<Storage, "getItem"> = livestockStorage) => read<BreedingRecord>(storage, LIVESTOCK_BREEDING_KEY);
export const loadIncubationBatches = (storage: Pick<Storage, "getItem"> = livestockStorage) => read<IncubationBatch>(storage, LIVESTOCK_INCUBATION_KEY);
export const loadOffspringGenerations = (storage: Pick<Storage, "getItem"> = livestockStorage) => read<OffspringGeneration>(storage, LIVESTOCK_OFFSPRING_KEY);

export function calculateExpectedWindow(basisDate: string, durationDays: number, toleranceDays: number) {
  if (!basisDate) throw new Error("Enter the exposure / service date.");
  if (!Number.isInteger(durationDays) || durationDays <= 0) throw new Error("Enter the expected duration in days.");
  if (!Number.isInteger(toleranceDays) || toleranceDays < 0) throw new Error("Enter the window tolerance in days.");
  return {
    start: addDays(basisDate, durationDays - toleranceDays),
    end: addDays(basisDate, durationDays + toleranceDays),
    basisDate,
    durationDays,
    toleranceDays,
  };
}

export function breedingSourceRoutines(record: BreedingRecord) {
  const base = {
    source: "livestock" as const,
    sourceRecordId: record.id,
    enabled: record.status !== "complete" && record.status !== "cancelled",
    recurrence: "none" as const,
    category: "care",
    adapterVersion: "1",
  };
  return [
    {
      ...base,
      sourceRoutineId: "expected-window",
      sourceStageId: "expected-window",
      outputType: "informational" as const,
      title: record.lifecycle === "poultry-hatch" ? "Expected hatch window" : "Expected birth window",
      description: record.expectedWindow.start + " through " + record.expectedWindow.end,
      dueDate: record.expectedWindow.start,
      verificationRequired: false,
    },
    ...(record.actionableFollowUp.enabled ? [{
      ...base,
      sourceRoutineId: "expected-window-action",
      sourceStageId: "expected-window",
      outputType: "actionable" as const,
      title: record.actionableFollowUp.title || (record.lifecycle === "poultry-hatch" ? "Prepare for hatch" : "Prepare for birth"),
      description: "Preparation follow-up for the configured expected window.",
      dueDate: record.expectedWindow.start,
      defaultAssigneeIds: record.actionableFollowUp.assigneeIds,
      verificationRequired: true,
    }] : []),
  ];
}

export function createBreedingRecord(
  input: Omit<BreedingRecord, "schemaVersion" | "id" | "expectedWindow" | "createdAt" | "updatedAt"> & {
    id?: string;
    durationDays: number;
    toleranceDays: number;
  },
  storage: Store = livestockStorage,
  options: { synchronize?: boolean } = {},
): Result<BreedingRecord> {
  const records = loadBreedingRecords(storage);
  const existing = records.find((item) => item.operationId === input.operationId);
  if (existing) return { ok: true, value: existing, replayed: true, syncResults: [] };
  if (!speciesDefinition(input.speciesId)) return { ok: false, error: "Choose a catalog species." };
  const animals = loadAnimalRecords(storage);
  const animalIds = new Set(animals.map((item) => item.id));
  const groups = loadLivestockGroups(storage);
  const groupIds = new Set(groups.map((item) => item.id));
  if (input.parentAnimalIds.some((id) => !animalIds.has(id)) || input.parentGroupIds.some((id) => !groupIds.has(id))) return { ok: false, error: "A selected parent is unavailable." };
  if (input.breedingGroupId && !groupIds.has(input.breedingGroupId)) return { ok: false, error: "Breeding group not found." };
  if (!input.parentAnimalIds.length && !input.parentGroupIds.length && !input.breedingGroupId) return { ok: false, error: "Choose known parents or a parent herd/flock." };
  if (speciesDefinition(input.speciesId)!.poultry !== (input.lifecycle === "poultry-hatch")) return { ok: false, error: "Choose a lifecycle that matches the species." };
  if (input.parentAnimalIds.some(id => animals.find(animal => animal.id === id)?.speciesId !== input.speciesId)
    || [...input.parentGroupIds, ...(input.breedingGroupId ? [input.breedingGroupId] : [])].some(id => !groups.find(group => group.id === id)?.composition.some(item => item.speciesId === input.speciesId && item.count > 0))) {
    return { ok: false, error: "Parents must match the selected species." };
  }
  const basisDate = input.serviceDate || input.exposureDate;
  let expectedWindow: BreedingRecord["expectedWindow"];
  try { expectedWindow = calculateExpectedWindow(basisDate, input.durationDays, input.toleranceDays); }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
  const now = stamp();
  const record: BreedingRecord = {
    ...input,
    schemaVersion: 1,
    id: input.id ?? "breeding:" + input.operationId,
    parentAnimalIds: [...new Set(input.parentAnimalIds)],
    parentGroupIds: [...new Set(input.parentGroupIds)],
    expectedWindow,
    createdAt: now,
    updatedAt: now,
  };
  write(storage, LIVESTOCK_BREEDING_KEY, [...records, record]);
  const syncResults = options.synchronize === false ? [] : breedingSourceRoutines(record).map(synchronizeSourceRoutine);
  return { ok: true, value: record, replayed: false, syncResults };
}

export function recalculateBreedingWindow(
  breedingRecordId: string,
  durationDays: number,
  toleranceDays: number,
  storage: Store = livestockStorage,
  options: { synchronize?: boolean } = {},
): Result<BreedingRecord> {
  const records = loadBreedingRecords(storage);
  const current = records.find((item) => item.id === breedingRecordId);
  if (!current) return { ok: false, error: "Breeding record not found." };
  const expectedWindow = calculateExpectedWindow(current.serviceDate || current.exposureDate, durationDays, toleranceDays);
  const unchanged = JSON.stringify(expectedWindow) === JSON.stringify(current.expectedWindow);
  const next = unchanged ? current : { ...current, expectedWindow, updatedAt: stamp() };
  if (!unchanged) write(storage, LIVESTOCK_BREEDING_KEY, records.map((item) => item.id === current.id ? next : item));
  const syncResults = options.synchronize === false ? [] : breedingSourceRoutines(next).map(synchronizeSourceRoutine);
  return { ok: true, value: next, replayed: unchanged, syncResults };
}

export function createIncubationBatch(
  input: Omit<IncubationBatch, "schemaVersion" | "id" | "candlingChecks" | "removedFailedEggs" | "hatchDates" | "hatchedCount" | "status" | "referenceIntegration" | "appliedOperationIds" | "createdAt" | "updatedAt"> & { id?: string },
  storage: Store = livestockStorage,
): Result<IncubationBatch> {
  const batches = loadIncubationBatches(storage);
  const existing = batches.find((item) => item.operationId === input.operationId);
  if (existing) return { ok: true, value: existing, replayed: true };
  const breeding = loadBreedingRecords(storage).find((item) => item.id === input.breedingRecordId);
  if (!breeding || breeding.lifecycle !== "poultry-hatch") return { ok: false, error: "A poultry breeding record is required." };
  if (!Number.isInteger(input.eggsSet) || input.eggsSet <= 0) return { ok: false, error: "Eggs set must be a positive whole number." };
  const assets = loadAssets(storage === livestockStorage ? globalThis.localStorage : storage), assetIds = new Set(assets.filter((item) => !item.archivedAt && item.lifecycleStatus !== "retired").map((item) => item.id));
  if ([input.incubatorRef, input.brooderRef].some((id) => id && !assetIds.has(id))) return { ok: false, error: "Incubator and brooder references must use available shared asset IDs." };
  const now = stamp();
  const batch: IncubationBatch = {
    ...input,
    schemaVersion: 1,
    id: input.id ?? "incubation:" + input.operationId,
    candlingChecks: [],
    removedFailedEggs: 0,
    hatchDates: [],
    hatchedCount: 0,
    status: "incubating",
    referenceIntegration: "shared-assets-v1",
    appliedOperationIds: [input.operationId],
    createdAt: now,
    updatedAt: now,
  };
  write(storage, LIVESTOCK_INCUBATION_KEY, [...batches, batch]);
  return { ok: true, value: batch, replayed: false };
}

export function updateIncubationBatch(
  batchId: string,
  operation: { operationId: string } & (
    | { type: "candling"; date: string; fertileEggs: number; removedFailedEggs: number; notes: string }
    | { type: "lockdown"; date: string }
    | { type: "hatch"; date: string; hatchedCount: number; complete?: boolean }
  ),
  storage: Store = livestockStorage,
): Result<IncubationBatch> {
  const batches = loadIncubationBatches(storage);
  const batch = batches.find((item) => item.id === batchId);
  if (!batch) return { ok: false, error: "Incubation batch not found." };
  if (batch.appliedOperationIds.includes(operation.operationId)) return { ok: true, value: batch, replayed: true };
  let next: IncubationBatch;
  if (operation.type === "candling") {
    if ([operation.fertileEggs, operation.removedFailedEggs].some((value) => !Number.isInteger(value) || value < 0) || operation.fertileEggs + batch.removedFailedEggs + operation.removedFailedEggs > batch.eggsSet) return { ok: false, error: "Candling totals exceed eggs set." };
    next = { ...batch, candlingChecks: [...batch.candlingChecks, operation], removedFailedEggs: batch.removedFailedEggs + operation.removedFailedEggs };
  } else if (operation.type === "lockdown") {
    next = { ...batch, lockdownDate: operation.date, status: "lockdown" };
  } else {
    const generated = loadOffspringGenerations(storage)
      .filter((item) => item.incubationBatchId === batch.id)
      .reduce((sum, item) => sum + item.count, 0);
    if (!Number.isInteger(operation.hatchedCount) || operation.hatchedCount < generated || operation.hatchedCount + batch.removedFailedEggs > batch.eggsSet) return { ok: false, error: "Hatch total is below generated offspring or exceeds viable eggs." };
    next = { ...batch, hatchedCount: operation.hatchedCount, hatchDates: [...new Set([...batch.hatchDates, operation.date])], status: operation.complete ? "complete" : "hatching" };
  }
  next = { ...next, appliedOperationIds: [...next.appliedOperationIds, operation.operationId], updatedAt: stamp() };
  write(storage, LIVESTOCK_INCUBATION_KEY, batches.map((item) => item.id === batch.id ? next : item));
  return { ok: true, value: next, replayed: false };
}

export const hatchRate = (batch: IncubationBatch) => batch.eggsSet ? batch.hatchedCount / batch.eggsSet : 0;

export function createOffspring(
  input: {
    operationId: string;
    breedingRecordId: string;
    incubationBatchId?: string | null;
    mode: "individuals" | "cohort";
    count: number;
    name: string;
    speciesId: string;
    breedId?: string | null;
    purposeIds: string[];
    sex?: string;
    location?: string;
  },
  storage: Store = livestockStorage,
): Result<OffspringGeneration> {
  const generations = loadOffspringGenerations(storage);
  const existing = generations.find((item) => item.operationId === input.operationId);
  if (existing) return { ok: true, value: existing, replayed: true };
  const breeding = loadBreedingRecords(storage).find((item) => item.id === input.breedingRecordId);
  if (!breeding) return { ok: false, error: "Breeding record not found." };
  const incubationBatch = input.incubationBatchId
    ? loadIncubationBatches(storage).find((item) => item.id === input.incubationBatchId && item.breedingRecordId === breeding.id) ?? null
    : null;
  if (input.incubationBatchId && !incubationBatch) return { ok: false, error: "Incubation batch not found for this breeding record." };
  const alreadyGenerated = input.incubationBatchId
    ? generations.filter((item) => item.incubationBatchId === input.incubationBatchId).reduce((sum, item) => sum + item.count, 0)
    : 0;
  if (incubationBatch && input.count > incubationBatch.hatchedCount - alreadyGenerated) return { ok: false, error: "Offspring count exceeds the unrecorded remainder of the hatch." };
  if (!Number.isInteger(input.count) || input.count <= 0 || !input.name.trim() || !speciesDefinition(input.speciesId)) return { ok: false, error: "A name, positive count, and catalog species are required." };
  const createdAt = stamp();
  let animalIds: string[] = [];
  let cohortId: string | null = null;
  if (input.mode === "individuals") {
    const animals = loadAnimalRecords(storage);
    animalIds = Array.from({ length: input.count }, (_, index) => "animal:offspring:" + input.operationId + ":" + (index + 1));
    const offspring: AnimalIdentity[] = animalIds.map((id, index) => ({
      schemaVersion: 1,
      trackingMode: "individual",
      id,
      name: input.count === 1 ? input.name.trim() : input.name.trim() + " " + (index + 1),
      speciesId: input.speciesId,
      breedId: input.breedId ?? null,
      purposeIds: input.purposeIds,
      tag: "",
      age: "Newborn",
      sex: input.sex ?? "Unknown",
      location: input.location ?? "Unassigned",
      weight: "Not recorded",
      status: "Healthy",
      careRoutines: [],
    }));
    saveAnimalRecords([...animals, ...offspring], storage);
  } else {
    cohortId = "group:offspring:" + input.operationId;
    const group = createLivestockGroup({
      name: input.name.trim(),
      groupType: "production-group",
      composition: [{ speciesId: input.speciesId, breedId: input.breedId ?? null, count: input.count }],
      sexDistribution: { female: 0, male: 0, unknown: input.count },
      ageRange: { minimum: 0, maximum: 0, unit: "days" },
      hatchRange: incubationBatch?.hatchDates.length ? {
        start: incubationBatch.hatchDates.slice().sort()[0],
        end: incubationBatch.hatchDates.slice().sort().at(-1)!,
      } : null,
      purposeIds: input.purposeIds,
      status: "active",
      source: "Breeding record " + breeding.id,
      location: input.location ?? "Unassigned",
      careRoutines: [],
    }, { operationId: input.operationId + ":cohort", groupId: cohortId }, storage);
    if (!group.ok) return group;
  }
  const generation: OffspringGeneration = {
    schemaVersion: 1,
    id: "offspring:" + input.operationId,
    operationId: input.operationId,
    breedingRecordId: input.breedingRecordId,
    incubationBatchId: input.incubationBatchId ?? null,
    mode: input.mode,
    count: input.count,
    animalIds,
    cohortId,
    createdAt,
  };
  write(storage, LIVESTOCK_OFFSPRING_KEY, [...generations, generation]);
  return { ok: true, value: generation, replayed: false };
}
