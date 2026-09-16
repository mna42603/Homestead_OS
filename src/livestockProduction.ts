import { assertDateOnly } from "./canonicalValues";
import { synchronizeSourceRoutine } from "./sourceSynchronization";
import { policyPermissionFor } from "./authorizationPolicy";
import { livestockAuthorityStorage } from "./livestockStorage";
import { activeFarmContextId } from "./contextModel";
import { listIdentityParticipants } from "./identityModel";
import { getCapabilityState } from "./settingsRegistry";
import type { UserAccount } from "./userAccounts";
import {
  adjustLivestockCount,
  correctLivestockCount,
  currentGroupCount,
  loadCountAdjustments,
  loadLivestockGroups,
} from "./livestockGroups";
import { loadIncubationBatches } from "./livestockBreeding";
import { loadAssets } from "./assetStorage";
import {
  LIVESTOCK_PRODUCTION_CORRECTIONS_KEY,
  LIVESTOCK_PRODUCTION_KEY,
  livestockStorage,
} from "./livestockStorage";

type Store = Pick<Storage, "getItem" | "setItem">;
type EggQuantities = {
  clean: number;
  dirty: number;
  cracked: number;
  damaged: number;
  retained: number;
  sold: number;
  householdUsed: number;
  discarded: number;
};
type ProductionBase = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  date: string;
  recordedByAccountId: string;
  recordedAt: string;
};
type GeneratedBaseKeys = "schemaVersion" | "id" | "recordedByAccountId" | "recordedAt";
export type EggProductionEntry = ProductionBase & {
  type: "egg";
  flockGroupId: string;
  housingId: string;
  collectorParticipantId: string | null;
  totalCollected: number;
  quantities: EggQuantities;
  grade: string;
  size: string;
  notes: string;
  incubationBatchId: string | null;
  flockCountAtCollection: number | null;
};
export type MeatProductionEntry = ProductionBase & {
  type: "meat";
  cohortGroupId: string;
  event: "start" | "weight" | "feed" | "mortality" | "processing" | "outcome";
  startCount: number | null;
  currentCountSnapshot: number;
  weight: null | { sampleCount: number; totalWeight: number; unit: "lb" | "kg" };
  feed: null | { quantity: number; unit: "lb" | "kg"; expenseId: string | null };
  mortality: null | { quantity: number; speciesId: string; breedId: string | null; reason: string };
  targetProcessingDate: string;
  outcome: string;
  inventoryReferenceIds: string[];
  notes: string;
};
export type LivestockProductionEntry = EggProductionEntry | MeatProductionEntry;
export type ProductionCorrection = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  targetEntryId: string;
  replacement: LivestockProductionEntry;
  reason: string;
  correctedByAccountId: string;
  correctedAt: string;
};
type Result<T> = { ok: true; value: T; replayed: boolean } | { ok: false; error: string };

const stamp = () => new Date().toISOString();
const read = <T>(storage: Pick<Storage, "getItem">, key: string) => {
  try {
    const value = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value as T[] : [];
  } catch { return []; }
};
const write = (storage: Pick<Storage, "setItem">, key: string, values: unknown[]) => storage.setItem(key, JSON.stringify(values));
export const loadProductionEntries = (storage: Pick<Storage, "getItem"> = livestockStorage) => read<LivestockProductionEntry>(storage, LIVESTOCK_PRODUCTION_KEY);
export const loadProductionCorrections = (storage: Pick<Storage, "getItem"> = livestockStorage) => read<ProductionCorrection>(storage, LIVESTOCK_PRODUCTION_CORRECTIONS_KEY);

