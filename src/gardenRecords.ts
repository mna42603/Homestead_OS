import type { DateWindow, TimingOperation } from "./gardenTiming";
import type { PlantSpacingProfile } from "./agricultureConfig";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { activeFarmContextId } from "./contextModel";
import { agricultureRegistry } from "./agricultureConfig";
import type { CustomPlant, CustomPlantValues, PlantingSourceInput, PlantingSourceRevision, PlantingResultInput, PlantingResult } from "./plantLibraryTypes";

export const GARDEN_RECORDS_STORAGE_KEY = "hearthland.garden.records.v1";

export type PlacementScope = "whole-area" | "row" | "section" | "point" | "subdivision";
export type PlacementStatus = "planned" | "active" | "completed" | "moved" | "failed" | "removed";
export type PlacementRelationship = "primary" | "companion" | "interplant" | "succession" | "cover-crop";
export type GardenCoordinates = { latitude: number; longitude: number; accuracyMeters: number | null; source: "manual" | "device" | "map"; capturedAt: string };
export type GardenSpacingSnapshot = { profile: PlantSpacingProfile; display: string; authority: string; appliedAuthorities: string[]; warnings: string[]; catalogVersion: string; capturedAt: string; userEntered: string | null };

export type PlacementHistoryEntry = {
  id: string; at: string; action: "created" | "moved" | "split" | "merged" | "ended" | "corrected";
  fromAreaId: string | null; toAreaId: string | null; detail: string;
};

export type GardenPlacement = {
  plantNameSnapshot?: string; plantVersionSnapshot?: string;
  sourceHistory?: PlantingSourceRevision[]; results?: PlantingResult[];
  id: string; homesteadId: string; growingAreaId: string; cropPlanId: string | null;
  cropId: string; varietyId: string | null; quantity: number; spacing: string; spacingSnapshot?: GardenSpacingSnapshot;
  scope: PlacementScope; scopeLabel: string; coordinates: GardenCoordinates | null;
  plannedStartDate: string | null; plannedEndDate: string | null;
  actualStartDate: string | null; actualEndDate: string | null; status: PlacementStatus;
  relationship: PlacementRelationship; relatedPlacementIds: string[];
  history: PlacementHistoryEntry[]; createdAt: string; updatedAt: string; archivedAt: string | null;
};

export type SpecimenStatus = "planned" | "alive" | "dormant" | "damaged" | "failed" | "dead" | "removed" | "replaced" | "archived";
export type SpecimenStatusEntry = { id: string; at: string; from: SpecimenStatus | null; to: SpecimenStatus; detail: string };
export type SpecimenObservation = { id: string; kind: "observation" | "measurement" | "photo" | "document" | "treatment" | "harvest"; date: string; value: string; taskId: string | null; calendarEventId: string | null };
export type PerennialSpecimen = {
  id: string; homesteadId: string; tag: string; plantId: string; varietyId: string | null;
  rootstock: string; graft: string; source: string; pollinationGroup: string;
  acquisitionDate: string | null; plantingDate: string | null; growingAreaId: string; placementId: string | null;
  locationLabel: string; coordinates: GardenCoordinates | null; coordinateHistory: GardenCoordinates[];
  status: SpecimenStatus; predecessorSpecimenId: string | null; replacementSpecimenId: string | null;
  statusHistory: SpecimenStatusEntry[]; observations: SpecimenObservation[]; createdAt: string; updatedAt: string; archivedAt: string | null;
};

