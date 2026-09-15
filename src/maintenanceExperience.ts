import { dateOnlyFromLocalDate } from "./canonicalValues";
import { loadAssets } from "./assetStorage";
import { allEvents, archiveEvent } from "./eventRepository";
import { listMaintenancePlans, listMeterReadings, maintenanceState, synchronizeMaintenancePlan, type MaintenancePlan } from "./maintenanceStorage";
import type { Participant } from "./participants";
import { getScheduleByTask } from "./scheduling";
import { ensureTaskSchedule, repairTaskScheduleLinks } from "./taskScheduleSync";
import { canParticipantViewTask } from "./taskOperations";
import { listTasks, updateTask } from "./taskRepository";

export type MaintenanceForecast = { state: "disabled" | "scheduled" | "upcoming" | "overdue" | "awaiting-verification"; nextDueDate: string | null; nextDueValue: number | null; latestValue: number | null; remainingUnits: number | null; estimatedDueDate: string | null; estimateLabel: string | null };
const daysBetween = (a: string, b: string) => Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 86400000);

export function maintenanceForecast(plan: MaintenancePlan, today = dateOnlyFromLocalDate(new Date())): MaintenanceForecast {
  const task = listTasks({}).find((item) => item.sourceRoutineId === plan.id && !item.archived && !item.done);
  const kind = plan.intervalType === "hours" ? "hours" : plan.intervalType === "mileage" ? "mileage" : plan.intervalType === "usage" ? "usage" : null;
  const readings = kind ? listMeterReadings(plan.assetId).filter((item) => item.kind === kind) : [];
  const latest = readings.at(-1) ?? null, remainingUnits = plan.nextDueValue !== null && latest ? Math.max(0, plan.nextDueValue - latest.value) : null;
  let estimatedDueDate: string | null = null;
  if (remainingUnits !== null && readings.length >= 2) {
    const first = readings[0], elapsed = daysBetween(first.recordedAt, latest!.recordedAt), used = latest!.value - first.value;
    if (elapsed > 0 && used > 0) { const estimate = new Date(latest!.recordedAt); estimate.setDate(estimate.getDate() + Math.ceil(remainingUnits / (used / elapsed))); estimatedDueDate = estimate.toISOString().slice(0, 10); }
  }
  const linkedAsset = loadAssets().find((item) => item.id === plan.assetId);
  const enabled = plan.enabled && !plan.archivedAt && !linkedAsset?.archivedAt && linkedAsset?.lifecycleStatus !== "retired";
  const state = !enabled ? "disabled" : task?.status === "awaiting_verification" ? "awaiting-verification" : maintenanceState(plan, today);
  return { state, nextDueDate: plan.nextDueDate, nextDueValue: plan.nextDueValue, latestValue: latest?.value ?? null, remainingUnits, estimatedDueDate, estimateLabel: estimatedDueDate ? "Estimated from recorded usage history; not guaranteed." : null };
}

export function maintenanceReminderAt(plan: MaintenancePlan) {
  if (!plan.enabled || !plan.nextDueDate || plan.reminderMinutes === null) return null;
  const due = new Date(`${plan.nextDueDate}T${plan.dueTime || "00:00"}:00`);
  if (Number.isNaN(due.getTime())) return null;
  return new Date(due.getTime() - plan.reminderMinutes * 60000).toISOString();
}

export function maintenanceSurfaceRecord(plan: MaintenancePlan) {
  const task = listTasks({}).find((item) => item.sourceRoutineId === plan.id && !item.archived && !item.done) ?? null;
  const schedule = task ? getScheduleByTask(task.id) : null;
  const event = allEvents().find((item) => item.sourceRoutineId === plan.id && !item.archived) ?? null;
  return { plan, forecast: maintenanceForecast(plan), task, schedule, event, taskState: task?.status ?? null, calendarState: task?.status ?? null };
}

export function authorizedMaintenanceOverview(actor: Participant | null, limit = 6) {
  return listMaintenancePlans(undefined, false).map(maintenanceSurfaceRecord).filter((item) => {
    if (!actor) return false;
    if (actor.type === "owner" || actor.type === "adult") return true;
    return item.task ? canParticipantViewTask(item.task, actor) : false;
  }).filter((item) => ["upcoming", "overdue", "awaiting-verification"].includes(item.forecast.state)).sort((a, b) => {
    const rank = (state: MaintenanceForecast["state"]) => state === "overdue" ? 0 : state === "awaiting-verification" ? 1 : 2;
    return rank(a.forecast.state) - rank(b.forecast.state) || (a.plan.nextDueDate ?? "9999").localeCompare(b.plan.nextDueDate ?? "9999");
  }).slice(0, limit);
}

export function repairMaintenanceLinks() {
  const plans = listMaintenancePlans(), planIds = new Set(plans.map((item) => item.id)), repaired: string[] = [], conflicts: Array<{ code: "modified-duplicate" | "orphan-source"; recordId: string; message: string }> = [];
  plans.forEach((plan) => { const result = synchronizeMaintenancePlan(plan); if (result.ok) repaired.push(plan.id); });
  const activeByPlan = new Map<string, ReturnType<typeof listTasks>>();
  for (const task of listTasks({})) {
    if (task.source !== "property" || !task.sourceRoutineId?.startsWith("maintenance-plan:")) continue;
    if (!planIds.has(task.sourceRoutineId)) {
      if (task.userOverriddenFields.length) conflicts.push({ code: "orphan-source", recordId: task.id, message: "Orphan maintenance Task was modified and requires manual resolution." });
      else { updateTask(task.id, { archived: true, status: "archived", sourceEnabled: false, syncStatus: "disabled" }); ensureTaskSchedule(task.id); repaired.push(task.id); }
      continue;
    }
    if (!task.done && !task.archived) activeByPlan.set(task.sourceRoutineId, [...(activeByPlan.get(task.sourceRoutineId) ?? []), task]);
  }
  for (const [planId, tasks] of activeByPlan) if (tasks.length > 1) {
    const plan = plans.find((item) => item.id === planId)!;
    const canonicalKey = ["property", plan.assetId, plan.id, String(plan.generation), "actionable"].join(":");
    const canonical = tasks.find((task) => task.dedupKey === canonicalKey) ?? [...tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    const ordered = [canonical, ...tasks.filter((task) => task.id !== canonical.id)];
    for (const duplicate of ordered.slice(1)) {
      if (duplicate.userOverriddenFields.length) conflicts.push({ code: "modified-duplicate", recordId: duplicate.id, message: `Modified future occurrence for ${planId} requires manual resolution.` });
      else { updateTask(duplicate.id, { archived: true, status: "archived", sourceEnabled: false, syncStatus: "disabled" }); ensureTaskSchedule(duplicate.id); repaired.push(duplicate.id); }
    }
  }
  for (const event of allEvents()) if (event.source === "property" && event.sourceRoutineId?.startsWith("maintenance-plan:") && !planIds.has(event.sourceRoutineId) && !event.archived) { archiveEvent(event.id); repaired.push(event.id); }
  repaired.push(...repairTaskScheduleLinks());
  return { repaired: [...new Set(repaired)], conflicts };
}
