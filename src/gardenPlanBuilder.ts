import { dateOnlyFromLocalDate } from "./canonicalValues";
import { agricultureRegistry } from "./agricultureConfig";
import type { ClimateProfile } from "./climateProfile";
import { addDateOnlyDays, calculateCropTiming, environmentForGrowingArea, type DateWindow, type PlanningSeason } from "./gardenTiming";
import { loadGardenRecords, type GardenPlan, type GardenPlanStage, type PlacementScope } from "./gardenRecords";
import { evaluateCrop } from "./suitabilityEngine";
import { estimatePlantCapacity, parsePlantSpacingOverride, resolvePlantSpacing } from "./gardenSpacing";
import type { GrowingArea } from "./growingAreaStorage";

const today = () => dateOnlyFromLocalDate(new Date());
const id = () => crypto.randomUUID();
const midpoint = (window: DateWindow | null) => window ? addDateOnlyDays(window.start, Math.floor((Date.parse(`${window.end}T00:00:00Z`) - Date.parse(`${window.start}T00:00:00Z`)) / 172800000)) : null;
const dateNumber = (value: string) => Date.parse(`${value}T00:00:00Z`) / 86400000;
const shiftDateYears = (value: string, years: number) => {
  const source = new Date(`${value}T12:00:00Z`), month = source.getUTCMonth();
  source.setUTCFullYear(source.getUTCFullYear() + years);
  if (source.getUTCMonth() !== month) source.setUTCDate(0);
  return source.toISOString().slice(0, 10);
};

export function movePlanToNextViableDates(stages: GardenPlanStage[], earliestDate = today()) {
  const isPlanting = (stage: GardenPlanStage) => ["direct-sow", "transplant"].includes(stage.stageId);
  const anchor = stages.find((stage) => isPlanting(stage) && stage.selectedDate) ?? stages.find((stage) => stage.selectedDate);
  if (!anchor?.selectedDate) return stages;
  const anchorEnd = anchor.recommendedWindow?.end ?? anchor.selectedDate;
  let years = 0;
  while (shiftDateYears(anchorEnd, years) < earliestDate) years += 1;
  let shifted = stages.map((stage) => ({ ...stage, recommendedWindow: stage.recommendedWindow ? { start: shiftDateYears(stage.recommendedWindow.start, years), end: shiftDateYears(stage.recommendedWindow.end, years) } : null, selectedDate: stage.selectedDate ? shiftDateYears(stage.selectedDate, years) : null }));
  const shiftedAnchor = shifted.find((stage) => isPlanting(stage) && stage.selectedDate) ?? shifted.find((stage) => stage.selectedDate);
  if (shiftedAnchor?.selectedDate && shiftedAnchor.selectedDate < earliestDate && (shiftedAnchor.recommendedWindow?.end ?? shiftedAnchor.selectedDate) >= earliestDate) {
    const days = Math.round(dateNumber(earliestDate) - dateNumber(shiftedAnchor.selectedDate));
    shifted = shifted.map((stage) => ({ ...stage, selectedDate: stage.selectedDate ? addDateOnlyDays(stage.selectedDate, days) : null }));
  }
  return shifted;
}

const simplifyWarning = (value: string) => value === "Photoperiod response is not present in this catalog version." ? "Day-length sensitivity is not listed for this crop, so timing uses climate and maturity data only." : value === "Missing input for soilPh." ? "Soil pH is not set, so pH compatibility was not checked." : value.replace(/^Missing input for ([^.]+)\.$/, "An optional planning input ($1) is not set, so that compatibility check was skipped.");
const uniqueWarnings = (values: string[]) => [...new Set(values.map(simplifyWarning))];