export type PlanStageId = TimingOperation["id"] | "prepare-area" | "germination-check" | "bed-release" | "sow-cover-crop" | "emergence-check" | "winter-survival" | "termination-readiness" | "terminate-cover-crop" | "termination-completion" | "termination-verification" | "prepare-following-crop";
export type GardenPlanStage = {
  id: string; stageId: PlanStageId; label: string; recommendedWindow: DateWindow | null;
  selectedDate: string | null; actualDate: string | null; enabled: boolean;
  outputType?: "actionable" | "informational";
  taskId: string | null; scheduleId: string | null; calendarEventId: string | null;
};
export type GardenPlanStatus = "draft" | "accepted" | "active" | "completed" | "declined" | "cancelled";
export type GardenRecalculationDecision = { id: string; at: string; reason: string; decision: "applied" | "cancelled"; changes: Array<{ stageId: PlanStageId; from: string | null; to: string | null }> };
export type CoverCropLifecycle = {
  componentIds: string[]; soilHealthGoals: string[]; predecessorPlanId: string | null; nextCropPlanId: string | null;
  winterState: "not-applicable" | "pending" | "active-growth" | "dormant" | "winter-killed" | "survived";
  emergenceCondition: string; terminationMethod: "winter-kill" | "mechanical" | "chemical" | "planting-green";
  nextCropStrategy: "open" | "preplant-interval" | "planting-green"; separationDays: number;
  terminationEffective: boolean | null; followingCropReady: boolean | null;
};
export type GardenPlan = {
  id: string; homesteadId: string; growingAreaId: string; cropId: string; varietyId: string | null;
  propagationMethodId: string; season: string; status: GardenPlanStatus; placementId: string | null; specimenIds: string[];
  trackIndividualSpecimens: boolean;
  placementScope: PlacementScope; placementLabel: string; placementCoordinates?: GardenCoordinates | null; quantity: number; spacing: string; spacingSnapshot?: GardenSpacingSnapshot;
  placementRelationship?: PlacementRelationship;
  recommendationSnapshot: Record<string, unknown>; recommendationRuleVersion: string; recommendationCatalogVersion: string;
  stages: GardenPlanStage[]; selectedAnchorStageId: PlanStageId | null; shiftDays: number;
  advisoryState: "supported" | "conditional" | "high-risk" | "unsuitable" | "unknown";
  warnings: string[]; alternatives: string[]; userProceedWithDates: boolean; manualOverrideStageIds: PlanStageId[];
  companionPlanIds: string[]; predecessorPlanId: string | null; acceptedAt: string | null;
  successionOccurrenceId?: string | null;
  coverCropLifecycle?: CoverCropLifecycle; recalculationHistory?: GardenRecalculationDecision[];
  createdAt: string; updatedAt: string;
};

export type GardenRiskObservation = {
  id: string; homesteadId: string; growingAreaId: string; cropPlanId: string | null; placementId: string | null; specimenId: string | null;
  observedOn: string; notes: string; symptomTags: string[]; riskId: string | null; identification: "observation" | "suspected" | "confirmed";
  identificationSource: string; photoDocumentIds: string[]; createdAt: string; updatedAt: string;
};
export type GardenMitigationSnapshot = {
  contentPackVersion: string; ruleVersion: string; inputSnapshot: Record<string, unknown>; missingInformation: string[];
  confidence: "low" | "medium" | "high"; evidenceSourceIds: string[]; regionalScope: string[]; explanation: string;
};
export type GardenMitigationPlan = {
  id: string; observationId: string; riskId: string; mitigationId: string; homesteadId: string; growingAreaId: string;
  cropPlanId: string | null; placementId: string | null; specimenId: string | null; practice: string; plannedDate: string;
  status: "draft" | "accepted" | "completed" | "cancelled"; snapshot: GardenMitigationSnapshot;
  taskId: string | null; scheduleId: string | null; calendarEventId: string | null; acceptedAt: string | null; completedAt: string | null;
  treatmentNotes: string; createdAt: string; updatedAt: string;
};

export type GardenRecordsDocument = { schemaVersion: 2; customPlants?: CustomPlant[]; placements: GardenPlacement[]; specimens: PerennialSpecimen[]; plans: GardenPlan[]; riskObservations: GardenRiskObservation[]; mitigationPlans: GardenMitigationPlan[] };
const empty = (): GardenRecordsDocument => ({ schemaVersion: 2, placements: [], specimens: [], plans: [], riskObservations: [], mitigationPlans: [] });
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const validDate = (value: string | null) => value === null || /^\d{4}-\d{2}-\d{2}$/.test(value);
const isCoordinates = (value: GardenCoordinates | null) => !value || (value.latitude >= -90 && value.latitude <= 90 && value.longitude >= -180 && value.longitude <= 180);

