import { citationsFor, gardenCatalog, type CoverCropRecord } from "./gardenCatalog";
import type { CoverCropGoal } from "./gardenDomain";
import { GARDEN_CALCULATION_VERSION } from "./gardenDomain";
import { addGardenDays } from "./gardenScheduling";
import { synchronizeSourceRoutine } from "./sourceSynchronization";

export type CoverCropPlan = {
  id: string;
  growingAreaId: string;
  coverCropId: string;
  goals: CoverCropGoal[];
  precedingHarvestDate: string;
  followingPlantingDate: string;
  plantingDate: string;
  terminationDate: string;
  minimumEstablishmentDays: number;
  terminationMethod: string;
  livestockUse: boolean;
  state: "recommended" | "accepted" | "archived";
};
export type CoverCropRecommendation = {
  crop: CoverCropRecord;
  score: number;
  matchedGoals: string[];
  warnings: string[];
  citations: ReturnType<typeof citationsFor>;
};

const goalAliases: Record<CoverCropGoal, string[]> = {
  nitrogen_fixation: ["nitrogen_fixation"],
  nitrogen_scavenging: ["nitrogen_scavenging", "nutrient_scavenging", "nutrient_retention"],
  erosion_control: ["erosion_control", "soil_cover", "winter_soil_protection", "summer_soil_protection"],
  weed_suppression: ["weed_suppression", "rapid_soil_cover"],
  biomass: ["biomass"],
  pollinator_forage: ["pollinator_forage"],
  compaction_reduction: ["compaction_reduction"],
  soil_cover: ["soil_cover", "rapid_soil_cover", "winter_soil_protection", "summer_soil_protection"],
};

export function rankCoverCrops(goals: CoverCropGoal[], livestockUse = false): CoverCropRecommendation[] {
  return gardenCatalog.coverCrops.map(crop => {
    const matchedGoals = goals.filter(goal => goalAliases[goal].some(alias => crop.goals.includes(alias)));
    const warnings = [...crop.risks];
    if (crop.needs_regional_review) warnings.push("Regional review required before commitment.");
    if (livestockUse && crop.risks.some(risk => risk.includes("livestock") || risk.includes("bloat"))) warnings.push("Confirm livestock species, growth stage, and grazing safety.");
    return {
      crop,
      score: matchedGoals.length * 20 - warnings.length * 2,
      matchedGoals,
      warnings: [...new Set(warnings)],
      citations: citationsFor(crop),
    };
  }).sort((a, b) => b.score - a.score || a.crop.common_name.localeCompare(b.crop.common_name));
}

export function evaluateCoverCropPlan(plan: CoverCropPlan) {
  const crop = gardenCatalog.coverCropById.get(plan.coverCropId);
  if (!crop) throw new Error("Unknown cover crop.");
  const windowDays = Math.round((new Date(plan.followingPlantingDate + "T12:00:00Z").getTime() - new Date(plan.plantingDate + "T12:00:00Z").getTime()) / 86_400_000);
  const establishmentDays = Math.round((new Date(plan.terminationDate + "T12:00:00Z").getTime() - new Date(plan.plantingDate + "T12:00:00Z").getTime()) / 86_400_000);
  const warnings: string[] = [];
  if (windowDays <= 0) warnings.push("The following crop begins before this cover-crop window.");
  if (establishmentDays < plan.minimumEstablishmentDays) warnings.push(`Only ${establishmentDays} establishment days are available; ${plan.minimumEstablishmentDays} were requested.`);
  if (!crop.termination_methods.some(method => method.includes(plan.terminationMethod))) warnings.push("The selected termination method is not listed for this representative crop record.");
  if (addGardenDays(plan.terminationDate, 14) > plan.followingPlantingDate) warnings.push("Allow more residue-management or plant-back time before the following crop.");
  if (crop.risks.some(risk => risk.includes("reseed") || risk.includes("seed_set"))) warnings.push("Terminate before viable seed to reduce volunteer or reseeding risk.");
  if (plan.livestockUse && crop.risks.some(risk => risk.includes("livestock") || risk.includes("bloat"))) warnings.push("Livestock safety review is required before grazing.");
  return { crop, windowDays, establishmentDays, warnings: [...new Set(warnings)], citations: citationsFor(crop) };
}

export function acceptCoverCropPlan(plan: CoverCropPlan) {
  const evaluation = evaluateCoverCropPlan(plan);
  const tasks = [
    { stage: "plant", title: `Plant ${evaluation.crop.common_name}`, dueDate: plan.plantingDate, description: "Establish the selected cover crop in the growing area." },
    { stage: "scout", title: `Scout ${evaluation.crop.common_name} establishment`, dueDate: addGardenDays(plan.plantingDate, 14), description: "Check emergence, stand uniformity, weeds, moisture, and livestock restrictions." },
    { stage: "terminate", title: `Terminate ${evaluation.crop.common_name}`, dueDate: plan.terminationDate, description: `Use the planned ${plan.terminationMethod} method and record actual stage and conditions.` },
  ];
  const results = tasks.map(task => synchronizeSourceRoutine({
    source: "garden",
    sourceRecordId: plan.id,
    sourceRoutineId: "cover-crop",
    sourceStageId: task.stage,
    outputType: "actionable",
    enabled: plan.state === "accepted",
    title: task.title,
    description: `${task.description} Warnings: ${evaluation.warnings.join(" ")}`,
    dueDate: task.dueDate,
    category: "garden",
    adapterVersion: GARDEN_CALCULATION_VERSION,
  }));
  return { evaluation, results };
}
