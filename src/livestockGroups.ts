import type { ModuleRoutineMetadata } from "./moduleScheduleAdapters";
import {
  LIVESTOCK_COUNT_ADJUSTMENTS_KEY,
  LIVESTOCK_GROUPS_KEY,
  livestockStorage,
} from "./livestockStorage";
import { loadAnimalRecords, saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { breedDefinition, purposeIds, speciesDefinition } from "./livestockCatalog";

export type LivestockGroupType =
  | "herd" | "flock" | "breeding-group" | "production-group"
  | "treatment-cohort" | "quarantine-cohort";
export type LivestockGroupStatus = "active" | "treatment" | "quarantine" | "closed" | "merged";
export type CountAdjustmentKind =
  | "birth" | "hatch" | "acquisition" | "mortality" | "sale" | "removal"
  | "transfer-in" | "transfer-out" | "merge-in" | "merge-out"
  | "split-in" | "split-out" | "promotion"
  | "correction-in" | "correction-out";

export type GroupComposition = {
  speciesId: string;
  breedId: string | null;
  count: number;
};

export type BulkIdentifierRange = { prefix: string; start: number; end: number; suffix: string; padding: number; color: string | null; type: "farm-ear-tag" | "official-tag" | "rfid" | "tattoo" | "registration-number" | "other"; issuingContext: string | null; skippedNumbers: number[] };
export type BulkAcquisitionSnapshot = { acquisitionDate: string; origin: "purchased-farm" | "auction" | "rescue-transfer" | "other"; sourceSnapshot: string; breedState: "catalog" | "mixed" | "unknown" | "other"; localBreedDescription: string | null; birthSummary: string; identificationStage: "group-managed" | "provisional" | "fully-identified"; tagRange: BulkIdentifierRange | null; notes: string };
export type LivestockGroup = {
  schemaVersion: 1;
  id: string;
  name: string;
  groupType: LivestockGroupType;
  trackingMode: "group";
  composition: GroupComposition[];
  sexDistribution: { female: number; male: number; unknown: number };
  ageRange: { minimum: number | null; maximum: number | null; unit: "days" | "weeks" | "months" | "years" };
  hatchRange: { start: string; end: string } | null;
  purposeIds: string[];
  status: LivestockGroupStatus;
  source: string;
  location: string;
  currentLocationId?: string | null;
  housingAssetIds?: string[];
  careRoutines: ModuleRoutineMetadata[];
  bulkAcquisition?: BulkAcquisitionSnapshot;
  createdAt: string;
  updatedAt: string;
};

export type CountAdjustment = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  groupId: string;
  kind: CountAdjustmentKind;
  delta: number;
  speciesId: string;
  breedId: string | null;
  relatedGroupId: string | null;
  relatedAnimalId: string | null;
  occurredAt: string;
  recordedAt: string;
  note: string;
};

type LivestockStore = Pick<Storage, "getItem" | "setItem">;
type Result<T> = { ok: true; value: T; replayed: boolean } | { ok: false; error: string };

const read = <T>(storage: Pick<Storage, "getItem">, key: string): T[] => {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value as T[] : [];
  } catch {
    return [];
  }
};
const write = (storage: Pick<Storage, "setItem">, key: string, value: unknown[]) =>
  storage.setItem(key, JSON.stringify(value));
const positive = new Set<CountAdjustmentKind>(["birth", "hatch", "acquisition", "transfer-in", "merge-in", "split-in", "correction-in"]);
const timestamp = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export const loadLivestockGroups = (storage: Pick<Storage, "getItem"> = livestockStorage) =>
  read<LivestockGroup>(storage, LIVESTOCK_GROUPS_KEY);
export const saveLivestockGroups = (groups: LivestockGroup[], storage: Pick<Storage, "setItem"> = livestockStorage) =>
  write(storage, LIVESTOCK_GROUPS_KEY, groups);
export const loadCountAdjustments = (storage: Pick<Storage, "getItem"> = livestockStorage) =>
  read<CountAdjustment>(storage, LIVESTOCK_COUNT_ADJUSTMENTS_KEY);

export function currentGroupCount(groupId: string, adjustments: CountAdjustment[]) {
  return adjustments.filter((item) => item.groupId === groupId).reduce((sum, item) => sum + item.delta, 0);
}