function write(document: GardenRecordsDocument, storage: Storage = localStorage) {
  if (storage === localStorage && productionDataPlatform.writeDocument("garden", GARDEN_RECORDS_STORAGE_KEY, "garden-records", document)) {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-garden-records-change"));
    return;
  }
  storage.setItem(GARDEN_RECORDS_STORAGE_KEY, JSON.stringify(document));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-garden-records-change"));
}
export function loadGardenRecords(storage: Storage = localStorage): GardenRecordsDocument {
  const authoritative = storage === localStorage ? productionDataPlatform.readDocument<GardenRecordsDocument>("garden", GARDEN_RECORDS_STORAGE_KEY) : null;
  if (authoritative && (!Array.isArray(authoritative.placements) || !Array.isArray(authoritative.specimens) || !Array.isArray(authoritative.plans))) throw new Error("Garden records could not be verified. Reload before making changes.");
  try {
    const parsed = authoritative ?? JSON.parse(storage.getItem(GARDEN_RECORDS_STORAGE_KEY) || "null") as Partial<GardenRecordsDocument> | null;
    if (!parsed || !Array.isArray(parsed.placements) || !Array.isArray(parsed.specimens) || !Array.isArray(parsed.plans)) return empty();
    return { schemaVersion: 2, ...(Array.isArray(parsed.customPlants) ? { customPlants: parsed.customPlants } : {}), placements: parsed.placements, specimens: parsed.specimens, plans: parsed.plans, riskObservations: Array.isArray(parsed.riskObservations) ? parsed.riskObservations : [], mitigationPlans: Array.isArray(parsed.mitigationPlans) ? parsed.mitigationPlans : [] };
  } catch { return empty(); }
}
export const listPlacements = (areaId?: string, storage: Storage = localStorage) => loadGardenRecords(storage).placements.filter((item) => !areaId || item.growingAreaId === areaId);
export const listSpecimens = (areaId?: string, storage: Storage = localStorage) => loadGardenRecords(storage).specimens.filter((item) => !areaId || item.growingAreaId === areaId);
export const listGardenPlans = (areaId?: string, storage: Storage = localStorage) => loadGardenRecords(storage).plans.filter((item) => !areaId || item.growingAreaId === areaId);
export const listGardenRiskObservations = (areaId?: string, storage: Storage = localStorage) => loadGardenRecords(storage).riskObservations.filter((item) => !areaId || item.growingAreaId === areaId);
export const listGardenMitigationPlans = (areaId?: string, storage: Storage = localStorage) => loadGardenRecords(storage).mitigationPlans.filter((item) => !areaId || item.growingAreaId === areaId);

export function saveCustomPlant(input: CustomPlantValues, existingId?: string, storage: Storage = localStorage) {
  const document = loadGardenRecords(storage), farm = activeFarmContextId();
  const prior = document.customPlants?.find((plant) => plant.id === existingId && plant.homesteadId === farm);
  if (existingId && !prior) throw new Error("Custom plant not found in this homestead.");
  const clean: CustomPlantValues = { name: input.name.trim(), scientificName: input.scientificName.trim(), variety: input.variety.trim(), lifecycle: input.lifecycle, growingNotes: input.growingNotes.trim(), ...(input.reference ? { reference: structuredClone(input.reference) } : {}) };
  if (!clean.name || clean.name.length > 120 || clean.growingNotes.length > 4000 || !["annual", "perennial", "unknown"].includes(clean.lifecycle)) throw new Error("Enter a plant name (up to 120 characters) and valid lifecycle; notes can contain up to 4,000 characters.");
  const stamp = now();
  const value: CustomPlant = { ...clean, id: prior?.id ?? `custom-plant:${uid()}`, homesteadId: farm, revision: (prior?.revision ?? 0) + 1, createdAt: prior?.createdAt ?? stamp, updatedAt: stamp, history: [...(prior?.history ?? []), { ...clean, revision: (prior?.revision ?? 0) + 1, at: stamp }] };
  write({ ...document, customPlants: [...(document.customPlants ?? []).filter((plant) => plant.id !== value.id), value] }, storage);
  return value;
}

