import { agricultureRegistry } from "./agricultureConfig";
import { citationsFor, gardenCatalog, plantName, timingRange, type PlantCatalogRecord } from "./gardenCatalog";
import { GARDEN_CALCULATION_VERSION, type CropPlan, type GardenEnvironment, type GardenScheduleStage, type GardenStageKind } from "./gardenDomain";
import { listGardenStages, replaceGardenStages, saveCropPlan } from "./gardenStorage";
import type { ClimateProfile } from "./climateProfile";
import type { GrowingArea } from "./growingAreaStorage";
import { synchronizeSourceRoutine } from "./sourceSynchronization";

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
export function addGardenDays(value: string, days: number) {
  const date = new Date(value + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return dateOnly(date);
}
const average = (range: { min: number; max: number } | null) => range ? Math.round((range.min + range.max) / 2) : 0;
const stable = (...parts: Array<string | number>) => parts.map(part => String(part).replace(/[^a-z0-9_-]+/gi, "-")).join(":");

function measurementValue(value: unknown) {
  if (typeof value === "number") return value;
  if (value && typeof value === "object") {
    if ("value" in value) return Number((value as { value: number }).value);
    if ("normalized" in value) return Number((value as { normalized: number }).normalized);
  }
  return null;
}

export function gardenEnvironment(area: GrowingArea): GardenEnvironment {
  const type = agricultureRegistry.typeById.get(area.typeId);
  const tags = type?.compatibilityTags ?? [];
  if (tags.includes("indoor") || tags.includes("controlled")) return "indoor";
  if (tags.includes("greenhouse") || tags.includes("high-tunnel")) return area.attributes.heated === true ? "heated_greenhouse" : "unheated_greenhouse";
  if (tags.includes("covered") || tags.includes("season-extension")) return "protected";
  return "open";
}

export function environmentAdjustmentDays(area: GrowingArea, season: "spring" | "fall" = "spring") {
  const configured = measurementValue(area.attributes[season === "spring" ? "spring-extension-days" : "fall-extension-days"]);
  if (configured !== null && configured >= 0) return configured;
  const environment = gardenEnvironment(area);
  if (environment === "protected") return 14;
  if (environment === "unheated_greenhouse") return 28;
  if (environment === "heated_greenhouse") return 56;
  if (environment === "indoor") return 84;
  return 0;
}

function stage(plan: CropPlan, plant: PlantCatalogRecord, sequence: number, kind: GardenStageKind, title: string, date: string, description: string, warnings: string[], outputType: GardenScheduleStage["outputType"], inputSnapshot: Record<string, unknown>): GardenScheduleStage {
  const occurrenceId = stable(plan.id, "succession", sequence);
  const dedupKey = stable("garden", plan.id, occurrenceId, kind);
  const citations = citationsFor(plant);
  return {
    id: dedupKey,
    occurrenceId,
    sequence,
    kind,
    title,
    description,
    plannedDate: date,
    outputType: plan.state === "accepted" ? outputType : "recommendation",
    status: plan.state === "accepted" ? "accepted" : "recommended",
    dedupKey,
    citations,
    explanation: `Homestead OS calculated ${date} from the ${plantName(plant)} timing profile, the selected growing environment, and this farm's planning dates. Seed values require variety and regional review.`,
    warnings,
    calculationVersion: GARDEN_CALCULATION_VERSION,
    inputSnapshot,
  };
}

export type GardenScheduleResult = {
  stages: GardenScheduleStage[];
  warnings: string[];
  environment: GardenEnvironment;
  transplantDate: string;
  seedStartDate: string | null;
  harvestDate: string | null;
};

export function calculateGardenSchedule(plan: CropPlan, area: GrowingArea, climate: ClimateProfile): GardenScheduleResult {
  const plant = gardenCatalog.plantById.get(plan.plantId);
  if (!plant) throw new Error(`Unknown plant ${plan.plantId}`);
  const warnings = [...plan.warnings];
  const environment = gardenEnvironment(area);
  const extension = environmentAdjustmentDays(area, plan.seasonMode === "fall" ? "fall" : "spring");
  const germination = plan.germinationDays ?? timingRange(plant, "germination_days");
  const seedling = plan.seedlingGrowthDays ?? timingRange(plant, "seedling_growth_days");
  const hardening = plan.hardeningDays ?? timingRange(plant, "hardening_days");
  const directSow = plan.plantingMethod === "direct_sow";
  if (!climate.averageLastSpringFrost && plan.seasonMode === "spring" && environment !== "indoor") warnings.push("Last spring frost is missing; review the selected date locally.");
  if (!climate.averageFirstFallFrost && plan.seasonMode === "fall") warnings.push("First fall frost is missing; fall timing cannot be frost-validated.");
  if (environment === "heated_greenhouse" && area.attributes.heated !== true) warnings.push("Heating is not enabled for this growing area.");
  if (environment === "heated_greenhouse" && measurementValue(area.attributes["minimum-temperature"]) === null) warnings.push("Add a configured minimum temperature before relying on heated protection.");
  if (plant.data_status.includes("review")) warnings.push("Representative catalog timing needs variety and regional review.");
  if (!directSow && plan.plantingMethod === "indoor_seed_start_transplant" && (!germination || !seedling || !hardening) && plan.combinedLeadDays === null) warnings.push("Seed-start timing is incomplete; review germination, seedling-growth, and hardening inputs before acceptance.");
  if (directSow && !germination) warnings.push("Germination timing is missing; an emergence date was not generated.");
  if (directSow && plant.propagation_methods.includes("direct_sow_only") === false && plant.propagation_methods.includes("direct_sow") === false) warnings.push("The selected crop is not cataloged for direct sowing.");

  const maturity = plan.daysToMaturity ?? plant.timing?.days_to_maturity ?? null;
  const slowdown = plan.seasonMode === "fall" ? Math.ceil((maturity ?? 0) * plan.fallSlowdownPercent / 100) : 0;
  let transplantDate = plan.targetDate;
  let harvestDate = maturity ? addGardenDays(plan.targetDate, maturity + slowdown) : null;
  if (plan.seasonMode === "fall" && plan.harvestDeadline && maturity) {
    transplantDate = addGardenDays(plan.harvestDeadline, -(maturity + slowdown));
    harvestDate = plan.harvestDeadline;
  }
  if (plan.seasonMode === "spring" && climate.averageLastSpringFrost && environment !== "indoor") {
    const frostSensitive = plant.tolerances?.frost === "sensitive";
    const earliest = addGardenDays(climate.averageLastSpringFrost, frostSensitive ? -extension : -Math.min(extension + 14, 42));
    if (transplantDate < earliest) warnings.push(`Selected date is before the calculated ${environment.replaceAll("_", " ")} frost window (${earliest}).`);
  }
  if (plan.seasonMode === "fall" && climate.averageFirstFallFrost && harvestDate && harvestDate > addGardenDays(climate.averageFirstFallFrost, extension)) warnings.push("Harvest extends beyond the configured fall protection window.");

  const componentLead = average(germination) + average(seedling) + average(hardening) + plan.transplantBufferDays;
  const leadDays = plan.combinedLeadDays ?? componentLead;
  const seedStartDate = directSow ? null : addGardenDays(transplantDate, -leadDays);
  const occurrences: Array<{ sequence: number; date: string }> = [];
  const interval = plan.successionIntervalDays && plan.successionIntervalDays > 0 ? plan.successionIntervalDays : null;
  const maximum = Math.max(1, plan.successionCount ?? 1);
  for (let sequence = 1; sequence <= maximum; sequence++) {
    const date = addGardenDays(transplantDate, interval ? interval * (sequence - 1) : 0);
    if (plan.successionEndDate && date > plan.successionEndDate) break;
    occurrences.push({ sequence, date });
    if (!interval) break;
  }

  const snapshot = {
    cropPlanId: plan.id,
    plantId: plant.id,
    growingAreaId: area.id,
    seedStartAreaId: plan.seedStartAreaId,
    environment,
    frostDates: { spring: climate.averageLastSpringFrost, fall: climate.averageFirstFallFrost },
    extensionDays: extension,
    leadDays,
    leadTimeBasis: plan.combinedLeadDays !== null ? "combined" : "components",
    varietyName: plan.varietyName,
    catalogRelease: gardenCatalog.release,
  };
  const stages: GardenScheduleStage[] = [];
  for (const occurrence of occurrences) {
    const offset = interval ? interval * (occurrence.sequence - 1) : 0;
    const sowOrTransplant = occurrence.date;
    const occurrenceSeedStart = seedStartDate ? addGardenDays(seedStartDate, offset) : null;
    stages.push(stage(plan, plant, occurrence.sequence, "verify_seed", `Verify seed for ${plan.name}`, addGardenDays(occurrenceSeedStart ?? sowOrTransplant, -14), "Confirm seed, variety, quantity, and source before the planting window.", warnings, "actionable", snapshot));
    if (directSow) {
      stages.push(stage(plan, plant, occurrence.sequence, "prepare_area", `Prepare ${area.name} for ${plan.name}`, addGardenDays(sowOrTransplant, -7), "Check soil, irrigation, spacing, and bed readiness.", warnings, "actionable", snapshot));
      stages.push(stage(plan, plant, occurrence.sequence, "direct_sow", `Direct sow ${plan.name}`, sowOrTransplant, "Sow directly in the selected growing area.", warnings, "actionable", snapshot));
      if (germination) stages.push(stage(plan, plant, occurrence.sequence, "expected_emergence", `${plan.name} emergence window`, addGardenDays(sowOrTransplant, germination.max), `Expected emergence is ${germination.min}-${germination.max} days after sowing.`, warnings, "informational", snapshot));
    } else {
      if (!plan.seedStartAreaId && plan.plantingMethod === "indoor_seed_start_transplant") warnings.push("Choose a seed-starting location.");
      if (occurrenceSeedStart) {
        stages.push(stage(plan, plant, occurrence.sequence, "prepare_supplies", "Prepare seed-starting supplies for " + plan.name, addGardenDays(occurrenceSeedStart, -7), "Confirm containers, media, labels, lighting, heat, and expected plant count.", warnings, "actionable", snapshot));
        stages.push(stage(plan, plant, occurrence.sequence, environment === "open" ? "start_indoors" : "start_protected", `Start ${plan.name} seed`, occurrenceSeedStart, "Start seed in the linked propagation location.", warnings, "actionable", snapshot));
        if (germination) stages.push(stage(plan, plant, occurrence.sequence, "expected_germination", `${plan.name} germination window`, addGardenDays(occurrenceSeedStart, germination.max), `Expected germination is ${germination.min}-${germination.max} days after starting.`, warnings, "informational", snapshot));
        if (seedling) stages.push(stage(plan, plant, occurrence.sequence, "thin_or_pot_up", "Thin or pot up " + plan.name, addGardenDays(occurrenceSeedStart, average(germination) + Math.max(7, Math.round(average(seedling) / 2))), "Check roots, spacing, light, nutrition, and container capacity.", warnings, "actionable", snapshot));
        if (hardening && environment !== "indoor") stages.push(stage(plan, plant, occurrence.sequence, "begin_hardening", `Begin hardening ${plan.name}`, addGardenDays(sowOrTransplant, -hardening.max), "Acclimate seedlings gradually before transplanting.", warnings, "actionable", snapshot));
      }
      stages.push(stage(plan, plant, occurrence.sequence, "prepare_area", `Prepare ${area.name} for ${plan.name}`, addGardenDays(sowOrTransplant, -7), "Check soil, irrigation, protection, and planting layout.", warnings, "actionable", snapshot));
      stages.push(stage(plan, plant, occurrence.sequence, "transplant", `Transplant ${plan.name}`, sowOrTransplant, "Move starts into the selected destination growing area.", warnings, "actionable", snapshot));
    }
    if (environment === "protected" || environment === "unheated_greenhouse") {
      stages.push(stage(plan, plant, occurrence.sequence, "install_protection", "Inspect protection for " + plan.name, addGardenDays(sowOrTransplant, -3), "Install or inspect covers, confirm anchoring, and plan ventilation and removal.", warnings, "actionable", snapshot));
    }
    if (environment === "heated_greenhouse") {
      stages.push(stage(plan, plant, occurrence.sequence, "recurring_care", "Monitor protected environment for " + plan.name, addGardenDays(sowOrTransplant, -1), "Check temperature, heat availability, irrigation, ventilation, and supplemental lighting.", warnings, "actionable", snapshot));
    }    if (maturity) {
      const occurrenceHarvest = addGardenDays(harvestDate ?? addGardenDays(sowOrTransplant, maturity + slowdown), offset);
      stages.push(stage(plan, plant, occurrence.sequence, "harvest_start", `${plan.name} harvest window begins`, occurrenceHarvest, "Expected harvest start; maturity varies with variety and conditions.", warnings, "informational", snapshot));
      stages.push(stage(plan, plant, occurrence.sequence, "harvest_end", `${plan.name} harvest review`, addGardenDays(occurrenceHarvest, 14), "Review harvest progress and record actual yield and timing.", warnings, "actionable", snapshot));
    }
  }
  return { stages, warnings: [...new Set(warnings)], environment, transplantDate, seedStartDate, harvestDate };
}

export function makeCropPlan(input: Partial<CropPlan> & Pick<CropPlan, "name" | "plantId" | "growingAreaId" | "plantingMethod" | "targetDate">): CropPlan {
  const plant = gardenCatalog.plantById.get(input.plantId);
  if (!plant) throw new Error("Choose a catalog plant.");
  const now = new Date().toISOString();
  return {
    id: input.id ?? crypto.randomUUID(),
    name: input.name.trim(),
    plantId: input.plantId,
    varietyName: input.varietyName ?? "",
    growingAreaId: input.growingAreaId,
    seedStartAreaId: input.seedStartAreaId ?? null,
    plantingMethod: input.plantingMethod,
    seasonMode: input.seasonMode ?? "spring",
    targetDate: input.targetDate,
    harvestDeadline: input.harvestDeadline ?? "",
    daysToMaturity: input.daysToMaturity ?? plant.timing?.days_to_maturity ?? null,
    maturityBasis: input.maturityBasis ?? (plant.timing?.maturity_basis === "direct_sow" ? "sow" : "transplant"),
    germinationDays: input.germinationDays ?? timingRange(plant, "germination_days"),
    seedlingGrowthDays: input.seedlingGrowthDays ?? timingRange(plant, "seedling_growth_days"),
    hardeningDays: input.hardeningDays ?? timingRange(plant, "hardening_days"),
    combinedLeadDays: input.combinedLeadDays ?? null,
    transplantBufferDays: input.transplantBufferDays ?? 0,
    fallSlowdownPercent: input.fallSlowdownPercent ?? 20,
    successionIntervalDays: input.successionIntervalDays ?? null,
    successionCount: input.successionCount ?? null,
    successionEndDate: input.successionEndDate ?? null,
    state: input.state ?? "recommended",
    acceptedAt: input.acceptedAt ?? null,
    overrideReason: input.overrideReason ?? "",
    warnings: input.warnings ?? [],
    calculationVersion: GARDEN_CALCULATION_VERSION,
    inputSnapshot: input.inputSnapshot ?? {},
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  };
}

export function recalculateCropPlan(plan: CropPlan, area: GrowingArea, climate: ClimateProfile) {
  const result = calculateGardenSchedule(plan, area, climate);
  replaceGardenStages(plan.id, result.stages);
  saveCropPlan({ ...plan, warnings: result.warnings, calculationVersion: GARDEN_CALCULATION_VERSION, inputSnapshot: result.stages[0]?.inputSnapshot ?? {} });
  return result;
}

export function acceptCropPlan(plan: CropPlan, area: GrowingArea, climate: ClimateProfile) {
  const accepted = saveCropPlan({ ...plan, state: "accepted", acceptedAt: plan.acceptedAt ?? new Date().toISOString() });
  const result = recalculateCropPlan(accepted, area, climate);
  for (const item of result.stages) {
    synchronizeSourceRoutine({
      source: "garden",
      sourceRecordId: accepted.id,
      sourceRoutineId: item.occurrenceId,
      sourceStageId: item.kind,
      outputType: item.outputType === "informational" ? "informational" : "actionable",
      enabled: item.status !== "archived",
      title: item.title,
      description: `${item.description}\n\n${item.explanation}`,
      dueDate: item.plannedDate,
      category: item.kind.includes("harvest") ? "harvest" : "garden",
      adapterVersion: GARDEN_CALCULATION_VERSION,
    });
  }
  return { plan: accepted, ...result };
}

export function disableObsoleteGardenOutputs(planId: string) {
  for (const item of listGardenStages(planId).filter(stage => stage.status === "archived")) {
    synchronizeSourceRoutine({
      source: "garden",
      sourceRecordId: planId,
      sourceRoutineId: item.occurrenceId,
      sourceStageId: item.kind,
      outputType: item.outputType === "informational" ? "informational" : "actionable",
      enabled: false,
      title: item.title,
      description: item.description,
      dueDate: item.plannedDate,
      category: "garden",
      adapterVersion: GARDEN_CALCULATION_VERSION,
    });
  }
}
