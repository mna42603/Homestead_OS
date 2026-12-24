import { dateOnlyFromLocalDate } from "./canonicalValues";
import { agricultureRegistry } from "./agricultureConfig";
import { deriveClimateProfile } from "./climateProfile";
import { commitGardenPlan } from "./gardenCommitment";
import { defaultPropagationMethod, planFrom } from "./gardenPlanBuilder";
import { addSpecimenObservation, createSpecimen, listGardenPlans, listPlacements, listSpecimens, saveGardenPlan, saveGardenRiskObservation, type GardenPlacement, type GardenPlan, type GardenPlanStage, type PlacementScope } from "./gardenRecords";
import { loadGrowingAreas, type GrowingArea } from "./growingAreaStorage";
import { addDateOnlyDays, calculateCoverCropTiming, environmentForGrowingArea, planningSeasonsForGrowingArea } from "./gardenTiming";

const LAST_BED_KEY = "hearthland.garden.last-bed";
const today = () => dateOnlyFromLocalDate(new Date());
const dateNumber = (value: string) => Date.parse(`${value}T00:00:00Z`) / 86400000;
const midpoint = (window: { start: string; end: string } | null) => window ? addDateOnlyDays(window.start, Math.floor((Date.parse(`${window.end}T00:00:00Z`) - Date.parse(`${window.start}T00:00:00Z`)) / 172800000)) : null;

export function lastUsedGardenBedId() {
  return sessionStorage.getItem(LAST_BED_KEY) ?? "";
}

export function rememberGardenBed(id: string) {
  sessionStorage.setItem(LAST_BED_KEY, id);
}

function shiftPlanToDate(plan: GardenPlan, plantDate: string) {
  const anchor = plan.stages.find((stage) => ["direct-sow", "transplant"].includes(stage.stageId) && stage.selectedDate) ?? plan.stages.find((stage) => stage.selectedDate);
  if (!anchor?.selectedDate || !plantDate) return plan;
  const shiftDays = Math.round(dateNumber(plantDate) - dateNumber(anchor.selectedDate));
  return {
    ...plan,
    shiftDays,
    manualOverrideStageIds: [...new Set([...plan.manualOverrideStageIds, ...plan.stages.filter((stage) => stage.selectedDate).map((stage) => stage.stageId)])],
    stages: plan.stages.map((stage) => stage.selectedDate ? { ...stage, selectedDate: addDateOnlyDays(stage.selectedDate, shiftDays) } : stage),
  };
}

function readyToCommit(plan: GardenPlan) {
  const dated = plan.stages.some((stage) => stage.enabled && stage.selectedDate);
  const stages = dated ? plan.stages : plan.stages.map((stage, index) => index === 0 ? { ...stage, enabled: true, selectedDate: today() } : stage);
  return { ...plan, stages, userProceedWithDates: ["high-risk", "unsuitable"].includes(plan.advisoryState) ? true : plan.userProceedWithDates };
}

function attachCompanions(plan: GardenPlan, area: GrowingArea, companionCropIds: string[]) {
  const climate = deriveClimateProfile();
  const season = planningSeasonsForGrowingArea(area)[0] ?? "spring";
  const companionPlanIds = [...plan.companionPlanIds];
  for (const candidateId of companionCropIds) {
    if (!candidateId || candidateId === plan.cropId) continue;
    const candidate = agricultureRegistry.cropById.get(candidateId);
    if (!candidate) continue;
    const method = candidate.propagationMethodIds?.includes("direct-sow") ? "direct-sow" : candidate.propagationMethodIds?.[0] ?? "direct-sow";
    const companion = {
      ...planFrom(area, climate, season, candidateId, "", method, plan.placementScope, `${plan.placementLabel} companion`, 1, "", false),
      predecessorPlanId: plan.id,
      placementRelationship: "companion" as const,
      advisoryState: "conditional" as const,
      warnings: ["Companion evidence is contextual; confirm spacing, water, airflow, and harvest access for this area."],
    };
    saveGardenPlan(readyToCommit(companion));
    companionPlanIds.push(companion.id);
  }
  return { ...plan, companionPlanIds };
}

