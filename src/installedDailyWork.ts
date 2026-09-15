// Synthetic acceptance fixtures; imported only by the opt-in installed test.
import { expect } from "vitest";
import { saveAnimalRecords } from "./livestockDomain";
import { createLivestockCareRoutine } from "./livestockCareRoutines";
import { createAsset } from "./assetStorage";
import { createMaintenancePlan, listMaintenanceHistory, listMaintenancePlans } from "./maintenanceStorage";
import { saveGardenPlan, listGardenPlans } from "./gardenRecords";
import { commitGardenPlan } from "./gardenCommitment";
import { listTasks } from "./taskRepository";
import { completeTaskOccurrence } from "./taskOperations";
import { getScheduleByTask } from "./scheduling";
import type { Participant } from "./participants";
import { dateOnlyFromLocalDate } from "./canonicalValues";

export function createDailyWork() {
  saveAnimalRecords([{ schemaVersion: 1, trackingMode: "individual", id: "acceptance-goat", name: "Synthetic Dolly", speciesId: "goats", breedId: null, purposeIds: ["milk"], tag: "", age: "3 years", sex: "Female", location: "North pasture", weight: "", status: "Healthy", careRoutines: [] }]);
  const livestock = createLivestockCareRoutine({ type: "animal", id: "acceptance-goat" }, { id: "acceptance-water", kind: "water", title: "Check water", description: "Check the north trough", dueDate: "2026-09-14", time: "", recurrence: "none", intervalDays: null, recurrenceEndDate: null, recurrenceCount: null, reminderMinutes: 0, assigneeIds: [], outputType: "actionable", visibility: "household", verificationRequired: false });
  expect(livestock.ok).toBe(true);
  const asset = createAsset({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name: "Synthetic tractor", description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "Equipment shed", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
  if (!asset.ok) throw new Error(asset.error.message);
  const maintenance = createMaintenancePlan({ assetId: asset.value.id, title: "Synthetic oil service", instructions: "Replace oil", intervalType: "calendar", intervalValue: 30, intervalUnit: "days", recurrenceAnchor: "2026-09-14", nextDueValue: null, nextDueDate: "2026-09-14", dueTime: "", warningThreshold: 7, categoryId: "maintenance", priority: "normal", estimatedMinutes: 30, assigneeIds: [], visibility: "household", reminderMinutes: 0, outputType: "actionable", requiredParts: ["Configured oil filter"], requiredTools: ["Wrench"], checklist: [], enabled: true, verificationRequired: false });
  expect(maintenance.ok).toBe(true);
  saveGardenPlan({ id: "acceptance-garden", homesteadId: "home", growingAreaId: "acceptance-bed", cropId: "blueberry", varietyId: "blueberry-generic-highbush", propagationMethodId: "perennial-establishment", season: "spring", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "Synthetic bed", quantity: 2, spacing: "6 ft", recommendationSnapshot: {}, recommendationRuleVersion: "timing-v1", recommendationCatalogVersion: "catalog-v1", stages: [{ id: "acceptance-plant-stage", stageId: "transplant", label: "Plant blueberry", recommendedWindow: { start: "2026-09-01", end: "2026-09-20" }, selectedDate: "2026-09-14", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }], selectedAnchorStageId: "transplant", shiftDays: 0, advisoryState: "conditional", warnings: [], alternatives: [], userProceedWithDates: true, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  commitGardenPlan("acceptance-garden");
  commitGardenPlan("acceptance-garden");
}

export function completeDailyWork(context: { actorId: string; participants: Participant[]; surface: "overview" }) {
  const tasks = listTasks().filter(task => task.source !== "manual");
  expect(tasks).toHaveLength(3);
  for (const task of tasks) expect(completeTaskOccurrence(task.id, context).ok).toBe(true);
}

export function verifyDailyWork(ownerId: string) {
  const tasks = listTasks();
  for (const source of ["livestock", "garden", "property"]) {
    const completed = tasks.filter(task => task.source === source && task.done);
    expect(completed).toHaveLength(1);
    expect(completed[0].completionHistory).toHaveLength(1);
    expect(completed[0].completionHistory[0]).toMatchObject({ completedById: ownerId, actualDurationMinutes: null });
    expect(getScheduleByTask(completed[0].id)?.state).toBe("completed");
  }
  const care = tasks.find(task => task.source === "livestock")!;
  expect(care.workInstructions).toContain("Synthetic Dolly");
  expect(care.workInstructions).toContain("North pasture");
  expect(care).toMatchObject({ sourceRecordId: "acceptance-goat", sourceRoutineId: "acceptance-water" });
  const garden = listGardenPlans().find(plan => plan.id === "acceptance-garden")!;
  const gardenTask = tasks.find(task => task.source === "garden" && task.done)!;
  expect(garden.stages[0]).toMatchObject({ selectedDate: "2026-09-14", actualDate: dateOnlyFromLocalDate(new Date(gardenTask.completedAt!)) });
  const maintenance = tasks.find(task => task.source === "property" && task.done)!;
  expect(maintenance).toMatchObject({ workInstructions: "Replace oil", requiredParts: ["Configured oil filter"], requiredEquipment: ["Wrench"] });
  expect(listMaintenanceHistory(maintenance.sourceRecordId!)).toHaveLength(1);
  expect(listMaintenancePlans(maintenance.sourceRecordId!)[0].lastCompletedDate).toBe(dateOnlyFromLocalDate(new Date(maintenance.completedAt!)));
  expect(tasks.filter(task => task.source === "property" && !task.done && !task.archived)).toHaveLength(1);
}