function scopedPlacement(id: string, storage: Storage) {
  const value = listPlacements(undefined, storage).find((item) => item.id === id && item.homesteadId === activeFarmContextId());
  if (!value) throw new Error("Planting not found in this homestead.");
  return value;
}
const realDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

export function addPlantingSource(id: string, input: PlantingSourceInput, expectedRevision: number, storage: Storage = localStorage) {
  const current = scopedPlacement(id, storage), history = current.sourceHistory ?? [];
  if (history.length !== expectedRevision) throw new Error("The source changed. Reopen this planting before saving.");
  if (!input.supplierName.trim() || !input.reason.trim() || (input.acquiredOn && !realDate(input.acquiredOn))) throw new Error("Enter a supplier or source, a revision reason, and a valid acquisition date.");
  if (!["seed", "transplant", "bare-root", "cutting", "saved-seed", "other"].includes(input.sourceKind)) throw new Error("Choose a valid planting material.");
  const document = loadGardenRecords(storage);
  const known = document.placements.filter((p) => p.homesteadId === current.homesteadId).flatMap((p) => p.sourceHistory ?? []);
  if (input.supplierId && !known.some((source) => source.supplierId === input.supplierId)) throw new Error("Choose a supplier from this homestead or add a new source.");
  const plant = agricultureRegistry.cropById.get(current.cropId);
  const custom = document.customPlants?.find((p) => p.id === current.cropId && p.homesteadId === current.homesteadId);
  const value: PlantingSourceRevision = {
    ...input, supplierName: input.supplierName.trim(), variety: input.variety.trim(), lot: input.lot.trim(),
    supplierId: input.supplierId || known.find((s) => s.supplierName.toLocaleLowerCase() === input.supplierName.trim().toLocaleLowerCase())?.supplierId || `plant-source:${uid()}`,
    id: uid(), revision: history.length + 1, recordedAt: now(),
    plantName: current.plantNameSnapshot ?? custom?.name ?? plant?.name ?? current.cropId,
    plantVersion: current.plantVersionSnapshot ?? (custom ? `custom:${custom.revision}` : agricultureRegistry.datasetVersion),
    plantedQuantity: current.quantity, growingAreaId: current.growingAreaId,
    plantingDate: current.actualStartDate ?? current.plannedStartDate,
  };
  return updatePlacement(id, (p, stamp) => ({ ...p, sourceHistory: [...history, value], updatedAt: stamp }), storage);
}

export function addPlantingResult(id: string, input: PlantingResultInput, expectedSourceId: string, storage: Storage = localStorage) {
  const current = scopedPlacement(id, storage), source = current.sourceHistory?.at(-1);
  if (!source || source.id !== expectedSourceId) throw new Error("Review the current planting source before recording results.");
  if (!realDate(input.date) || (source.plantingDate && input.date < source.plantingDate)) throw new Error("Use a valid result date on or after planting.");
  if (!["harvest", "germination", "issue"].includes(input.kind) || !["kg", "lb", "count"].includes(input.unit)) throw new Error("Choose a valid result and unit.");
  if (input.kind !== "issue" && (input.amount === null || !Number.isFinite(input.amount) || input.amount < 0)) throw new Error("Enter a nonnegative measured amount; zero records a measured failure.");
  if (input.kind === "germination" && (!Number.isInteger(input.attempted) || !input.attempted || input.attempted < 1 || !Number.isInteger(input.amount) || input.amount! > input.attempted)) throw new Error("Germinated seeds must be whole numbers between zero and the number tested.");
  if (input.kind === "harvest" && input.unit === "count" && !Number.isInteger(input.amount)) throw new Error("A counted harvest requires a whole number.");
  if (input.kind === "issue" && !input.notes.trim()) throw new Error("Describe the observed issue.");
  const value: PlantingResult = { ...input, amount: input.kind === "issue" ? null : input.amount, attempted: input.kind === "germination" ? input.attempted : null, unit: input.kind === "germination" ? "count" : input.unit, id: uid(), recordedAt: now(), sourceRevisionId: source.id };
  return updatePlacement(id, (p, stamp) => ({ ...p, results: [...(p.results ?? []), value], updatedAt: stamp }), storage);
}