export function currentGroupComposition(groupId: string, adjustments: CountAdjustment[]) {
  const counts = new Map<string, GroupComposition>();
  adjustments.filter((item) => item.groupId === groupId).forEach((item) => {
    const key = item.speciesId + ":" + (item.breedId ?? "");
    const existing = counts.get(key);
    counts.set(key, {
      speciesId: item.speciesId,
      breedId: item.breedId,
      count: (existing?.count ?? 0) + item.delta,
    });
  });
  return [...counts.values()].filter((item) => item.count > 0);
}

function validateComposition(composition: GroupComposition[], allowEmpty = false) {
  if (!composition.length && !allowEmpty) return "Add at least one species composition.";
  const seen = new Set<string>();
  for (const item of composition) {
    if (!speciesDefinition(item.speciesId)) return "Every group species must use a catalog ID.";
    if (item.breedId && breedDefinition(item.breedId)?.speciesId !== item.speciesId) return "A breed does not belong to its selected species.";
    if (!Number.isInteger(item.count) || item.count < 0 || (!allowEmpty && item.count === 0)) return "Group counts must be positive whole numbers.";
    const key = item.speciesId + ":" + (item.breedId ?? "");
    if (seen.has(key)) return "Combine duplicate species and breed composition entries.";
    seen.add(key);
  }
  return "";
}

function adjustment(
  operationId: string,
  suffix: string,
  groupId: string,
  kind: CountAdjustmentKind,
  quantity: number,
  speciesId: string,
  breedId: string | null,
  occurredAt: string,
  note: string,
  relatedGroupId: string | null = null,
  relatedAnimalId: string | null = null,
): CountAdjustment {
  const direction = positive.has(kind) ? 1 : -1;
  return {
    schemaVersion: 1,
    id: operationId + ":" + suffix,
    operationId,
    groupId,
    kind,
    delta: direction * quantity,
    speciesId,
    breedId,
    relatedGroupId,
    relatedAnimalId,
    occurredAt,
    recordedAt: timestamp(),
    note,
  };
}

export function createLivestockGroup(
  input: Omit<LivestockGroup, "schemaVersion" | "id" | "trackingMode" | "createdAt" | "updatedAt">,
  options: { operationId: string; groupId?: string; occurredAt?: string },
  storage: LivestockStore = livestockStorage,
): Result<LivestockGroup> {
  const groups = loadLivestockGroups(storage);
  const priorEntry = loadCountAdjustments(storage).find((item) => item.operationId === options.operationId);
  if (priorEntry) {
    const existing = groups.find((item) => item.id === priorEntry.groupId);
    return existing
      ? { ok: true, value: existing, replayed: true }
      : { ok: false, error: "The replayed operation references a missing group." };
  }
  if (!input.name.trim()) return { ok: false, error: "Group name is required." };
  const invalid = validateComposition(input.composition);
  if (invalid) return { ok: false, error: invalid };
  const count = input.composition.reduce((sum, item) => sum + item.count, 0);
  const sexValues = [input.sexDistribution.female, input.sexDistribution.male, input.sexDistribution.unknown];
  if (sexValues.some((value) => !Number.isInteger(value) || value < 0)) return { ok: false, error: "Sex distribution counts must be non-negative whole numbers." };
  const sexCount = sexValues.reduce((sum, value) => sum + value, 0);
  if (sexCount !== count) return { ok: false, error: "Sex distribution must equal the group count." };
  const { minimum, maximum } = input.ageRange;
  if ((minimum !== null && (!Number.isFinite(minimum) || minimum < 0)) || (maximum !== null && (!Number.isFinite(maximum) || maximum < 0))) {
    return { ok: false, error: "Age range values must be non-negative numbers." };
  }
  if (minimum !== null && maximum !== null && minimum > maximum) return { ok: false, error: "Youngest age cannot exceed oldest age." };
  if (input.hatchRange?.start && input.hatchRange.end && input.hatchRange.start > input.hatchRange.end) return { ok: false, error: "Hatch range start cannot follow its end." };
  const now = timestamp();
  const group: LivestockGroup = {
    ...input,
    schemaVersion: 1,
    id: options.groupId ?? options.operationId,
    name: input.name.trim(),
    trackingMode: "group",
    purposeIds: input.purposeIds.filter((id) => purposeIds.includes(id)),
    createdAt: now,
    updatedAt: now,
  };
  const occurredAt = options.occurredAt ?? now;
  const entries = input.composition.map((item, index) =>
    adjustment(options.operationId, "opening-" + index, group.id, "acquisition", item.count, item.speciesId, item.breedId, occurredAt, "Opening group count"),
  );
  write(storage, LIVESTOCK_GROUPS_KEY, [...groups, group]);
  write(storage, LIVESTOCK_COUNT_ADJUSTMENTS_KEY, [...loadCountAdjustments(storage), ...entries]);
  return { ok: true, value: group, replayed: false };
}

