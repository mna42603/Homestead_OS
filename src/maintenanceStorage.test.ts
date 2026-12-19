// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAsset, retireAsset, type AssetInput } from "./assetStorage";
import { approveTaskCompletion, completeTaskOccurrence, reopenTaskOccurrence } from "./taskOperations";
import { getTask, listTasks, updateTask } from "./taskRepository";
import { allEvents } from "./eventRepository";
import type { Participant } from "./participants";
import { createMaintenancePlan, listMaintenanceCorrections, listMaintenanceHistory, listMaintenancePlans, listMeterReadings, recordMeterReading, synchronizeAssetMaintenance, synchronizeMaintenancePlan, updateMaintenancePlan, type MaintenanceInput } from "./maintenanceStorage";

const owner: Participant = { id: "owner", accountId: "owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const context = { actorId: owner.id, participants: [owner], surface: "tasks" as const, checkedSteps: ["Drain oil", "Refill"] };
const assetInput = (name = "Utility tractor"): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name, description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
function createTestAsset() { const result = createAsset(assetInput()); expect(result.ok).toBe(true); if (!result.ok) throw new Error(result.error.message); return result.value; }
const planInput = (assetId: string, patch: Partial<MaintenanceInput> = {}): MaintenanceInput => ({ assetId, title: "Change engine oil", instructions: "Drain and replace oil.", intervalType: "calendar", intervalValue: 30, intervalUnit: "days", recurrenceAnchor: "2027-01-01", nextDueValue: null, nextDueDate: "2027-01-01", warningThreshold: 7, categoryId: "maintenance", priority: "normal", estimatedMinutes: 45, assigneeIds: [], visibility: "household", reminderMinutes: 1440, requiredParts: ["oil"], requiredTools: ["wrench"], checklist: ["Drain oil", "Refill"], enabled: true, verificationRequired: false, ...patch });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("asset maintenance repository", () => {
  it("records late-evening completion and the next service date in local calendar days", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 13, 23, 30));
    try {
      const asset = createTestAsset();
      expect(createMaintenancePlan(planInput(asset.id)).ok).toBe(true);
      expect(completeTaskOccurrence(listTasks()[0].id, context).ok).toBe(true);
      expect(listMaintenancePlans(asset.id)[0]).toMatchObject({ lastCompletedDate: "2026-09-13", nextDueDate: "2026-10-13" });
    } finally { vi.useRealTimers(); }
  });
  it("creates exactly one generated Task, updates untouched fields, and preserves Task overrides", () => {
    const asset = createTestAsset(), created = createMaintenancePlan(planInput(asset.id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    expect(listTasks({}).filter((task) => !task.archived)).toHaveLength(1);
    synchronizeMaintenancePlan(created.value);
    expect(listTasks({}).filter((task) => !task.archived)).toHaveLength(1);
    const task = listTasks({})[0];
    updateTask(task.id, { title: "Owner custom title", userOverriddenFields: ["title"] });
    updateMaintenancePlan(created.value.id, { title: "Repository title", instructions: "Updated instructions" });
    expect(getTask(task.id)).toMatchObject({ title: "Owner custom title", workInstructions: "Updated instructions", syncStatus: "overridden" });
  });

  it("records one immutable history entry and advances calendar work exactly once", () => {
    const asset = createTestAsset(), created = createMaintenancePlan(planInput(asset.id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const task = listTasks({}).find((item) => item.sourceRoutineId === created.value.id)!;
    const completed = completeTaskOccurrence(task.id, { ...context, notes: "Used four quarts", actualDurationMinutes: 35 });
    expect(completed.ok).toBe(true);
    expect(listMaintenanceHistory(asset.id)).toMatchObject([{ taskId: task.id, notes: "Used four quarts", actualDurationMinutes: 35 }]);
    expect(listMaintenancePlans(asset.id)[0]).toMatchObject({ generation: 2, lastCompletedDate: expect.any(String) });
    expect(listTasks({}).filter((item) => item.sourceRoutineId === created.value.id && !item.done && !item.archived)).toHaveLength(1);
    expect(completeTaskOccurrence(task.id, context)).toMatchObject({ ok: false, code: "duplicate-completion" });
    expect(listMaintenanceHistory(asset.id)).toHaveLength(1);
  });

  it("requires meter readings, advances meter thresholds, and audits decreasing corrections", () => {
    const asset = createTestAsset(), created = createMaintenancePlan(planInput(asset.id, { intervalType: "hours", intervalValue: 50, intervalUnit: "hours", nextDueDate: null, nextDueValue: 150 }));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const task = listTasks({}).find((item) => item.sourceRoutineId === created.value.id)!;
    expect(completeTaskOccurrence(task.id, context)).toMatchObject({ ok: false, code: "invalid-state" });
    expect(recordMeterReading(asset.id, "hours", 155).ok).toBe(true);
    expect(completeTaskOccurrence(task.id, context).ok).toBe(true);
    expect(listMaintenancePlans(asset.id)[0]).toMatchObject({ lastCompletedValue: 155, nextDueValue: 205 });
    expect(recordMeterReading(asset.id, "hours", 150)).toMatchObject({ ok: false, code: "decreasing-reading" });
    const prior = listMeterReadings(asset.id).at(-1)!;
    expect(recordMeterReading(asset.id, "hours", 150, { ofId: prior.id, reason: "Corrected transposed reading" }).ok).toBe(true);
  });

  it("waits for verification approval before history and next work are created", () => {
    const asset = createTestAsset(), created = createMaintenancePlan(planInput(asset.id, { verificationRequired: true }));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const task = listTasks({}).find((item) => item.sourceRoutineId === created.value.id)!;
    expect(completeTaskOccurrence(task.id, context).ok).toBe(true);
    expect(listMaintenanceHistory(asset.id)).toHaveLength(0);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === created.value.id)).toHaveLength(1);
    expect(approveTaskCompletion(task.id, context).ok).toBe(true);
    expect(listMaintenanceHistory(asset.id)).toHaveLength(1);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === created.value.id && !item.archived)).toHaveLength(2);
  });

  it("reopens safely, preserves history, records a correction, and reuses the next generation", () => {
    const asset = createTestAsset(), created = createMaintenancePlan(planInput(asset.id, { outputType: "both" }));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const task = listTasks({}).find((item) => item.sourceRoutineId === created.value.id)!;
    expect(completeTaskOccurrence(task.id, context).ok).toBe(true);
    const future = listTasks({}).find((item) => item.id !== task.id && item.sourceRoutineId === created.value.id)!;
    expect(reopenTaskOccurrence(task.id, { ...context, reason: "Completion entered against wrong occurrence" }).ok).toBe(true);
    expect(getTask(future.id)?.archived).toBe(true);
    const futureEvent = allEvents().find(event => event.linkedTaskIds.includes(future.id))!;
    expect(futureEvent.archived).toBe(true);
    expect(listMaintenanceHistory(asset.id)).toHaveLength(1);
    expect(listMaintenanceCorrections(created.value.id)).toMatchObject([{ action: "task-reopened", reason: "Completion entered against wrong occurrence" }]);
    expect(listMaintenancePlans(asset.id)[0]).toMatchObject({ generation: 1, lastCompletedDate: null });
    expect(completeTaskOccurrence(task.id, context).ok).toBe(true);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === created.value.id && !item.done && !item.archived)).toHaveLength(1);
    expect(allEvents().filter(event => event.linkedTaskIds.includes(future.id))).toHaveLength(1);
    expect(allEvents().find(event => event.id === futureEvent.id)?.archived).toBe(false);
  });

  it("archives future work when a plan is disabled or its asset is retired", () => {
    const asset = createTestAsset(), created = createMaintenancePlan(planInput(asset.id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    updateMaintenancePlan(created.value.id, { enabled: false });
    expect(listTasks({})[0]).toMatchObject({ archived: true, sourceEnabled: false });
    updateMaintenancePlan(created.value.id, { enabled: true });
    expect(listTasks({})[0].archived).toBe(false);
    expect(retireAsset(asset.id, "Sold").ok).toBe(true);
    synchronizeAssetMaintenance(asset.id);
    expect(listTasks({})[0]).toMatchObject({ archived: true, sourceEnabled: false });
  });

  it("supports seasonal advancement and actionable manual plans", () => {
    const asset = createTestAsset();
    const seasonal = createMaintenancePlan(planInput(asset.id, { title: "Winterize", intervalType: "seasonal", intervalValue: null, intervalUnit: "season", recurrenceAnchor: "2027-10-15", nextDueDate: "2027-10-15" }));
    expect(seasonal.ok).toBe(true); if (!seasonal.ok) return;
    const seasonalTask = listTasks({}).find((item) => item.sourceRoutineId === seasonal.value.id)!;
    expect(completeTaskOccurrence(seasonalTask.id, context).ok).toBe(true);
    expect(listMaintenancePlans(asset.id).find((item) => item.id === seasonal.value.id)?.nextDueDate).toBe("2028-10-15");
    const manual = createMaintenancePlan(planInput(asset.id, { title: "Inspect after impact", intervalType: "manual", intervalValue: null, intervalUnit: "none", nextDueDate: null }));
    expect(manual.ok).toBe(true); if (!manual.ok) return;
    expect(listTasks({}).some((item) => item.sourceRoutineId === manual.value.id && !item.archived)).toBe(true);
  });
});


it("changes plan assignments for successors while retaining an occurrence override and completion history", () => {
  const asset=createTestAsset(),created=createMaintenancePlan(planInput(asset.id,{assigneeIds:[owner.id]}));
  if(!created.ok)throw new Error(created.message);
  const current=listTasks()[0];
  updateTask(current.id,{assigneeIds:["occurrence-worker"],userOverriddenFields:["assigneeIds"]});
  expect(updateMaintenancePlan(created.value.id,{assigneeIds:["next-worker"]}).ok).toBe(true);
  expect(getTask(current.id)?.assigneeIds).toEqual(["occurrence-worker"]);
  expect(completeTaskOccurrence(current.id,context).ok).toBe(true);
  expect(getTask(current.id)?.assigneeIds).toEqual(["occurrence-worker"]);
  expect(getTask(current.id)?.completionHistory).toHaveLength(1);
  expect(listTasks().find(item=>!item.done&&!item.archived)?.assigneeIds).toEqual(["next-worker"]);
});