export function voidPlantingResult(id: string, resultId: string, reason: string, storage: Storage = localStorage) {
  const current = scopedPlacement(id, storage);
  if (!reason.trim() || !current.results?.some((r) => r.id === resultId && !r.voidedAt)) throw new Error("Choose an active result and explain the correction.");
  return updatePlacement(id, (p, stamp) => ({ ...p, updatedAt: stamp, results: p.results?.map((r) => r.id === resultId ? { ...r, voidedAt: stamp, voidReason: reason.trim() } : r) }), storage);
}

export function saveGardenRiskObservation(input: Omit<GardenRiskObservation, "createdAt" | "updatedAt">, storage: Storage = localStorage) {
  if (!input.id || !input.growingAreaId || !validDate(input.observedOn) || !input.notes.trim()) throw new Error("An observation requires an area, date, and field notes.");
  if (input.identification === "confirmed" && (!input.riskId || !input.identificationSource.trim())) throw new Error("A confirmed identification requires a risk and identification source.");
  const document = loadGardenRecords(storage), prior = document.riskObservations.find((item) => item.id === input.id), stamp = now();
  const value: GardenRiskObservation = { ...input, createdAt: prior?.createdAt ?? stamp, updatedAt: stamp };
  write({ ...document, riskObservations: [...document.riskObservations.filter((item) => item.id !== value.id), value] }, storage);
  return value;
}

export function saveGardenMitigationPlan(input: GardenMitigationPlan, storage: Storage = localStorage) {
  if (!input.id || !input.observationId || !input.riskId || !input.mitigationId || !validDate(input.plannedDate)) throw new Error("A mitigation plan requires stable links and a valid local date.");
  const document = loadGardenRecords(storage), stamp = now(), prior = document.mitigationPlans.find((item) => item.id === input.id);
  const value = { ...input, createdAt: prior?.createdAt ?? input.createdAt ?? stamp, updatedAt: stamp };
  write({ ...document, mitigationPlans: [...document.mitigationPlans.filter((item) => item.id !== value.id), value] }, storage);
  return value;
}