export function adjustLivestockCount(
  input: {
    operationId: string;
    groupId: string;
    kind: Exclude<CountAdjustmentKind, "transfer-in" | "transfer-out" | "merge-in" | "merge-out" | "split-in" | "split-out" | "promotion">;
    quantity: number;
    speciesId: string;
    breedId?: string | null;
    occurredAt?: string;
    note?: string;
  },
  storage: LivestockStore = livestockStorage,
): Result<CountAdjustment[]> {
  const adjustments = loadCountAdjustments(storage);
  const prior = adjustments.filter((item) => item.operationId === input.operationId);
  if (prior.length) return { ok: true, value: prior, replayed: true };
  const group = loadLivestockGroups(storage).find((item) => item.id === input.groupId);
  if (!group) return { ok: false, error: "Group not found." };
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) return { ok: false, error: "Quantity must be a positive whole number." };
  if (!speciesDefinition(input.speciesId)) return { ok: false, error: "Choose a catalog species." };
  const entry = adjustment(input.operationId, "count", group.id, input.kind, input.quantity, input.speciesId, input.breedId ?? null, input.occurredAt ?? timestamp(), input.note?.trim() ?? "");
  if (entry.delta < 0 && currentGroupCount(group.id, adjustments) < input.quantity) return { ok: false, error: "Adjustment would make the group count negative." };
  write(storage, LIVESTOCK_COUNT_ADJUSTMENTS_KEY, [...adjustments, entry]);
  return { ok: true, value: [entry], replayed: false };
}

export function correctLivestockCount(
  input: { operationId: string; groupId: string; delta: number; speciesId: string; breedId?: string | null; occurredAt?: string; note: string },
  storage: LivestockStore = livestockStorage,
): Result<CountAdjustment[]> {
  const adjustments = loadCountAdjustments(storage);
  const prior = adjustments.filter((item) => item.operationId === input.operationId);
  if (prior.length) return { ok: true, value: prior, replayed: true };
  const group = loadLivestockGroups(storage).find((item) => item.id === input.groupId);
  if (!group) return { ok: false, error: "Group not found." };
  if (!Number.isInteger(input.delta) || input.delta === 0) return { ok: false, error: "Correction delta must be a non-zero whole number." };
  if (!speciesDefinition(input.speciesId)) return { ok: false, error: "Choose a catalog species." };
  if (input.delta < 0 && currentGroupCount(group.id, adjustments) < Math.abs(input.delta)) return { ok: false, error: "Correction would make the group count negative." };
  const kind: CountAdjustmentKind = input.delta > 0 ? "correction-in" : "correction-out";
  const entry = adjustment(input.operationId, "correction", group.id, kind, Math.abs(input.delta), input.speciesId, input.breedId ?? null, input.occurredAt ?? timestamp(), input.note);
  write(storage, LIVESTOCK_COUNT_ADJUSTMENTS_KEY, [...adjustments, entry]);
  return { ok: true, value: [entry], replayed: false };
}

