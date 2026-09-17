import { productionDataPlatform } from "./dataPlatformRuntime";
import { dateOnlyFromLocalDate } from "./canonicalValues";
import { archiveEvent, getEvent, updateGeneratedEvent } from "./eventRepository";
import { changePlannedPlacement, loadGardenRecords, saveGardenPlan, type GardenPlan, type GardenPlanStage, type GardenRecalculationDecision } from "./gardenRecords";
import { archiveTask, getTask, updateTask } from "./taskRepository";
import { ensureTaskSchedule } from "./taskScheduleSync";

export type StageProposal = Pick<GardenPlanStage, "stageId" | "selectedDate" | "recommendedWindow" | "enabled">;
export type RecalculationChange = { stageId: GardenPlanStage["stageId"]; from: string | null; to: string | null; action: "move" | "archive" | "refresh-guidance"; locked: boolean; reason: string };
export type RecalculationPreview = { planId: string; reason: string; changes: RecalculationChange[]; warnings: string[]; includeManualDates?: boolean };

const today = () => dateOnlyFromLocalDate(new Date());

function stageLockReason(plan: GardenPlan, stage: GardenPlanStage, asOf: string, includeManualDates = false) {
  if (stage.actualDate) return "An actual field date is recorded.";
  if (!includeManualDates && plan.manualOverrideStageIds.includes(stage.stageId)) return "The selected date is a manual override.";
  if (stage.selectedDate && stage.selectedDate < asOf) return "The selected date is historical.";
  const task = stage.taskId ? getTask(stage.taskId) : null;
  if (task?.done || task?.completionHistory.length) return "The generated Task is completed.";
  if (!includeManualDates && task?.userOverriddenFields.includes("dueDate")) return "The generated Task date was edited by the user.";
  const event = stage.calendarEventId ? getEvent(stage.calendarEventId) : null;
  if (!includeManualDates && (event?.userOverriddenFields.some((field) => field === "startDate" || field === "endDate") || event?.syncStatus === "overridden")) return "The Calendar date was edited by the user.";
  return "";
}

export function previewGardenPlanRecalculation(plan: GardenPlan, proposals: StageProposal[], reason: string, asOf = today(), includeManualDates = false): RecalculationPreview {
  const byId = new Map(proposals.map((item) => [item.stageId, item]));
  const changes: RecalculationChange[] = [];
  for (const stage of plan.stages) {
    const proposal = byId.get(stage.stageId);
    if (!proposal) continue;
    const nextDate = proposal.enabled ? proposal.selectedDate : null;
    const selectionChanged = nextDate !== (stage.enabled ? stage.selectedDate : null) || proposal.enabled !== stage.enabled;
    const guidanceChanged = JSON.stringify(proposal.recommendedWindow) !== JSON.stringify(stage.recommendedWindow);
    if (!selectionChanged && !guidanceChanged) continue;
    const action = !proposal.enabled ? "archive" as const : selectionChanged ? "move" as const : "refresh-guidance" as const;
    const lockReason = action === "refresh-guidance" ? "" : stageLockReason(plan, stage, asOf, includeManualDates);
    changes.push({ stageId: stage.stageId, from: stage.selectedDate, to: nextDate, action, locked: Boolean(lockReason), reason: lockReason || (action === "archive" ? "This untouched future stage is obsolete in the new recommendation." : action === "refresh-guidance" ? "Recommendation guidance changed; the selected date stays fixed." : reason) });
  }
  const warnings = changes.filter((item) => item.locked).map((item) => `${item.stageId} was preserved: ${item.reason}`);
  return { planId: plan.id, reason, changes, warnings, includeManualDates };
}