export type PlacementInput = Omit<GardenPlacement, "id" | "history" | "createdAt" | "updatedAt" | "archivedAt"> & { id?: string };
export function createPlacement(input: PlacementInput, storage: Storage = localStorage) {
  if (!input.growingAreaId || !input.cropId || input.quantity < 1 || !validDate(input.plannedStartDate) || !validDate(input.plannedEndDate) || !isCoordinates(input.coordinates)) throw new Error("Placement requires a valid area, crop, quantity, dates, and coordinates.");
  const document = loadGardenRecords(storage), id = input.id ?? uid();
  const prior = document.placements.find((item) => item.id === id || (input.cropPlanId && item.cropPlanId === input.cropPlanId && item.relationship === input.relationship));
  if (prior) return prior;
  const stamp = now();
  const value: GardenPlacement = { ...input, id, history: [{ id: uid(), at: stamp, action: "created", fromAreaId: null, toAreaId: input.growingAreaId, detail: "Placement created." }], createdAt: stamp, updatedAt: stamp, archivedAt: null };
  write({ ...document, placements: [...document.placements, value] }, storage); return value;
}
function updatePlacement(id: string, mutate: (value: GardenPlacement, stamp: string) => GardenPlacement, storage: Storage) {
  const document = loadGardenRecords(storage), current = document.placements.find((item) => item.id === id);
  if (!current) throw new Error("Placement not found.");
  const stamp = now(), value = mutate(current, stamp);
  write({ ...document, placements: document.placements.map((item) => item.id === id ? value : item) }, storage); return value;
}
export function movePlacement(id: string, toAreaId: string, scope: PlacementScope, scopeLabel: string, storage: Storage = localStorage) {
  if (!toAreaId) throw new Error("Destination area is required.");
  return updatePlacement(id, (value, stamp) => ({ ...value, growingAreaId: toAreaId, scope, scopeLabel, status: value.status === "planned" ? "planned" : "moved", updatedAt: stamp, history: [...value.history, { id: uid(), at: stamp, action: "moved", fromAreaId: value.growingAreaId, toAreaId, detail: `Moved to ${scopeLabel || scope}.` }] }), storage);
}
export function endPlacement(id: string, status: Extract<PlacementStatus, "completed" | "failed" | "removed">, actualEndDate: string, storage: Storage = localStorage) {
  if (!validDate(actualEndDate)) throw new Error("A valid local end date is required.");
  return updatePlacement(id, (value, stamp) => ({ ...value, status, actualEndDate, updatedAt: stamp, history: [...value.history, { id: uid(), at: stamp, action: "ended", fromAreaId: value.growingAreaId, toAreaId: value.growingAreaId, detail: `${status} on ${actualEndDate}.` }] }), storage);
}
export function changePlannedPlacement(id: string, patch: Partial<Pick<GardenPlacement, "plannedStartDate" | "plannedEndDate" | "status">>, reason: string, storage: Storage = localStorage) {
  if (!reason.trim() || (patch.plannedStartDate && !validDate(patch.plannedStartDate)) || (patch.plannedEndDate && !validDate(patch.plannedEndDate))) throw new Error("A reason and valid planned dates are required.");
  return updatePlacement(id, (value, stamp) => {
    if (value.status !== "planned" || value.actualStartDate) throw new Error("Only unstarted placements can be replanned.");
    return { ...value, ...patch, updatedAt: stamp, history: [...value.history, { id: uid(), at: stamp, action: "corrected", fromAreaId: value.growingAreaId, toAreaId: value.growingAreaId, detail: reason.trim() }] };
  }, storage);
}
export function correctPlacement(id: string, patch: Partial<Pick<GardenPlacement, "quantity" | "spacing" | "spacingSnapshot" | "scopeLabel" | "actualStartDate" | "actualEndDate">>, reason: string, storage: Storage = localStorage) {
  if (!reason.trim()) throw new Error("A correction reason is required.");
  return updatePlacement(id, (value, stamp) => ({ ...value, ...patch, id: value.id, updatedAt: stamp, history: [...value.history, { id: uid(), at: stamp, action: "corrected", fromAreaId: value.growingAreaId, toAreaId: value.growingAreaId, detail: reason.trim() }] }), storage);
}
export function splitPlacement(id: string, quantities: number[], storage: Storage = localStorage) {
  if (listPlacements(undefined, storage).find((item) => item.id === id)?.sourceHistory?.length) throw new Error("Keep supplier trials separate: a planting with source history cannot be split.");
  if (quantities.length < 2 || quantities.some((value) => value < 1) || quantities.reduce((sum, value) => sum + value, 0) !== listPlacements(undefined, storage).find((item) => item.id === id)?.quantity) throw new Error("Split quantities must be positive and equal the original quantity.");
  const source = listPlacements(undefined, storage).find((item) => item.id === id)!;
  endPlacement(id, "completed", source.actualEndDate ?? source.plannedStartDate ?? now().slice(0, 10), storage);
  return quantities.map((quantity, index) => createPlacement({ id: undefined, homesteadId: source.homesteadId, growingAreaId: source.growingAreaId, cropPlanId: null, cropId: source.cropId, varietyId: source.varietyId, quantity, spacing: source.spacing, spacingSnapshot: source.spacingSnapshot, scope: source.scope, scopeLabel: `${source.scopeLabel || source.scope} ${index + 1}`, coordinates: source.coordinates, plannedStartDate: source.plannedStartDate, plannedEndDate: source.plannedEndDate, actualStartDate: source.actualStartDate, actualEndDate: null, status: source.status === "planned" ? "planned" : "active", relationship: source.relationship, relatedPlacementIds: [...source.relatedPlacementIds, source.id] }, storage));
}
export function mergePlacements(ids: string[], scopeLabel: string, storage: Storage = localStorage) {
  const sources = ids.map((id) => listPlacements(undefined, storage).find((item) => item.id === id));
  if (ids.length < 2 || sources.some((item) => !item)) throw new Error("Choose at least two existing placements to merge.");
  const values = sources as GardenPlacement[], first = values[0];
  if (values.some((item) => item.sourceHistory?.length)) throw new Error("Keep supplier trials separate: plantings with source history cannot be merged.");
  if (values.some((item) => item.growingAreaId !== first.growingAreaId || item.cropId !== first.cropId || !["planned", "active"].includes(item.status))) throw new Error("Merged placements must be eligible records for the same crop and growing area.");
  const endDate = first.actualStartDate ?? first.plannedStartDate ?? now().slice(0, 10);
  for (const value of values) endPlacement(value.id, "completed", endDate, storage);
  const merged = createPlacement({ homesteadId: first.homesteadId, growingAreaId: first.growingAreaId, cropPlanId: null, cropId: first.cropId, varietyId: first.varietyId, quantity: values.reduce((sum, item) => sum + item.quantity, 0), spacing: first.spacing, spacingSnapshot: first.spacingSnapshot, scope: first.scope, scopeLabel, coordinates: first.coordinates, plannedStartDate: values.map((item) => item.plannedStartDate).filter(Boolean).sort()[0] ?? null, plannedEndDate: values.map((item) => item.plannedEndDate).filter(Boolean).sort().at(-1) ?? null, actualStartDate: values.map((item) => item.actualStartDate).filter(Boolean).sort()[0] ?? null, actualEndDate: null, status: values.every((item) => item.status === "planned") ? "planned" : "active", relationship: first.relationship, relatedPlacementIds: ids }, storage);
  return correctPlacement(merged.id, {}, `Merged placements ${ids.join(", ")}.`, storage);
}