export function livestockProductionPermission(account: UserAccount | null, action: "view" | "manage", storage: Store = localStorage) {
  if (!account?.active) return false;
  const level = policyPermissionFor(account, "livestock", livestockAuthorityStorage(storage));
  return ["owner", "parent"].includes(account.role)
    ? action === "view" ? level !== "none" : level === "participate" || level === "manage"
    : action === "view" ? level === "view" || level === "participate" || level === "manage" : level === "participate" || level === "manage";
}
const requirePermission = (account: UserAccount | null, action: "view" | "manage", storage: Store) => {
  if (!livestockProductionPermission(account, action, storage)) throw new Error("Livestock production permission is required.");
};
export function productionPurposeEnabled(purpose: "eggs" | "meat", storage: Store = localStorage) {
  const state = getCapabilityState("capability.production-purposes", livestockAuthorityStorage(storage));
  return state.enabled && Array.isArray(state.value) && state.value.includes(purpose);
}
const whole = (value: number) => Number.isInteger(value) && value >= 0;
function validateEgg(input: Omit<EggProductionEntry, GeneratedBaseKeys | "flockCountAtCollection">, storage: Store) {
  if (!input.date || !Number.isInteger(input.totalCollected) || input.totalCollected < 0) return "Date and non-negative total are required.";
  if (Object.values(input.quantities).some((value) => !whole(value))) return "Egg quantities must be non-negative whole numbers.";
  const quality = input.quantities.clean + input.quantities.dirty + input.quantities.cracked + input.quantities.damaged;
  const disposition = input.quantities.retained + input.quantities.sold + input.quantities.householdUsed + input.quantities.discarded;
  if (quality !== input.totalCollected || disposition !== input.totalCollected) return "Quality and disposition quantities must each equal total collected.";
  if (!loadLivestockGroups(storage).some((group) => group.id === input.flockGroupId)) return "Flock group not found.";
  const sharedStore = storage === livestockStorage ? globalThis.localStorage : storage;
  if (!input.housingId || !loadAssets(sharedStore).some((item) => item.id === input.housingId && !item.archivedAt && item.lifecycleStatus !== "retired")) return "Choose an available shared housing asset.";
  if (input.collectorParticipantId) {
    const participant = listIdentityParticipants(livestockAuthorityStorage(storage)).find((item) => item.id === input.collectorParticipantId);
    if (!participant || participant.status !== "active") return "Collector participant is unavailable.";
  }
  if (input.incubationBatchId && !loadIncubationBatches(storage).some((batch) => batch.id === input.incubationBatchId)) return "Incubation batch not found.";
  return "";
}

export function recordEggProduction(
  input: Omit<EggProductionEntry, GeneratedBaseKeys | "flockCountAtCollection"> & { id?: string },
  account: UserAccount | null,
  storage: Store = livestockStorage,
): Result<EggProductionEntry> {
  requirePermission(account, "manage", storage);
  if (!productionPurposeEnabled("eggs", storage)) return { ok: false, error: "Egg production is disabled in Livestock settings." };
  const entries = loadProductionEntries(storage);
  const existing = entries.find((item) => item.operationId === input.operationId);
  if (existing) return existing.type === "egg" ? { ok: true, value: existing, replayed: true } : { ok: false, error: "Operation ID already belongs to another production type." };
  const invalid = validateEgg(input, storage);
  if (invalid) return { ok: false, error: invalid };
  const count = currentGroupCount(input.flockGroupId, loadCountAdjustments(storage));
  const entry: EggProductionEntry = {
    ...input,
    schemaVersion: 1,
    id: input.id ?? "production:egg:" + input.operationId,
    flockCountAtCollection: count > 0 ? count : null,
    recordedByAccountId: account!.id,
    recordedAt: stamp(),
  };
  write(storage, LIVESTOCK_PRODUCTION_KEY, [...entries, entry]);
  return { ok: true, value: entry, replayed: false };
}

