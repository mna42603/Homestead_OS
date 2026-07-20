import { agricultureRegistry, type CoverCropDefinition } from "./agricultureConfig";
import type { GardenPlan } from "./gardenRecords";

export type ChainSegment = { plan: GardenPlan; start: string | null; end: string | null; relationToPrevious: "first" | "gap" | "touching" | "overlap" | "unknown"; intervalDays: number | null };
export type SuccessorGuidance = { id: string; kind: "crop" | "cover-crop"; name: string; benefits: string[]; tradeoffs: string[]; warnings: string[]; missingInputs: string[]; evidence: string };

const serial = (value: string) => Date.parse(`${value}T00:00:00Z`) / 86400000;
const dated = (plan: GardenPlan) => plan.stages.map((stage) => stage.actualDate ?? stage.selectedDate).filter((value): value is string => Boolean(value)).sort();

export function buildPlantingAreaChain(plans: GardenPlan[]): ChainSegment[] {
  const sorted = plans.map((plan) => { const dates = dated(plan); return { plan, start: dates[0] ?? null, end: dates.at(-1) ?? null }; }).sort((left, right) => (left.start ?? "9999-12-31").localeCompare(right.start ?? "9999-12-31") || left.plan.id.localeCompare(right.plan.id));
  return sorted.map((item, index) => {
    if (!index) return { ...item, relationToPrevious: "first" as const, intervalDays: null };
    const previous = sorted[index - 1];
    if (!previous.end || !item.start) return { ...item, relationToPrevious: "unknown" as const, intervalDays: null };
    const intervalDays = serial(item.start) - serial(previous.end);
    return { ...item, relationToPrevious: intervalDays > 0 ? "gap" as const : intervalDays < 0 ? "overlap" as const : "touching" as const, intervalDays };
  });
}

function coverGuidance(item: CoverCropDefinition, goals: string[], availableDays: number | null): SuccessorGuidance {
  const matchedGoals = item.goals.filter((goal) => goals.includes(goal));
  const minimumBenefitDays = item.establishmentDays[0];
  const warnings = availableDays !== null && availableDays < minimumBenefitDays ? [`The ${availableDays}-day interval is shorter than the catalog's ${minimumBenefitDays}-day minimum establishment period.`] : [];
  return { id: item.id, kind: "cover-crop", name: item.name, benefits: matchedGoals.length ? matchedGoals : item.goals, tradeoffs: ["Uses water and growing-area occupancy while established.", `Termination behavior: ${item.winterBehavior}.`], warnings, missingInputs: availableDays === null ? ["The next fixed planting date is not set, so interval fit cannot be checked."] : [], evidence: `Garden catalog ${agricultureRegistry.datasetVersion}; component-specific germination, establishment, and termination fields.` };
}

export function successorGuidance(input: { predecessor: GardenPlan; availableDays: number | null; soilHealthGoals: string[] }): SuccessorGuidance[] {
  const predecessorCrop = agricultureRegistry.cropById.get(input.predecessor.cropId);
  const crops = agricultureRegistry.crops.map((crop): SuccessorGuidance => {
    const sameGroup = Boolean(predecessorCrop && predecessorCrop.cropGroup === crop.cropGroup);
    return { id: crop.id, kind: "crop", name: crop.name, benefits: [crop.lifecycle === "perennial" ? "Long-lived planting" : "Cash or food crop succession"], tradeoffs: sameGroup ? [`Repeats the ${crop.cropGroup} group; consider a different group where rotation matters.`] : ["Confirm residue, fertility, water, and harvest access."], warnings: sameGroup ? ["Rotation diversity is limited because this repeats the preceding crop group."] : [], missingInputs: ["Shared pest and disease-family evidence is not yet configured; review locally before relying on rotation guidance."], evidence: `Garden catalog ${agricultureRegistry.datasetVersion}; rotation warning uses crop-group identity only.` };
  });
  const covers = agricultureRegistry.coverCrops.map((item) => coverGuidance(item, input.soilHealthGoals, input.availableDays));
  return [...crops, ...covers];
}