function acceptImmediateCoverCrop(plan: GardenPlan, area: GrowingArea, coverCropId: string) {
  const climate = deriveClimateProfile();
  const season = planningSeasonsForGrowingArea(area)[0] ?? "spring";
  const releaseDate = plan.stages.find((stage) => stage.stageId === "bed-release")?.selectedDate;
  const definition = agricultureRegistry.coverCropById.get(coverCropId);
  if (!releaseDate || !definition) return;
  const timing = calculateCoverCropTiming({
    components: [definition],
    climate,
    environment: environmentForGrowingArea(area),
    predecessor: { relationshipSelected: true, plannedEndDate: releaseDate, offsetDays: 0 },
    terminationStrategy: definition.winterBehavior === "winter-kill" ? { type: "winter-kill" } : { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] },
  });
  const sowDate = midpoint(timing.effectiveSowingWindow) ?? releaseDate;
  const terminateDate = midpoint(timing.recommendedTerminationWindow);
  const stamp = new Date().toISOString();
  const stages: GardenPlanStage[] = [
    { id: crypto.randomUUID(), stageId: "sow-cover-crop", label: `Sow ${definition.name}`, recommendedWindow: timing.recommendedSowingWindow, selectedDate: sowDate, actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null },
    { id: crypto.randomUUID(), stageId: "emergence-check", label: "Check emergence / establishment", recommendedWindow: timing.predictedEmergenceWindow, selectedDate: midpoint(timing.predictedEmergenceWindow), actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null },
    { id: crypto.randomUUID(), stageId: "terminate-cover-crop", label: `Terminate ${definition.name}`, recommendedWindow: timing.recommendedTerminationWindow, selectedDate: terminateDate, actualDate: null, enabled: Boolean(terminateDate && definition.winterBehavior !== "winter-kill"), taskId: null, scheduleId: null, calendarEventId: null },
  ];
  const cover: GardenPlan = {
    id: crypto.randomUUID(), homesteadId: plan.homesteadId, growingAreaId: area.id, cropId: definition.id, varietyId: null, propagationMethodId: "direct-sow", season,
    status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: plan.placementScope, placementLabel: `${plan.placementLabel} follow-on`,
    placementCoordinates: plan.placementCoordinates ?? null, placementRelationship: "cover-crop", quantity: 1, spacing: "broadcast/area rate",
    recommendationSnapshot: { timing: timing.inputSnapshot, predecessorPlanId: plan.id, anchor: "bed-release", offsetDays: 0, relation: "immediate" },
    recommendationRuleVersion: timing.ruleVersion, recommendationCatalogVersion: timing.catalogVersion, stages, selectedAnchorStageId: "sow-cover-crop", shiftDays: 0,
    advisoryState: timing.warnings.length ? "conditional" : "supported", warnings: timing.warnings.map((warning) => warning.message),
    alternatives: ["Leave the area open.", "Choose another cover crop.", "Adjust the delay before sowing."],
    userProceedWithDates: timing.warnings.length ? true : false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: plan.id, acceptedAt: null, createdAt: stamp, updatedAt: stamp,
  };
  saveGardenPlan(readyToCommit(cover));
  commitGardenPlan(cover.id);
}

export function plantSomething(input: {
  cropId: string;
  areaId: string;
  varietyId?: string;
  propagationMethodId?: string;
  quantity?: number;
  spacing?: string;
  scope?: PlacementScope;
  placementLabel?: string;
  plantDate?: string;
  companionCropIds?: string[];
  followOn?: "open" | "immediate";
  coverCropId?: string;
}) {
  const area = loadGrowingAreas({ includeArchived: true }).find((item) => item.id === input.areaId);
  if (!area) return { ok: false as const, error: "Choose a bed." };
  const crop = agricultureRegistry.cropById.get(input.cropId);
  if (!crop) return { ok: false as const, error: "Choose what you are planting." };
  const climate = deriveClimateProfile();
  const season = planningSeasonsForGrowingArea(area)[0] ?? "spring";
  const method = input.propagationMethodId || defaultPropagationMethod(input.cropId);
  const scope = input.scope ?? "whole-area";
  if (scope !== "whole-area" && !input.placementLabel?.trim()) return { ok: false as const, error: "Enter a location label for this placement." };
  const plan = planFrom(
    area,
    climate,
    season,
    input.cropId,
    input.varietyId ?? "",
    method,
    scope,
    input.placementLabel?.trim() || area.name,
    input.quantity && input.quantity > 0 ? input.quantity : 1,
    input.spacing ?? "",
    crop.lifecycle === "perennial" && area.typeId === "orchard",
  );
  const dated = plan.stages.some((stage) => stage.enabled && stage.selectedDate);
  const stages = dated ? plan.stages : plan.stages.map((stage, index) => index === 0 ? { ...stage, enabled: true, selectedDate: today() } : stage);
  const shifted = input.plantDate ? shiftPlanToDate({ ...plan, stages }, input.plantDate) : { ...plan, stages };
  const withCompanions = attachCompanions(shifted, area, input.companionCropIds ?? []);
  const ready = { ...withCompanions, userProceedWithDates: ["high-risk", "unsuitable"].includes(withCompanions.advisoryState) ? true : withCompanions.userProceedWithDates };
  saveGardenPlan(ready);
  try {
    const result = commitGardenPlan(ready.id);
    for (const companionId of result.plan.companionPlanIds) {
      const companion = listGardenPlans(area.id).find((item) => item.id === companionId);
      if (companion) saveGardenPlan(readyToCommit(companion));
      commitGardenPlan(companionId);
    }
    if (input.followOn === "immediate") acceptImmediateCoverCrop(result.plan, area, input.coverCropId || agricultureRegistry.coverCrops[0]?.id || "");
    rememberGardenBed(area.id);
    return { ok: true as const, plan: result.plan, area };
  } catch (reason) {
    return { ok: false as const, error: reason instanceof Error ? reason.message : "The planting could not be saved.", plan };
  }
}