export function recordMeatProduction(
  input: Omit<MeatProductionEntry, GeneratedBaseKeys | "currentCountSnapshot"> & { id?: string },
  account: UserAccount | null,
  storage: Store = livestockStorage,
): Result<MeatProductionEntry> {
  requirePermission(account, "manage", storage);
  if (!productionPurposeEnabled("meat", storage)) return { ok: false, error: "Meat production is disabled in Livestock settings." };
  const entries = loadProductionEntries(storage);
  const existing = entries.find((item) => item.operationId === input.operationId);
  if (existing) return existing.type === "meat" ? { ok: true, value: existing, replayed: true } : { ok: false, error: "Operation ID already belongs to another production type." };
  const group = loadLivestockGroups(storage).find((item) => item.id === input.cohortGroupId);
  if (!group) return { ok: false, error: "Meat cohort not found." };
  try { if (input.targetProcessingDate || input.event === "processing") assertDateOnly(input.targetProcessingDate); }
  catch { return { ok: false, error: "Choose a valid target processing date." }; }

  if (input.weight && (!Number.isInteger(input.weight.sampleCount) || input.weight.sampleCount <= 0 || input.weight.totalWeight <= 0)) return { ok: false, error: "Weight sample and total must be positive." };
  if (input.feed && (input.feed.quantity <= 0 || !Number.isFinite(input.feed.quantity))) return { ok: false, error: "Feed quantity must be positive." };
  if (input.event === "mortality") {
    if (!input.mortality || !Number.isInteger(input.mortality.quantity) || input.mortality.quantity <= 0) return { ok: false, error: "Mortality quantity is required." };
    const adjusted = adjustLivestockCount({
      operationId: input.operationId + ":mortality",
      groupId: input.cohortGroupId,
      kind: "mortality",
      quantity: input.mortality.quantity,
      speciesId: input.mortality.speciesId,
      breedId: input.mortality.breedId,
      occurredAt: input.date + "T12:00:00.000Z",
      note: input.mortality.reason || input.notes,
    }, storage);
    if (!adjusted.ok) return adjusted;
  }
  const entry: MeatProductionEntry = {
    ...input,
    schemaVersion: 1,
    id: input.id ?? "production:meat:" + input.operationId,
    currentCountSnapshot: currentGroupCount(input.cohortGroupId, loadCountAdjustments(storage)),
    recordedByAccountId: account!.id,
    recordedAt: stamp(),
    inventoryReferenceIds: [...new Set(input.inventoryReferenceIds)],
  };
  write(storage, LIVESTOCK_PRODUCTION_KEY, [...entries, entry]);
  return { ok: true, value: entry, replayed: false };
}

export function effectiveProductionEntries(storage: Pick<Storage, "getItem"> = livestockStorage) {
  const replacements = new Map<string, LivestockProductionEntry>();
  loadProductionCorrections(storage).forEach((correction) => replacements.set(correction.targetEntryId, correction.replacement));
  return loadProductionEntries(storage).map((entry) => replacements.get(entry.id) ?? entry);
}

export function correctProductionEntry(
  input: { operationId: string; targetEntryId: string; replacement: LivestockProductionEntry; reason: string },
  account: UserAccount | null,
  storage: Store = livestockStorage,
): Result<ProductionCorrection> {
  requirePermission(account, "manage", storage);
  const corrections = loadProductionCorrections(storage);
  const replay = corrections.find((item) => item.operationId === input.operationId);
  if (replay) return { ok: true, value: replay, replayed: true };
  const current = effectiveProductionEntries(storage).find((item) => item.id === input.targetEntryId);
  if (!current || current.type !== input.replacement.type || input.replacement.id !== current.id) return { ok: false, error: "Correction target and replacement must preserve production identity and type." };
  if (!input.reason.trim()) return { ok: false, error: "Correction reason is required." };
  if (current.type === "egg" && input.replacement.type === "egg") {
    const invalid = validateEgg(input.replacement, storage);
    if (invalid) return { ok: false, error: invalid };
  }
  if (input.replacement.type === "meat") {
    try { if (input.replacement.targetProcessingDate || input.replacement.event === "processing") assertDateOnly(input.replacement.targetProcessingDate); }
    catch { return { ok: false, error: "Choose a valid target processing date." }; }
  }
  if (current.type === "meat" && input.replacement.type === "meat" && current.event === "mortality" && input.replacement.event === "mortality") {
    const before = current.mortality?.quantity ?? 0;
    const after = input.replacement.mortality?.quantity ?? 0;
    const delta = before - after;
    if (delta) {
      const mortality = input.replacement.mortality ?? current.mortality;
      if (!mortality) return { ok: false, error: "Mortality correction details are required." };
      const corrected = correctLivestockCount({
        operationId: input.operationId + ":count",
        groupId: current.cohortGroupId,
        delta,
        speciesId: mortality.speciesId,
        breedId: mortality.breedId,
        occurredAt: input.replacement.date + "T12:00:00.000Z",
        note: input.reason,
      }, storage);
      if (!corrected.ok) return corrected;
    }
  }
  const correction: ProductionCorrection = {
    schemaVersion: 1,
    id: "production-correction:" + input.operationId,
    operationId: input.operationId,
    targetEntryId: input.targetEntryId,
    replacement: { ...input.replacement, recordedAt: stamp(), recordedByAccountId: account!.id },
    reason: input.reason.trim(),
    correctedByAccountId: account!.id,
    correctedAt: stamp(),
  };
  write(storage, LIVESTOCK_PRODUCTION_CORRECTIONS_KEY, [...corrections, correction]);
  return { ok: true, value: correction, replayed: false };
}