export function applyGardenPlanRecalculation(preview: RecalculationPreview, proposals: StageProposal[], storage: Storage = localStorage) {
  const plan = loadGardenRecords(storage).plans.find((item) => item.id === preview.planId);
  if (!plan) throw new Error("Garden plan not found.");
  const fresh = previewGardenPlanRecalculation(plan, proposals, preview.reason, today(), preview.includeManualDates);
  if (!fresh.changes.length) return plan;
  if (JSON.stringify(fresh.changes) !== JSON.stringify(preview.changes)) throw new Error("The plan or linked work changed. Preview again before applying.");
  const byId = new Map(proposals.map((item) => [item.stageId, item]));
  const allowed = new Map(preview.changes.filter((item) => !item.locked).map((item) => [item.stageId, item]));
  const stages = plan.stages.map((stage) => {
    const proposal = byId.get(stage.stageId), change = allowed.get(stage.stageId);
    if (!proposal || !change) return stage;
    if (change.action === "archive") {
      if (stage.taskId) { const task = archiveTask(stage.taskId); if (task) { const sync = ensureTaskSchedule(task); if (!sync.ok) throw new Error(sync.message); } }
      if (stage.calendarEventId) archiveEvent(stage.calendarEventId);
      return { ...stage, enabled: false };
    }
    if (stage.taskId) {
      const task = updateTask(stage.taskId, { dueDate: proposal.selectedDate ?? "" });
      if (task) { const sync = ensureTaskSchedule(task); if (!sync.ok) throw new Error(sync.message); }
    }
    if (stage.calendarEventId && proposal.selectedDate) updateGeneratedEvent(stage.calendarEventId, { startDate: proposal.selectedDate, endDate: proposal.selectedDate, syncStatus: "current" });
    return { ...stage, selectedDate: proposal.selectedDate, recommendedWindow: proposal.recommendedWindow, enabled: proposal.enabled };
  });
  const decision: GardenRecalculationDecision = { id: crypto.randomUUID(), at: new Date().toISOString(), reason: preview.reason, decision: "applied", changes: preview.changes.filter((item) => !item.locked).map(({ stageId, from, to }) => ({ stageId, from, to })) };
  if (plan.placementId) {
    const placement = loadGardenRecords(storage).placements.find(item => item.id === plan.placementId);
    if (placement?.status === "planned" && !placement.actualStartDate) {
      const start = stages.find(stage => ["direct-sow", "transplant", "sow-cover-crop"].includes(stage.stageId));
      const end = stages.find(stage => ["bed-release", "terminate-cover-crop"].includes(stage.stageId));
      changePlannedPlacement(placement.id, { plannedStartDate: start?.selectedDate ?? placement.plannedStartDate, plannedEndDate: end?.selectedDate ?? placement.plannedEndDate }, preview.reason, storage);
    }
  }
  return saveGardenPlan({ ...plan, stages, recalculationHistory: [...(plan.recalculationHistory ?? []), decision] }, storage);
}

export function cancelGardenPlanRecalculation(preview: RecalculationPreview, storage: Storage = localStorage) {
  const plan = loadGardenRecords(storage).plans.find((item) => item.id === preview.planId);
  if (!plan) throw new Error("Garden plan not found.");
  const decision: GardenRecalculationDecision = { id: crypto.randomUUID(), at: new Date().toISOString(), reason: preview.reason, decision: "cancelled", changes: preview.changes.map(({ stageId, from, to }) => ({ stageId, from, to })) };
  return saveGardenPlan({ ...plan, recalculationHistory: [...(plan.recalculationHistory ?? []), decision] }, storage);
}

export async function applyGardenWorkChange(preview: RecalculationPreview, proposals: StageProposal[], cancelPlan = false) {
  return productionDataPlatform.runAtomic(() => {
    const updated = applyGardenPlanRecalculation(preview, proposals);
    if (!cancelPlan) return updated;
    if (updated.placementId) {
      const placement = loadGardenRecords().placements.find(item => item.id === updated.placementId);
      if (placement?.status === "planned" && !placement.actualStartDate) changePlannedPlacement(placement.id, { status: "removed" }, "Unstarted crop plan cancelled.");
    }
    return saveGardenPlan({ ...updated, status: "cancelled" });
  });
}
