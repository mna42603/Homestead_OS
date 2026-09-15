// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAsset, retireAsset, type AssetInput } from "./assetStorage";
import { allEvents } from "./eventRepository";
import { authorizedMaintenanceOverview, maintenanceForecast, maintenanceReminderAt, maintenanceSurfaceRecord, repairMaintenanceLinks } from "./maintenanceExperience";
import { createMaintenancePlan, disableMaintenancePlan, listMaintenanceHistory, listMaintenancePlans, recordMeterReading, synchronizeMaintenancePlan, type MaintenanceInput } from "./maintenanceStorage";
import type { Participant } from "./participants";
import { deleteSchedule, getScheduleByTask, loadSchedule } from "./scheduling";
import { completeTaskOccurrence, approveTaskCompletion, reopenTaskOccurrence } from "./taskOperations";
import { createTask, getTask, listTasks, updateTask } from "./taskRepository";

const owner: Participant = { id: "owner", accountId: "owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const worker: Participant = { id: "worker", accountId: "worker", displayName: "Worker", color: "#678", type: "employee", active: true, updatedAt: "", inactiveLabel: "Worker" };
const context = (actorId: string, surface: "tasks" | "calendar" | "overview" = "tasks") => ({ actorId, participants: [owner, worker], surface });
const assetInput = (): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name: "Tractor", description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
const asset = () => { const result = createAsset(assetInput()); if (!result.ok) throw result.error; return result.value; };
const input = (assetId: string, patch: Partial<MaintenanceInput> = {}): MaintenanceInput => ({ assetId, title: "Oil service", instructions: "Replace oil", intervalType: "calendar", intervalValue: 30, intervalUnit: "days", recurrenceAnchor: "2026-08-15", nextDueValue: null, nextDueDate: "2026-08-15", dueTime: "09:30", warningThreshold: 7, categoryId: "maintenance", priority: "normal", estimatedMinutes: 30, assigneeIds: [worker.id], visibility: "assigned", reminderMinutes: 1440, outputType: "actionable", requiredParts: [], requiredTools: [], checklist: [], enabled: true, verificationRequired: false, ...patch });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-08-01T12:00:00Z")); });
afterEach(() => vi.useRealTimers());

describe("maintenance cross-surface experience", () => {
  it.each([0, 15, 60, 1440])("projects %i-minute reminders deterministically", (minutes) => {
    const created = createMaintenancePlan(input(asset().id, { reminderMinutes: minutes }));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const localDue = new Date("2026-08-15T09:30:00");
    expect(maintenanceReminderAt(created.value)).toBe(new Date(localDue.getTime() - minutes * 60_000).toISOString());
    const task = listTasks({})[0], schedule = getScheduleByTask(task.id);
    expect(task).toMatchObject({ dueDate: "2026-08-15", dueTime: "09:30", reminderMinutes: minutes });
    expect(schedule).toMatchObject({ dueDate: "2026-08-15", time: "09:30", reminderMinutes: minutes });
    synchronizeMaintenancePlan(created.value);
    expect(listTasks({})).toHaveLength(1); expect(loadSchedule()).toHaveLength(1);
  });

  it("classifies actionable, informational, and combined source outputs without duplicates", () => {
    const tractor = asset();
    const actionable = createMaintenancePlan(input(tractor.id, { title: "Actionable", outputType: "actionable" }));
    const informational = createMaintenancePlan(input(tractor.id, { title: "Warranty deadline", outputType: "informational", intervalType: "manual", intervalValue: null, intervalUnit: "none" }));
    const both = createMaintenancePlan(input(tractor.id, { title: "Inspection window", outputType: "both", intervalType: "inspection" }));
    expect(actionable.ok && informational.ok && both.ok).toBe(true); if (!actionable.ok || !informational.ok || !both.ok) return;
    expect(listTasks({}).filter((item) => item.sourceRoutineId === actionable.value.id)).toHaveLength(1);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === informational.value.id)).toHaveLength(0);
    expect(allEvents().filter((item) => item.sourceRoutineId === informational.value.id && !item.archived)).toHaveLength(1);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === both.value.id)).toHaveLength(1);
    expect(allEvents().filter((item) => item.sourceRoutineId === both.value.id && !item.archived)).toHaveLength(1);
  });

  it("keeps asset, Task, Calendar, and completion state consistent through verification", () => {
    const created = createMaintenancePlan(input(asset().id, { verificationRequired: true }));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const task = listTasks({})[0], before = maintenanceSurfaceRecord(created.value);
    expect(before.task?.id).toBe(task.id); expect(before.schedule?.taskId).toBe(task.id); expect(before.taskState).toBe(before.calendarState);
    expect(completeTaskOccurrence(task.id, context(worker.id, "calendar")).ok).toBe(true);
    expect(listMaintenanceHistory(created.value.assetId)).toHaveLength(0);
    expect(maintenanceSurfaceRecord(listMaintenancePlans(created.value.assetId)[0]).forecast.state).toBe("awaiting-verification");
    expect(approveTaskCompletion(task.id, context(owner.id)).ok).toBe(true);
    expect(listMaintenanceHistory(created.value.assetId)).toHaveLength(1);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === created.value.id && !item.done && !item.archived)).toHaveLength(1);
  });

  it("reports accurate meter remaining units and labels estimates only with real usage history", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-07-01T12:00:00Z"));
    const tractor = asset(), created = createMaintenancePlan(input(tractor.id, { intervalType: "hours", intervalValue: 50, intervalUnit: "hours", nextDueDate: null, nextDueValue: 200, warningThreshold: 10 }));
    expect(created.ok).toBe(true); if (!created.ok) return;
    recordMeterReading(tractor.id, "hours", 150);
    expect(maintenanceForecast(created.value)).toMatchObject({ latestValue: 150, remainingUnits: 50, estimatedDueDate: null, estimateLabel: null });
    vi.setSystemTime(new Date("2026-07-11T12:00:00Z")); recordMeterReading(tractor.id, "hours", 170);
    expect(maintenanceForecast(created.value)).toMatchObject({ state: "scheduled", latestValue: 170, remainingUnits: 30, estimatedDueDate: "2026-07-26", estimateLabel: "Estimated from recorded usage history; not guaranteed." });
    recordMeterReading(tractor.id, "hours", 191);
    expect(maintenanceForecast(created.value).state).toBe("upcoming");
    recordMeterReading(tractor.id, "hours", 200);
    expect(maintenanceForecast(created.value).state).toBe("overdue");
  });

  it("detects modified-next conflicts while preserving completed history", () => {
    const created = createMaintenancePlan(input(asset().id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const task = listTasks({})[0]; expect(completeTaskOccurrence(task.id, context(worker.id, "overview")).ok).toBe(true);
    const next = listTasks({}).find((item) => item.sourceRoutineId === created.value.id && !item.done)!;
    updateTask(next.id, { title: "Worker adjusted future", userOverriddenFields: ["title"] });
    expect(reopenTaskOccurrence(task.id, { ...context(owner.id), reason: "Correction" })).toMatchObject({ ok: false, code: "recurrence-conflict" });
    expect(listMaintenanceHistory(created.value.assetId)).toHaveLength(1); expect(getTask(next.id)?.archived).toBe(false);
  });

  it("disables and retires without future reminders while preserving history", () => {
    const tractor = asset(), created = createMaintenancePlan(input(tractor.id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    expect(disableMaintenancePlan(created.value.id).ok).toBe(true);
    expect(listTasks({})[0]).toMatchObject({ archived: true, sourceEnabled: false }); expect(getScheduleByTask(listTasks({})[0].id)?.archived).toBe(true);
    expect(maintenanceReminderAt(listMaintenancePlans(tractor.id)[0])).toBeNull();
    const enabled = createMaintenancePlan(input(tractor.id, { title: "Second plan" })); expect(enabled.ok).toBe(true); if (!enabled.ok) return;
    expect(retireAsset(tractor.id, "Sold").ok).toBe(true); synchronizeMaintenancePlan(enabled.value);
    expect(listTasks({}).find((item) => item.sourceRoutineId === enabled.value.id)?.archived).toBe(true);
  });

  it("preserves overdue work when a routine is disabled", () => {
    vi.setSystemTime(new Date("2026-09-07T12:00:00Z"));
    const created = createMaintenancePlan(input(asset().id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    expect(disableMaintenancePlan(created.value.id).ok).toBe(true);
    expect(listTasks({})[0]).toMatchObject({ archived: false, dueDate: "2026-08-15" });
    expect(maintenanceReminderAt(listMaintenancePlans(created.value.assetId)[0])).toBeNull();
  });

  it("repairs missing schedules and untouched duplicates while surfacing modified conflicts", () => {
    const created = createMaintenancePlan(input(asset().id));
    expect(created.ok).toBe(true); if (!created.ok) return;
    const canonical = listTasks({})[0], schedule = getScheduleByTask(canonical.id)!; deleteSchedule(schedule.id);
    const duplicate = createTask({ ...canonical, id: "duplicate-maintenance", occurrenceId: "duplicate-occurrence", dedupKey: "corrupt-duplicate", scheduleId: null, createdAt: "2026-08-01T00:00:00Z", updatedAt: "2026-08-01T00:00:00Z" });
    const modified = createTask({ ...canonical, id: "modified-maintenance", occurrenceId: "modified-occurrence", dedupKey: "corrupt-modified", scheduleId: null, userOverriddenFields: ["dueDate"], createdAt: "2026-08-02T00:00:00Z", updatedAt: "2026-08-02T00:00:00Z" });
    const result = repairMaintenanceLinks();
    expect(getScheduleByTask(canonical.id)).toBeTruthy(); expect(getTask(duplicate.id)?.archived).toBe(true);
    expect(getTask(modified.id)?.archived).toBe(false); expect(result.conflicts).toMatchObject([{ code: "modified-duplicate", recordId: modified.id }]);
  });

  it("shows only authorized upcoming maintenance on Overview", () => {
    const tractor = asset(), assigned = createMaintenancePlan(input(tractor.id, { title: "Assigned", nextDueDate: "2026-07-22" })), privatePlan = createMaintenancePlan(input(tractor.id, { title: "Private", nextDueDate: "2026-07-22", assigneeIds: [owner.id], visibility: "private" }));
    expect(assigned.ok && privatePlan.ok).toBe(true);
    expect(authorizedMaintenanceOverview(worker).map((item) => item.plan.title)).toEqual(["Assigned"]);
    expect(authorizedMaintenanceOverview(owner).map((item) => item.plan.title)).toEqual(["Assigned", "Private"]);
  });
});
