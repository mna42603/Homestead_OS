// @vitest-environment jsdom
import { productionDataPlatform } from "./dataPlatformRuntime";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAsset, type AssetInput } from "./assetStorage";
import { FieldWorkPanel } from "./FieldWorkPanel";
import { createMaintenancePlan, listMaintenanceHistory, listMeterReadings, type MaintenanceInput } from "./maintenanceStorage";
import type { Participant } from "./participants";
import { createTask, getTask, listTasks } from "./taskRepository";
import { adjustTaskCompletionDuration, canParticipantViewTask, completeTaskOccurrence, effectiveCompletionDuration } from "./taskOperations";
import type { Task } from "./taskDomain";

const owner: Participant = { id: "owner", accountId: "owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const worker: Participant = { id: "worker", accountId: "worker", displayName: "Worker", color: "#678", type: "employee", active: true, updatedAt: "", inactiveLabel: "Worker" };
const inactive: Participant = { ...worker, id: "inactive", accountId: "inactive", active: false };
const participants = [owner, worker, inactive];
const context = (actorId: string) => ({ actorId, participants, surface: "tasks" as const });
const assetInput = (name: string): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name, description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
const createTestAsset = () => { const result = createAsset(assetInput("Field tractor")); if (!result.ok) throw result.error; return result.value; };
const maintenance = (assetId: string): MaintenanceInput => ({ assetId, title: "50-hour service", instructions: "Park safely and service the engine.", intervalType: "hours", intervalValue: 50, intervalUnit: "hours", recurrenceAnchor: "2026-07-20", nextDueValue: 150, nextDueDate: null, warningThreshold: 5, categoryId: "maintenance", priority: "high", estimatedMinutes: 40, assigneeIds: [worker.id], visibility: "assigned", reminderMinutes: null, requiredParts: ["Oil filter"], requiredTools: ["Wrench"], checklist: ["Park on level ground", "Replace filter"], enabled: true, verificationRequired: false });
const task = (id: string, patch: Partial<Task> = {}) => createTask({ id, occurrenceId: `${id}:occ`, title: "Field work", description: "Worker-safe description", workInstructions: "Follow the marked route.", safetyNotes: "Wear eye protection.", accessNotes: "Use the east gate.", managerNotes: "Private purchase discussion.", requiredEquipment: ["Gloves"], requiredParts: ["Fastener"], checklist: ["Inspect", "Repair"], done: false, dueDate: "2026-07-21", dueTime: "09:00", estimatedMinutes: 30, priority: "high", assigneeIds: [worker.id], visibility: "assigned", source: "manual", ...patch });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("mobile field work", () => {
  it("rejects a denied scheduling write before recording any completion", () => {
    const work = task("denied-schedule");
    const permission = vi.spyOn(productionDataPlatform, "canWriteOwner").mockImplementation(owner => owner !== "scheduling");
    try {
      expect(completeTaskOccurrence(work.id, { ...context(worker.id), checkedSteps: ["Inspect", "Repair"] })).toMatchObject({ ok: false, code: "unauthorized" });
      expect(getTask(work.id)?.done).toBe(false);
      expect(getTask(work.id)?.completionHistory).toHaveLength(0);
    } finally { permission.mockRestore(); }
  });
  it("limits workforce visibility to assigned or created work", () => {
    const assigned = task("assigned"), unrelated = task("unrelated", { assigneeIds: [], visibility: "workforce", creatorId: owner.id }), created = task("created", { assigneeIds: [], creatorId: worker.id });
    expect(canParticipantViewTask(assigned, worker)).toBe(true);
    expect(canParticipantViewTask(unrelated, worker)).toBe(false);
    expect(canParticipantViewTask(created, worker)).toBe(true);
    expect(canParticipantViewTask(unrelated, owner)).toBe(true);
  });

  it("renders cached assignment snapshots, field requirements, and no manager-only note for a worker", () => {
    const cached = task("cached", { primaryAssetId: "asset:offline", derivedCurrentLocationId: "location:offline", assignmentAssetSnapshot: { id: "asset:offline", name: "Cached tractor", assetTypeId: "tractor", assetTag: "", conditionRating: "good", lifecycleStatus: "active", currentLocationId: "location:offline" }, assignmentLocationSnapshot: { id: "location:offline", name: "Cached north field", type: "field", subtype: "", active: true }, assignmentCapturedAt: "2026-07-20T12:00:00Z" });
    const workerMarkup = renderToStaticMarkup(<FieldWorkPanel task={cached} actor={worker} participants={participants} viewer={worker} manager={false} surface="tasks" onResult={() => undefined} />);
    expect(workerMarkup).toContain("Cached tractor"); expect(workerMarkup).toContain("Cached north field"); expect(workerMarkup).toContain("Inspect"); expect(workerMarkup).toContain("Actual minutes"); expect(workerMarkup).not.toContain("Private purchase discussion");
    expect(workerMarkup).toContain("control control-primary control-touch"); expect(workerMarkup).toContain("control control-secondary control-standard");
    const managerMarkup = renderToStaticMarkup(<FieldWorkPanel task={cached} actor={owner} participants={participants} viewer={owner} manager surface="tasks" onResult={() => undefined} />);
    expect(managerMarkup).toContain("Manager-only note"); expect(managerMarkup).toContain("Private purchase discussion");
  });

  it("captures notes, duration, meter reading, snapshots, and maintenance history exactly once", () => {
    const asset = createTestAsset(), plan = createMaintenancePlan(maintenance(asset.id));
    expect(plan.ok).toBe(true); if (!plan.ok) return;
    const work = listTasks({}).find((item) => item.sourceRoutineId === plan.value.id)!;
    const completed = completeTaskOccurrence(work.id, { ...context(worker.id), checkedSteps: ["Park on level ground", "Replace filter"], notes: "Oil and filter replaced", actualDurationMinutes: 42, maintenanceReading: { kind: "hours", value: 156 } });
    expect(completed.ok).toBe(true); if (!completed.ok) return;
    expect(completed.task.completionHistory[0]).toMatchObject({ completedById: worker.id, notes: "Oil and filter replaced", actualDurationMinutes: 42, assetSnapshot: { id: asset.id } });
    expect(listMeterReadings(asset.id)).toMatchObject([{ kind: "hours", value: 156, sourceTaskId: work.id }]);
    expect(listMaintenanceHistory(asset.id)).toMatchObject([{ taskId: work.id, actualReading: 156, actualDurationMinutes: 42 }]);
    expect(completeTaskOccurrence(work.id, { ...context(worker.id), maintenanceReading: { kind: "hours", value: 156 } })).toMatchObject({ ok: false, code: "duplicate-completion" });
    expect(listMeterReadings(asset.id)).toHaveLength(1); expect(listMaintenanceHistory(asset.id)).toHaveLength(1);
    expect(listTasks({}).filter((item) => item.sourceRoutineId === plan.value.id && !item.done && !item.archived)).toHaveLength(1);
  });

  it("preserves original duration and appends auditable manager corrections", () => {
    const work = task("duration");
    const completed = completeTaskOccurrence(work.id, { ...context(worker.id), checkedSteps: ["Inspect", "Repair"], actualDurationMinutes: 25 });
    expect(completed.ok).toBe(true); if (!completed.ok) return;
    const completionId = completed.task.completionHistory[0].id;
    expect(adjustTaskCompletionDuration(work.id, completionId, 30, { ...context(worker.id), reason: "Worker correction" })).toMatchObject({ ok: false, code: "unauthorized" });
    const adjusted = adjustTaskCompletionDuration(work.id, completionId, 30, { ...context(owner.id), reason: "Reviewed field log" });
    expect(adjusted.ok).toBe(true); if (!adjusted.ok) return;
    expect(adjusted.task.completionHistory[0].actualDurationMinutes).toBe(25);
    expect(effectiveCompletionDuration(adjusted.task, completionId)).toBe(30);
    expect(adjusted.task.durationAdjustments).toMatchObject([{ previousMinutes: 25, adjustedMinutes: 30, reason: "Reviewed field log", adjustedById: owner.id }]);
  });

  it("rejects inactive actors and mismatched meter kinds without fallback attribution", () => {
    expect(completeTaskOccurrence(task("inactive-work", { assigneeIds: [inactive.id] }).id, context(inactive.id))).toMatchObject({ ok: false, code: "inactive-actor" });
    const asset = createTestAsset(), plan = createMaintenancePlan(maintenance(asset.id));
    expect(plan.ok).toBe(true); if (!plan.ok) return;
    const work = listTasks({}).find((item) => item.sourceRoutineId === plan.value.id)!;
    expect(completeTaskOccurrence(work.id, { ...context(worker.id), maintenanceReading: { kind: "mileage", value: 100 } })).toMatchObject({ ok: false, code: "invalid-state" });
    expect(getTask(work.id)?.done).toBe(false); expect(listMeterReadings(asset.id)).toHaveLength(0);
  });
});