type MoveKind = "transfer" | "merge" | "split";
export function moveLivestockCount(
  input: {
    operationId: string;
    fromGroupId: string;
    toGroupId: string;
    quantity: number;
    speciesId: string;
    breedId?: string | null;
    kind: MoveKind;
    occurredAt?: string;
    note?: string;
  },
  storage: LivestockStore = livestockStorage,
): Result<CountAdjustment[]> {
  const adjustments = loadCountAdjustments(storage);
  const prior = adjustments.filter((item) => item.operationId === input.operationId);
  if (prior.length) return { ok: true, value: prior, replayed: true };
  if (input.fromGroupId === input.toGroupId) return { ok: false, error: "Source and destination groups must differ." };
  const groups = loadLivestockGroups(storage);
  const source = groups.find((item) => item.id === input.fromGroupId);
  const target = groups.find((item) => item.id === input.toGroupId);
  if (!source || !target) return { ok: false, error: "Source and destination groups are required." };
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) return { ok: false, error: "Quantity must be a positive whole number." };
  const sourceComposition = currentGroupComposition(source.id, adjustments);
  const available = sourceComposition
    .find((item) => item.speciesId === input.speciesId && item.breedId === (input.breedId ?? null))?.count ?? 0;
  if (input.kind !== "merge" && available < input.quantity) return { ok: false, error: "The source group does not contain that many matching animals." };
  const sourceTotal = currentGroupCount(source.id, adjustments);
  if (input.kind === "merge" && input.quantity !== sourceTotal) return { ok: false, error: "A merge must move the source group's full reconciled count." };
  const occurredAt = input.occurredAt ?? timestamp();
  const outKind = (input.kind + "-out") as CountAdjustmentKind;
  const inKind = (input.kind + "-in") as CountAdjustmentKind;
  const note = input.note?.trim() ?? "";
  const movedComposition = input.kind === "merge"
    ? sourceComposition
    : [{ speciesId: input.speciesId, breedId: input.breedId ?? null, count: input.quantity }];
  const entries = movedComposition.flatMap((item, index) => [
    adjustment(input.operationId, "out-" + index, source.id, outKind, item.count, item.speciesId, item.breedId, occurredAt, note, target.id),
    adjustment(input.operationId, "in-" + index, target.id, inKind, item.count, item.speciesId, item.breedId, occurredAt, note, source.id),
  ]);
  write(storage, LIVESTOCK_COUNT_ADJUSTMENTS_KEY, [...adjustments, ...entries]);
  if (input.kind === "merge" && currentGroupCount(source.id, [...adjustments, ...entries]) === 0) {
    write(storage, LIVESTOCK_GROUPS_KEY, groups.map((item) => item.id === source.id ? { ...item, status: "merged", updatedAt: timestamp() } : item));
  }
  return { ok: true, value: entries, replayed: false };
}

export function promoteGroupMember(
  input: {
    operationId: string;
    groupId: string;
    speciesId: string;
    breedId?: string | null;
    animal: Omit<AnimalIdentity, "schemaVersion" | "id" | "speciesId" | "breedId"> & { id?: string };
    occurredAt?: string;
    note?: string;
  },
  storage: LivestockStore = livestockStorage,
): Result<AnimalIdentity> {
  const adjustments = loadCountAdjustments(storage);
  const prior = adjustments.find((item) => item.operationId === input.operationId);
  const animals = loadAnimalRecords(storage);
  if (prior?.relatedAnimalId) {
    const existing = animals.find((item) => item.id === prior.relatedAnimalId);
    if (existing) return { ok: true, value: existing, replayed: true };
  }
  const group = loadLivestockGroups(storage).find((item) => item.id === input.groupId);
  if (!group) return { ok: false, error: "Group not found." };
  if (!input.animal.name.trim()) return { ok: false, error: "Individual name is required." };
  const available = currentGroupComposition(group.id, adjustments)
    .find((item) => item.speciesId === input.speciesId && item.breedId === (input.breedId ?? null))?.count ?? 0;
  if (available < 1) return { ok: false, error: "No matching group member is available to promote." };
  const animalId = input.animal.id ?? uuid();
  if (animals.some((item) => item.id === animalId)) return { ok: false, error: "Animal ID already exists." };
  const animal: AnimalIdentity = {
    ...input.animal,
    schemaVersion: 1,
    trackingMode: "individual",
    id: animalId,
    speciesId: input.speciesId,
    breedId: input.breedId ?? null,
    currentLocationId: input.animal.currentLocationId ?? group.currentLocationId ?? null,
    housingAssetIds: [...new Set(input.animal.housingAssetIds ?? group.housingAssetIds ?? [])],
  };
  const entry = adjustment(input.operationId, "promotion", group.id, "promotion", 1, input.speciesId, input.breedId ?? null, input.occurredAt ?? timestamp(), input.note?.trim() ?? "", null, animal.id);
  saveAnimalRecords([...animals, animal], storage);
  write(storage, LIVESTOCK_COUNT_ADJUSTMENTS_KEY, [...adjustments, entry]);
  return { ok: true, value: animal, replayed: false };
}

export function reconcileLivestock(
  groups: LivestockGroup[],
  adjustments: CountAdjustment[],
  animals: AnimalIdentity[],
) {
  const groupTotal = groups.reduce((sum, group) => sum + currentGroupCount(group.id, adjustments), 0);
  return {
    groupTotal,
    individualTotal: animals.length,
    total: groupTotal + animals.length,
    invalidGroups: groups
      .map((group) => ({ groupId: group.id, count: currentGroupCount(group.id, adjustments) }))
      .filter((item) => item.count < 0),
  };
}