export function planFrom(area: GrowingArea, climate: ClimateProfile, season: PlanningSeason, cropId: string, varietyId: string, propagationMethodId: string, scope: PlacementScope, placementLabel: string, quantity: number, spacing: string, trackIndividualSpecimens: boolean) {
  const crop = agricultureRegistry.cropById.get(cropId)!;
  const variety = agricultureRegistry.varietyById.get(varietyId);
  const methodCrop = { ...crop, propagationMethodIds: [propagationMethodId] };
  const methodVariety = variety ? { ...variety, propagationMethodIds: [propagationMethodId] } : undefined;
  const timing = calculateCropTiming({ crop: methodCrop, variety: methodVariety, climate, environment: environmentForGrowingArea(area), season, plantingAreaId: area.id });
  const recommendation = evaluateCrop(area, crop, climate, season);
  const spacingGuidance = resolvePlantSpacing({ plant: crop, placementOverride: parsePlantSpacingOverride(spacing) });
  const capacityGuidance = estimatePlantCapacity(area, spacingGuidance, quantity);
  const operations = timing.operations.filter((operation) => {
    if (propagationMethodId === "direct-sow") return !["seed-start", "hardening", "transplant"].includes(operation.id);
    if (["transplant", "purchased-transplant", "perennial-establishment", "vegetative"].includes(propagationMethodId)) return operation.id !== "direct-sow" && (propagationMethodId === "indoor-seed-start" || !["seed-start", "hardening"].includes(operation.id));
    return operation.id !== "direct-sow";
  });
  let stages: GardenPlanStage[] = operations.map((operation) => ({ id: id(), stageId: operation.id, label: operation.label, recommendedWindow: operation.guidanceWindow, selectedDate: midpoint(operation.effectiveWindow), actualDate: null, enabled: true, outputType: operation.state === "prediction" ? "informational" : "actionable", taskId: null, scheduleId: null, calendarEventId: null }));
  const rawGermination = variety?.schedulingOverrides.germinationDays ?? crop.germinationDays;
  const germinationDays = Array.isArray(rawGermination) && rawGermination.length === 2 && rawGermination.every(Number.isFinite) ? [Number(rawGermination[0]), Number(rawGermination[1])] as const : null;
  const sowingStageIndex = stages.findIndex((stage) => stage.stageId === "direct-sow" || stage.stageId === "seed-start");
  const sowingWindow = sowingStageIndex >= 0 ? stages[sowingStageIndex].recommendedWindow : null;
  if (germinationDays && sowingWindow) {
    const predictedWindow = { start: addDateOnlyDays(sowingWindow.start, germinationDays[0]), end: addDateOnlyDays(sowingWindow.end, germinationDays[1]) };
    stages.splice(sowingStageIndex + 1, 0, { id: id(), stageId: "germination-check", label: "Check germination / emergence", recommendedWindow: predictedWindow, selectedDate: midpoint(predictedWindow), actualDate: null, enabled: false, outputType: "actionable", taskId: null, scheduleId: null, calendarEventId: null });
  }
  if (!["direct-sow", "transplant"].some((stageId) => stages.some((stage) => stage.stageId === stageId))) stages.unshift({ id: id(), stageId: "transplant", label: crop.lifecycle === "perennial" ? "Plant perennial specimen" : "Establish crop", recommendedWindow: null, selectedDate: null, actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null });
  const harvest = stages.find((stage) => stage.stageId === "harvest");
  if (crop.lifecycle !== "perennial" && harvest?.recommendedWindow) stages.push({ id: id(), stageId: "bed-release", label: "Final harvest / release bed", recommendedWindow: { start: harvest.recommendedWindow.end, end: addDateOnlyDays(harvest.recommendedWindow.end, 14) }, selectedDate: addDateOnlyDays(harvest.recommendedWindow.end, 7), actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null });
  stages = movePlanToNextViableDates(stages);
  const status = recommendation.hardConstraintsTriggered.length || recommendation.suitabilityTier === "unsuitable" ? "unsuitable" : recommendation.suitabilityTier === "difficult" ? "high-risk" : recommendation.warnings.length || recommendation.suitabilityTier === "conditional" ? "conditional" : "supported";
  const stamp = new Date().toISOString();
  return {
    id: id(), homesteadId: area.homesteadId, growingAreaId: area.id, cropId, varietyId: varietyId || null, propagationMethodId, season,
    status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens,
    placementScope: scope, placementLabel, placementCoordinates: area.location ? { ...area.location, accuracyMeters: null, source: "map", capturedAt: stamp } : null, placementRelationship: "primary", quantity, spacing: spacing.trim() || spacingGuidance.display,
    spacingSnapshot: { ...spacingGuidance, capturedAt: stamp, userEntered: spacing.trim() || null },
    recommendationSnapshot: { timing: timing.inputSnapshot, suitability: recommendation.inputSnapshot, spacing: spacingGuidance, capacity: capacityGuidance, calculatedAt: stamp, operations: timing.operations, planningBasis: "next-viable-on-or-after", earliestRecommendedDate: today() },
    recommendationRuleVersion: timing.ruleVersion, recommendationCatalogVersion: timing.catalogVersion,
    stages, selectedAnchorStageId: (stages.find((stage) => ["direct-sow", "transplant"].includes(stage.stageId))?.stageId ?? stages[0]?.stageId ?? null), shiftDays: 0,
    advisoryState: status as GardenPlan["advisoryState"], warnings: uniqueWarnings([...timing.warnings.map((item) => item.message), ...recommendation.warnings, ...capacityGuidance.warnings]),
    alternatives: ["Move the selected dates into the recommended window.", "Choose a protected or heated growing environment.", "Choose another crop or propagation method."],
    userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt: stamp, updatedAt: stamp,
  } satisfies GardenPlan;
}

export function defaultPropagationMethod(cropId: string) {
  const crop = agricultureRegistry.cropById.get(cropId);
  return crop?.propagationMethodIds?.[0] ?? "direct-sow";
}

export function cropDisplayName(cropId: string) {
  return agricultureRegistry.cropById.get(cropId)?.name ?? agricultureRegistry.coverCropById.get(cropId)?.name ?? loadGardenRecords().customPlants?.find((plant) => plant.id === cropId)?.name ?? cropId;
}