function specimenForPlacement(placement: GardenPlacement, area: GrowingArea) {
  const existing = listSpecimens(area.id).find((item) => item.placementId === placement.id);
  if (existing) return existing;
  return createSpecimen({
    homesteadId: area.homesteadId,
    tag: agricultureRegistry.cropById.get(placement.cropId)?.name ?? placement.cropId,
    plantId: placement.cropId,
    varietyId: placement.varietyId,
    rootstock: "",
    graft: "",
    source: "",
    pollinationGroup: "",
    acquisitionDate: null,
    plantingDate: placement.actualStartDate ?? placement.plannedStartDate,
    growingAreaId: area.id,
    placementId: placement.id,
    locationLabel: placement.scopeLabel || area.name,
    coordinates: placement.coordinates,
    status: "alive",
    predecessorSpecimenId: null,
    replacementSpecimenId: null,
  });
}

export function logGardenNote(input: {
  placementId: string;
  note: string;
  photoName?: string;
  harvestAmount?: string;
  pestProblem?: string;
  date?: string;
}) {
  const placement = listPlacements().find((item) => item.id === input.placementId);
  if (!placement) return { ok: false as const, error: "Choose a planting." };
  const area = loadGrowingAreas({ includeArchived: true }).find((item) => item.id === placement.growingAreaId);
  if (!area) return { ok: false as const, error: "The planting bed is no longer available." };
  const date = input.date || today();
  const note = [input.note.trim(), input.photoName ? `Photo: ${input.photoName}` : ""].filter(Boolean).join(" · ");
  if (!note && !input.harvestAmount?.trim() && !input.pestProblem?.trim()) return { ok: false as const, error: "Enter a note." };

  if (input.pestProblem?.trim()) {
    const plan = listGardenPlans(area.id).find((item) => item.id === placement.cropPlanId) ?? listGardenPlans(area.id).find((item) => item.cropId === placement.cropId);
    saveGardenRiskObservation({
      id: crypto.randomUUID(),
      homesteadId: area.homesteadId,
      growingAreaId: area.id,
      cropPlanId: plan?.id ?? placement.cropPlanId,
      placementId: placement.id,
      specimenId: listSpecimens(area.id).find((item) => item.placementId === placement.id)?.id ?? null,
      observedOn: date,
      notes: [note, input.pestProblem.trim()].filter(Boolean).join(" · "),
      symptomTags: [],
      riskId: agricultureRegistry.gardenRisks.find((risk) => risk.cropIds.includes(placement.cropId))?.id ?? null,
      identification: "observation",
      identificationSource: "",
      photoDocumentIds: [],
    });
    return { ok: true as const };
  }

  const specimen = specimenForPlacement(placement, area);
  if (note) addSpecimenObservation(specimen.id, { kind: "observation", date, value: note, taskId: null, calendarEventId: null });
  if (input.harvestAmount?.trim()) addSpecimenObservation(specimen.id, { kind: "harvest", date, value: input.harvestAmount.trim(), taskId: null, calendarEventId: null });
  return { ok: true as const };
}