const sumEggs = (entries: EggProductionEntry[]) => {
  const totalCollected = entries.reduce((sum, item) => sum + item.totalCollected, 0);
  const quantities = entries.reduce((totals, item) => {
    (Object.keys(totals) as Array<keyof EggQuantities>).forEach((key) => { totals[key] += item.quantities[key]; });
    return totals;
  }, { clean: 0, dirty: 0, cracked: 0, damaged: 0, retained: 0, sold: 0, householdUsed: 0, discarded: 0 });
  const possible = entries.reduce((sum, item) => sum + (item.flockCountAtCollection ?? 0), 0);
  return { totalCollected, quantities, layingRate: possible > 0 ? totalCollected / possible : null };
};
const season = (date: string) => date.slice(0, 4) + "-Q" + (Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1);
export function deriveEggProductionSummaries(entries: LivestockProductionEntry[], asOf: string, rollingDays = 7) {
  const eggs = entries.filter((item): item is EggProductionEntry => item.type === "egg");
  const cutoff = new Date(asOf + "T00:00:00.000Z"); cutoff.setUTCDate(cutoff.getUTCDate() - rollingDays + 1);
  const cutoffDate = cutoff.toISOString().slice(0, 10);
  const grouped = (key: (entry: EggProductionEntry) => string) => {
    const groups = new Map<string, EggProductionEntry[]>();
    eggs.forEach((entry) => {
      const id = key(entry);
      groups.set(id, [...(groups.get(id) ?? []), entry]);
    });
    return Object.fromEntries([...groups].map(([id, values]) => [id, sumEggs(values)]));
  };
  return {
    daily: grouped((item) => item.date),
    rolling: sumEggs(eggs.filter((item) => item.date >= cutoffDate && item.date <= asOf)),
    flock: grouped((item) => item.flockGroupId),
    seasonal: grouped((item) => season(item.date)),
  };
}

export function deriveMeatCohortSummary(groupId: string, entries: LivestockProductionEntry[], storage: Pick<Storage, "getItem"> = livestockStorage) {
  const meat = entries.filter((item): item is MeatProductionEntry => item.type === "meat" && item.cohortGroupId === groupId).sort((a, b) => a.date.localeCompare(b.date));
  const weights = meat.filter((item) => item.weight).map((item) => ({ date: item.date, average: item.weight!.totalWeight / item.weight!.sampleCount, unit: item.weight!.unit }));
  return {
    groupId,
    startCount: meat.find((item) => item.startCount !== null)?.startCount ?? null,
    currentCount: currentGroupCount(groupId, loadCountAdjustments(storage)),
    weights,
    feed: meat.filter((item) => item.feed).reduce((sum, item) => sum + item.feed!.quantity, 0),
    mortality: meat.filter((item) => item.mortality).reduce((sum, item) => sum + item.mortality!.quantity, 0),
    targetProcessingDate: meat.map((item) => item.targetProcessingDate).filter(Boolean).at(-1) ?? "",
    outcomes: meat.map((item) => item.outcome).filter(Boolean),
    inventoryReferenceIds: [...new Set(meat.flatMap((item) => item.inventoryReferenceIds))],
    farmContextId: activeFarmContextId(livestockAuthorityStorage(storage as Store)),
  };
}


/** One informational processing target per cohort, reconciled from immutable entries. */
export function synchronizeMeatProcessingTargets(storage: Store = livestockStorage) {
  const entries = effectiveProductionEntries(storage);
  return loadLivestockGroups(storage).flatMap(group => {
    const targets = entries.filter((entry): entry is MeatProductionEntry => entry.type === "meat" && entry.cohortGroupId === group.id && Boolean(entry.targetProcessingDate));
    const latest = targets.at(-1);
    if (!latest) return [];
    return [synchronizeSourceRoutine({
      source: "livestock", sourceRecordId: group.id, sourceRoutineId: "meat-processing-target",
      outputType: "informational", title: `Target processing: ${group.name}`,
      description: "Planned processing date from the cohort production record.",
      dueDate: latest.targetProcessingDate, category: "livestock",
      enabled: !["merged", "closed"].includes(group.status),
    })];
  });
}