export type SpecimenInput = Omit<PerennialSpecimen, "id" | "coordinateHistory" | "statusHistory" | "observations" | "createdAt" | "updatedAt" | "archivedAt"> & { id?: string };
export function createSpecimen(input: SpecimenInput, storage: Storage = localStorage) {
  if (!input.growingAreaId || !input.plantId || !input.tag.trim() || !isCoordinates(input.coordinates)) throw new Error("Specimen requires an area, plant, tag, and valid coordinates.");
  const document = loadGardenRecords(storage), id = input.id ?? uid(), prior = document.specimens.find((item) => item.id === id || (input.placementId && item.placementId === input.placementId && item.tag === input.tag));
  if (prior) return prior;
  const stamp = now(), coordinateHistory = input.coordinates ? [input.coordinates] : [];
  const value: PerennialSpecimen = { ...input, id, coordinateHistory, statusHistory: [{ id: uid(), at: stamp, from: null, to: input.status, detail: `Specimen created as ${input.status}.` }], observations: [], createdAt: stamp, updatedAt: stamp, archivedAt: null };
  write({ ...document, specimens: [...document.specimens, value] }, storage); return value;
}
export function updateSpecimen(id: string, patch: Partial<Omit<PerennialSpecimen, "id" | "createdAt">>, storage: Storage = localStorage) {
  const document = loadGardenRecords(storage), current = document.specimens.find((item) => item.id === id); if (!current) throw new Error("Specimen not found.");
  const coordinates = patch.coordinates === undefined ? current.coordinates : patch.coordinates;
  if (!isCoordinates(coordinates)) throw new Error("Specimen coordinates are invalid.");
  const coordinateHistory = coordinates && JSON.stringify(coordinates) !== JSON.stringify(current.coordinates) ? [...current.coordinateHistory, coordinates] : current.coordinateHistory;
  const nextStatus = patch.status ?? current.status;
  const archivedAt = nextStatus === "archived" ? patch.archivedAt ?? current.archivedAt ?? now() : patch.archivedAt === undefined ? current.archivedAt : patch.archivedAt;
  const updatedAt = now();
  const statusHistory = nextStatus === current.status ? current.statusHistory ?? [] : [...(current.statusHistory ?? []), { id: uid(), at: updatedAt, from: current.status, to: nextStatus, detail: `Status changed from ${current.status} to ${nextStatus}.` }];
  const value = { ...current, ...patch, id: current.id, createdAt: current.createdAt, coordinates, coordinateHistory, statusHistory, archivedAt, updatedAt };
  write({ ...document, specimens: document.specimens.map((item) => item.id === id ? value : item) }, storage); return value;
}
export function addSpecimenObservation(id: string, observation: Omit<SpecimenObservation, "id">, storage: Storage = localStorage) {
  if (!validDate(observation.date) || !observation.value.trim()) throw new Error("Observation requires a date and value.");
  const current = listSpecimens(undefined, storage).find((item) => item.id === id); if (!current) throw new Error("Specimen not found.");
  return updateSpecimen(id, { observations: [...current.observations, { ...observation, id: uid() }] }, storage);
}
export function archiveSpecimen(id: string, storage: Storage = localStorage) { return updateSpecimen(id, { status: "archived", archivedAt: now() }, storage); }
export function restoreSpecimen(id: string, storage: Storage = localStorage) { return updateSpecimen(id, { status: "dormant", archivedAt: null }, storage); }
export function replaceSpecimen(id: string, replacement: SpecimenInput, storage: Storage = localStorage) {
  const previous = listSpecimens(undefined, storage).find((item) => item.id === id); if (!previous) throw new Error("Specimen not found.");
  const next = createSpecimen({ ...replacement, predecessorSpecimenId: previous.id }, storage);
  updateSpecimen(previous.id, { status: "replaced", replacementSpecimenId: next.id, archivedAt: now() }, storage);
  return next;
}

