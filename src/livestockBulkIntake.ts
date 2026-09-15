import { loadAnimalRecords } from "./livestockDomain";
import type { LivestockCareRoutine } from "./livestockCareRoutines";
import { createLivestockGroup, loadLivestockGroups, saveLivestockGroups, type BulkAcquisitionSnapshot, type BulkIdentifierRange, type LivestockGroup, type LivestockGroupType } from "./livestockGroups";

type StorageLike = Pick<Storage, "getItem" | "setItem">;
type Result<T> = { ok: true; value: T; replayed: boolean } | { ok: false; error: string };
const date = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export type BulkAcquisitionInput = { operationId: string; groupId?: string; name: string; groupType: LivestockGroupType; speciesId: string; breedId: string | null; quantity: number; sexDistribution: { female: number; male: number; unknown: number }; ageRange: LivestockGroup["ageRange"]; hatchRange?: LivestockGroup["hatchRange"]; firstCare?: { title: string; dueDate: string }; purposeIds: string[]; status: LivestockGroup["status"]; location: string; acquisition: BulkAcquisitionSnapshot };

export function previewBulkIdentifierRange(range: BulkIdentifierRange, existingValues: Array<{ type: string; value: string; issuingContext: string | null; state: string }> = loadAnimalRecords().flatMap(animal => animal.identifiers ?? [])) {
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.end < range.start) return { ok: false as const, error: "Tag range start and end must be whole numbers in order." };
  if (!Number.isInteger(range.padding) || range.padding < 0 || range.padding > 12) return { ok: false as const, error: "Tag padding must be between zero and twelve." };
  if (range.end - range.start + 1 > 500) return { ok: false as const, error: "Preview no more than 500 identifiers at a time." };
  const skipped = new Set(range.skippedNumbers);
  if ([...skipped].some(value => !Number.isInteger(value) || value < range.start || value > range.end)) return { ok: false as const, error: "Skipped tag numbers must be inside the selected range." };
  const scope = range.issuingContext?.trim().toLowerCase() ?? "";
  const values = Array.from({ length: range.end - range.start + 1 }, (_, index) => range.start + index).filter(value => !skipped.has(value)).map(number => `${range.prefix}${String(number).padStart(range.padding, "0")}${range.suffix}`);
  const conflicts = values.filter(value => existingValues.some(identifier => identifier.state === "active" && identifier.type === range.type && identifier.value.trim().toLowerCase() === value.trim().toLowerCase() && (identifier.issuingContext?.trim().toLowerCase() ?? "") === scope));
  return { ok: true as const, values, conflicts, unassignedCount: values.length };
}

export function createBulkAcquisition(input: BulkAcquisitionInput, storage?: StorageLike): Result<LivestockGroup> {
  const acquisition = input.acquisition;
  if (!date(acquisition.acquisitionDate)) return { ok: false, error: "Acquisition date is required for a bulk acquisition." };
  if (!acquisition.sourceSnapshot.trim()) return { ok: false, error: "Record the farm, seller, auction, transfer, or other point of origin." };
  if (acquisition.breedState === "other" && !acquisition.localBreedDescription?.trim()) return { ok: false, error: "Describe the other or unlisted breed locally." };
  if (acquisition.tagRange) { const preview = previewBulkIdentifierRange(acquisition.tagRange, loadAnimalRecords(storage).flatMap(animal => animal.identifiers ?? [])); if (!preview.ok) return preview; if (preview.conflicts.length) return { ok: false, error: `The tag range conflicts with ${preview.conflicts.length} active identifier(s).` }; }
  if (input.firstCare && (!input.firstCare.title.trim() || !date(input.firstCare.dueDate))) return { ok: false, error: "Enter both a first care reminder and its date, or leave both blank." };
  if (input.hatchRange && (!date(input.hatchRange.start) || !date(input.hatchRange.end) || input.hatchRange.start > input.hatchRange.end)) return { ok: false, error: "Enter both hatch dates in chronological order, or leave both blank." };
  const careRoutines: LivestockCareRoutine[] = input.firstCare ? [{ id: `bulk-care:${input.operationId}`, kind: "inspection", title: input.firstCare.title.trim(), dueDate: input.firstCare.dueDate, description: "", time: "", recurrence: "none", intervalDays: null, recurrenceEndDate: null, recurrenceCount: null, reminderMinutes: null, assigneeIds: [], outputType: "actionable", visibility: "household", verificationRequired: false, enabled: true, deleted: false, lifecycleHistory: [{ id: `bulk-care-created:${input.operationId}`, action: "created", at: new Date().toISOString(), reason: "Care explicitly entered during group acquisition." }] }] : [];
  return createLivestockGroup({ name: input.name, groupType: input.groupType, composition: [{ speciesId: input.speciesId, breedId: input.breedId, count: input.quantity }], sexDistribution: input.sexDistribution, ageRange: input.ageRange, hatchRange: input.hatchRange ?? null, purposeIds: input.purposeIds, status: input.status, source: acquisition.sourceSnapshot.trim(), location: input.location.trim() || "Unassigned", careRoutines, bulkAcquisition: { ...acquisition, sourceSnapshot: acquisition.sourceSnapshot.trim(), localBreedDescription: acquisition.localBreedDescription?.trim() || null, notes: acquisition.notes.trim() } }, { operationId: input.operationId, groupId: input.groupId, occurredAt: `${acquisition.acquisitionDate}T12:00:00.000Z` }, storage);
}

export function bulkIdentificationQueue(group: LivestockGroup) { const intake = group.bulkAcquisition; if (!intake) return []; const items: string[] = []; if (!intake.tagRange) items.push("Needs tags or verified identifiers"); if (group.sexDistribution.unknown > 0) items.push("Needs sex confirmation"); if (intake.breedState === "unknown" || intake.breedState === "mixed" || intake.breedState === "other") items.push("Needs individual breed confirmation"); if (!intake.birthSummary.trim() || intake.birthSummary === "Unknown") items.push("Needs birth estimate"); items.push("Needs photo or distinguishing marks"); return items; }
export function markBulkIdentificationProgress(groupId: string, storage?: StorageLike) { const groups = loadLivestockGroups(storage); const current = groups.find(group => group.id === groupId); if (!current?.bulkAcquisition || current.bulkAcquisition.identificationStage !== "group-managed") return current ?? null; const next = { ...current, bulkAcquisition: { ...current.bulkAcquisition, identificationStage: "provisional" as const }, updatedAt: new Date().toISOString() }; saveLivestockGroups(groups.map(group => group.id === groupId ? next : group), storage); return next; }
