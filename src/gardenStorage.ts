import type { CropDiagnosis, CropHealthObservation, CropPlan, GardenScheduleStage, TreatmentPlan } from "./gardenDomain";

const keys = {
  plans: "hearthland.garden.crop-plans.v1",
  schedules: "hearthland.garden.plan-schedules.v1",
  observations: "hearthland.garden.crop-health.observations.v1",
  diagnoses: "hearthland.garden.crop-health.diagnoses.v1",
  treatments: "hearthland.garden.crop-health.treatments.v1",
};
const stamp = () => new Date().toISOString();

function read<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function write<T>(key: string, values: T[]) {
  localStorage.setItem(key, JSON.stringify(values));
  window.dispatchEvent(new Event("hearthland-garden-change"));
  return values;
}
function upsert<T extends { id: string }>(key: string, value: T) {
  const values = read<T>(key);
  const index = values.findIndex(item => item.id === value.id);
  if (index >= 0) values[index] = value; else values.push(value);
  write(key, values);
  return value;
}

export const listCropPlans = () => read<CropPlan>(keys.plans).filter(plan => plan.state !== "archived");
export const allCropPlans = () => read<CropPlan>(keys.plans);
export const getCropPlan = (id: string) => read<CropPlan>(keys.plans).find(plan => plan.id === id) ?? null;
export function saveCropPlan(plan: CropPlan) {
  const createdAt = plan.createdAt || stamp();
  return upsert(keys.plans, { ...plan, createdAt, updatedAt: stamp() });
}
export function archiveCropPlan(id: string) {
  const plan = getCropPlan(id);
  return plan ? saveCropPlan({ ...plan, state: "archived" }) : null;
}

export const listGardenStages = (planId?: string) => read<GardenScheduleStage>(keys.schedules).filter(stage => !planId || stage.inputSnapshot.cropPlanId === planId);
export function replaceGardenStages(planId: string, nextStages: GardenScheduleStage[]) {
  const existing = listGardenStages();
  const untouched = existing.filter(stage => stage.inputSnapshot.cropPlanId !== planId);
  const previous = existing.filter(stage => stage.inputSnapshot.cropPlanId === planId);
  const protectedStages = previous.filter(stage => stage.status === "completed" || stage.status === "overridden" || stage.plannedDate < new Date().toISOString().slice(0, 10));
  const protectedKeys = new Set(protectedStages.map(stage => stage.dedupKey));
  const currentKeys = new Set(nextStages.map(stage => stage.dedupKey));
  const obsolete = previous
    .filter(stage => !protectedKeys.has(stage.dedupKey) && !currentKeys.has(stage.dedupKey))
    .map(stage => ({ ...stage, status: "archived" as const }));
  const merged = [
    ...untouched,
    ...protectedStages,
    ...nextStages.filter(stage => !protectedKeys.has(stage.dedupKey)),
    ...obsolete,
  ];
  const unique = [...new Map(merged.map(stage => [stage.dedupKey, stage])).values()];
  return write(keys.schedules, unique);
}
export function markGardenStage(id: string, status: GardenScheduleStage["status"]) {
  const values = listGardenStages().map(stage => stage.id === id ? { ...stage, status } : stage);
  write(keys.schedules, values);
  return values.find(stage => stage.id === id) ?? null;
}

export const listCropHealthObservations = () => read<CropHealthObservation>(keys.observations);
export const getCropHealthObservation = (id: string) => listCropHealthObservations().find(item => item.id === id) ?? null;
export const saveCropHealthObservation = (value: CropHealthObservation) => upsert(keys.observations, value);

export const listCropDiagnoses = (observationId?: string) => read<CropDiagnosis>(keys.diagnoses).filter(item => !observationId || item.observationId === observationId);
export const saveCropDiagnosis = (value: CropDiagnosis) => upsert(keys.diagnoses, value);

export const listTreatmentPlans = (observationId?: string) => read<TreatmentPlan>(keys.treatments).filter(item => !observationId || item.observationId === observationId);
export const saveTreatmentPlan = (value: TreatmentPlan) => upsert(keys.treatments, value);

export function exportGardenData() {
  return {
    version: 1,
    exportedAt: stamp(),
    cropPlans: allCropPlans(),
    scheduleStages: listGardenStages(),
    observations: listCropHealthObservations(),
    diagnoses: listCropDiagnoses(),
    treatments: listTreatmentPlans(),
  };
}