export function saveGardenPlan(plan: GardenPlan, storage: Storage = localStorage) {
  if (!plan.id || !plan.growingAreaId || !plan.cropId || plan.stages.some((stage) => !validDate(stage.selectedDate) || !validDate(stage.actualDate))) throw new Error("Plan identity, area, crop, and local dates must be valid.");
  const document = loadGardenRecords(storage), stamp = now();
  const successionOccurrenceId = plan.successionOccurrenceId ?? (plan.predecessorPlanId ? `garden-succession:${plan.id}` : null);
  const value = { ...plan, successionOccurrenceId, updatedAt: stamp, createdAt: plan.createdAt || stamp };
  write({ ...document, plans: [...document.plans.filter((item) => item.id !== value.id), value] }, storage); return value;
}

export function recordCoverCropFieldState(planId: string, patch: Partial<Pick<CoverCropLifecycle, "winterState" | "emergenceCondition" | "terminationEffective" | "followingCropReady">>, storage: Storage = localStorage) {
  const plan = loadGardenRecords(storage).plans.find((item) => item.id === planId);
  if (!plan?.coverCropLifecycle) throw new Error("Cover-crop lifecycle not found.");
  return saveGardenPlan({ ...plan, coverCropLifecycle: { ...plan.coverCropLifecycle, ...patch } }, storage);
}

export function deleteGardenPlan(id: string, storage: Storage = localStorage) {
  const document = loadGardenRecords(storage), plan = document.plans.find((item) => item.id === id);
  if (!plan) throw new Error("Crop plan not found.");
  const hasGeneratedWork = plan.stages.some((stage) => stage.taskId || stage.scheduleId || stage.calendarEventId);
  const hasFieldRecords = document.placements.some((item) => item.cropPlanId === id) || document.specimens.some((item) => item.placementId === plan.placementId);
  const hasDependentPlans = document.plans.some((item) => item.id !== id && (item.predecessorPlanId === id || item.companionPlanIds.includes(id)));
  if (["accepted", "active", "completed"].includes(plan.status) || hasGeneratedWork || hasFieldRecords || hasDependentPlans) {
    throw new Error("This plan has linked field history and cannot be permanently deleted. Decline an unaccepted plan, or preserve accepted work as history.");
  }
  const plans = document.plans.filter((item) => item.id !== id).map((item) => item.companionPlanIds.includes(id) ? { ...item, companionPlanIds: item.companionPlanIds.filter((planId) => planId !== id) } : item);
  write({ ...document, plans }, storage);
  return plan;
}

export function areaOccupancy(areaId: string, onDate: string, storage: Storage = localStorage) {
  return listPlacements(areaId, storage).filter((item) => item.status !== "failed" && item.status !== "removed" && (item.actualStartDate ?? item.plannedStartDate ?? "9999-12-31") <= onDate && (item.actualEndDate ?? item.plannedEndDate ?? "9999-12-31") >= onDate);
}
