import { LocalApiError, localApiRequest } from "./localApi";
import type { DataTransactionResult } from "./dataPlatform";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { cachedParticipants, type Participant } from "./participants";
import { loadSessionAccount } from "./userAccounts";
import { ensureTaskSchedule, taskScheduleInput } from "./taskScheduleSync";
import { archiveSeries as archiveScheduleSeries, getSchedule, migrateSchedule, nextOccurrence, updateSchedule, type ScheduleItem } from "./scheduling";
import { createTask, prepareTask, prepareTaskUpdate, getTask, listTasks, replaceTasks } from "./taskRepository";
import type { LegacyTask } from "./taskDomain";
import { dateOnlyFromLocalDate } from "./canonicalValues";
import type { OperationSurface, Task, TaskAudit, TaskCompletion, TaskStatus, TaskVerification } from "./taskDomain";
import { recordActualGardenDate } from "./gardenCommitment";
import { allEvents, archiveEvent } from "./eventRepository";
import type { GardenPlanStage } from "./gardenRecords";
import { captureAssignmentSnapshots, completionSnapshots, taskLinkWarnings } from "./taskAssetLocation";
import { maintenanceReadingRequirement, recordMaintenanceCompletion, recordMaintenanceReopen, recordMeterReading, validateMaintenanceCompletion, type MeterReading } from "./maintenanceStorage";

export type OperationCode =
  | "actor-unavailable" | "inactive-actor" | "not-visible" | "unauthorized" | "missing-task"
  | "invalid-occurrence" | "duplicate-completion" | "invalid-state" | "self-verification"
  | "duplicate-verification" | "invalid-reopen" | "recurrence-conflict" | "archived-series"
  | "disabled-source" | "sync-failed";
export type OperationFailure = { ok: false; code: OperationCode; message: string };
export type OperationSuccess = { ok: true; task: Task; schedule: ReturnType<typeof getSchedule>; nextOccurrence: Task | null };
export type OperationResult = OperationFailure | OperationSuccess;
type Context = { actorId?: string | null; participants?: Participant[]; surface: OperationSurface; notes?: string; actualDurationMinutes?: number | null; checkedSteps?: string[]; reason?: string; maintenanceReading?: { kind: MeterReading["kind"]; value: number } | null };
const now = () => new Date().toISOString();
const localDate = (stamp: string) => { const value = new Date(stamp); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`; };
const audit = (action: string, actorId: string | null, detail = ""): TaskAudit => ({ id: crypto.randomUUID(), action, actorId, at: now(), detail });

function participantContext(context: Context) {
  const account = loadSessionAccount();
  const members = [...(context.participants ?? cachedParticipants())];
  const actorId = context.actorId === undefined ? account?.id ?? null : context.actorId;
  const actor = actorId ? members.find(member => member.id === actorId || member.accountId === actorId) ?? null : null;
  return { actorId: actor?.id ?? actorId, actor, members };
}
function fail(code: OperationCode, message: string): OperationFailure { return { ok: false, code, message }; }
export function canParticipantViewTask(task: Task, actor: Participant) {
  if (['employee', 'volunteer', 'contractor'].includes(actor.type)) return task.assigneeIds.includes(actor.id) || task.creatorId === actor.id;
  if (actor.type === 'dependent') return task.visibility === 'household' || task.assigneeIds.includes(actor.id) || task.creatorId === actor.id;
  if (actor.type === "owner" || actor.type === "adult") return true;
  return task.assigneeIds.includes(actor.id) || task.creatorId === actor.id;
}
function isManager(actor: Participant) { return actor.type === "owner" || actor.type === "adult"; }
export function usesServerTaskCompletion(task: Task) {
  return productionDataPlatform.state === "authoritative" && ["manual", "livestock", "poultry", "events", "homeschool", "garden", "property"].includes(task.source);
}
export function taskActionPermission(task: Task, context: Context, action: "complete" | "verify" | "reopen" | "edit" | "archive") {
  const { actorId, actor } = participantContext(context);
  if (!actorId || !actor) return fail("actor-unavailable", "Sign in with an available participant account to perform this action.");
  if (!actor.active) return fail("inactive-actor", "Inactive participants cannot perform new operational actions.");
  if (productionDataPlatform.isRestricted && action !== "complete") return fail("unauthorized", "Ask a manager to change or verify this work.");
  if (!(action === "complete" && usesServerTaskCompletion(task) && productionDataPlatform.canWriteOwner("tasks")) && (!productionDataPlatform.canWriteOwner("tasks") || !productionDataPlatform.canWriteOwner("scheduling"))) return fail("unauthorized", "This account cannot save linked task and calendar changes. Ask an owner to complete or update this task.");
  if (!canParticipantViewTask(task, actor)) return fail("not-visible", "This task is not visible to the acting participant.");
  if (action === "complete" && !(isManager(actor) || task.assigneeIds.includes(actor.id) || (!usesServerTaskCompletion(task) && !task.assigneeIds.length && task.visibility !== "private"))) return fail("unauthorized", "Only an assignee or manager can complete this task.");
  if (action === "complete" && !usesServerTaskCompletion(task)) { const warning = taskLinkWarnings(task, actor).find((item) => item.code === "asset-restricted" || item.code === "location-restricted"); if (warning) return fail("unauthorized", warning.message); }
  if (action === "verify") {
    const completion = task.completionHistory.at(-1);
    if (completion?.completedById === actor.id && !isManager(actor)) return fail("self-verification", "Dependents and workforce participants cannot verify their own work.");
    if (!isManager(actor)) return fail("unauthorized", "Only an owner or adult manager can verify completed work.");
  }
  if ((action === "reopen" || action === "edit" || action === "archive") && !(isManager(actor) || task.assigneeIds.includes(actor.id))) return fail("unauthorized", "You do not have permission to change this occurrence.");
  return { ok: true as const, actor };
}
const authorize = taskActionPermission;

// Manual entry uses the same participant authority as completion. Source-generated
// work continues to use its existing owning workflow and repository.
export function taskCreationPermission(context: Context = { surface: "tasks" }) {
  const { actor } = participantContext(context);
  if (!actor) return fail("actor-unavailable", "Sign in to create and complete homestead work.");
  if (!actor.active) return fail("inactive-actor", "This participant is inactive. Ask an owner to restore access.");
  if (!isManager(actor)) return fail("unauthorized", "An owner or adult manager can create tasks. You can complete work available to you.");
  return { ok: true as const, actor };
}

export function createManualTask(input: LegacyTask, context: Context) {
  const permission = taskCreationPermission(context);
  if (!permission.ok) throw new Error(permission.message);
  const task = createTask({ ...input, creatorId: permission.actor.id, source: "manual", dueDate: input.dueDate || dateOnlyFromLocalDate(), dueTime: input.dueTime || "", time: input.dueTime || "" });
  const linked = ensureTaskSchedule(task);
  if (!linked.ok) throw new Error(linked.message);
  return getTask(task.id) ?? task;
}

/** Create only this Task and its linked Schedule, without hydrating either history. */
export async function createManualTaskWork(input: LegacyTask, context: Context) {
  if (!productionDataPlatform.usesPagedWork) return productionDataPlatform.runAtomic(() => createManualTask(input, context));
  const permission = taskCreationPermission(context);
  if (!permission.ok) throw new Error(permission.message);
  const acknowledged = productionDataPlatform.cachedSourceRecord<Task>("tasks", "homestead.chores.v1", input.id);
  if (acknowledged) return acknowledged;
  const task = prepareTask({ ...input, creatorId: permission.actor.id, source: "manual", dueDate: input.dueDate || dateOnlyFromLocalDate(), dueTime: input.dueTime || "", time: input.dueTime || "" });
  const schedule = migrateSchedule({ ...taskScheduleInput(task), id: crypto.randomUUID() });
  const linked = { ...task, scheduleId: schedule.id };
  await productionDataPlatform.commitSourceRecords([
    { owner: "tasks", sourceKey: "homestead.chores.v1", recordType: "task", value: linked, expectedVersion: 0 },
    { owner: "scheduling", sourceKey: "hearthland.schedule.v2", recordType: "schedule", value: schedule, expectedVersion: 0 },
  ]);
  return linked;
}

export async function saveManualTaskWork(prior: Task, patch: Partial<Task>, expectedVersion: number, context: Context) {
  const permission = taskActionPermission(prior, context, "edit");
  if (!permission.ok) throw new Error(permission.message);
  if (!productionDataPlatform.usesPagedWork || prior.source !== "manual" || prior.generated || prior.sourceRecordId || !prior.scheduleId || !patch.dueDate || expectedVersion < 1) throw new Error("Open the complete workflow to change this task.");
  const schedule = await productionDataPlatform.fetchSourceRecord<ScheduleItem>("scheduling", "hearthland.schedule.v2", prior.scheduleId);
  const scheduleVersion = productionDataPlatform.recordVersion("scheduling", schedule.id);
  if (schedule.taskId !== prior.id || scheduleVersion === null) throw new Error("The task's linked schedule needs repair before editing.");
  const task = prepareTaskUpdate(prior, patch);
  const nextSchedule = migrateSchedule({ ...schedule, ...taskScheduleInput(task), id: schedule.id, points: schedule.points, createdAt: schedule.createdAt, updatedAt: new Date().toISOString() });
  await productionDataPlatform.commitSourceRecords([
    { owner: "tasks", sourceKey: "homestead.chores.v1", recordType: "task", value: task, expectedVersion },
    { owner: "scheduling", sourceKey: "hearthland.schedule.v2", recordType: "schedule", value: nextSchedule, expectedVersion: scheduleVersion },
  ]);
  return task;
}

export function taskNeedsCompletionDetails(task: Task) {
  return Boolean(task.primaryAssetId || task.checklist.length || task.verificationRequired || maintenanceReadingRequirement(task));
}
export function taskRequiresWorkForm(task: Task) {
  return usesServerTaskCompletion(task) || taskNeedsCompletionDetails(task);
}
function result(task: Task, next: Task | null): OperationSuccess {
  return { ok: true, task, schedule: task.scheduleId ? getSchedule(task.scheduleId) : null, nextOccurrence: next };
}
function nextRecurringTask(task: Task, actorId: string): { tasks: Task[]; current: Task; next: Task | null } | OperationFailure {
  const all = listTasks({});
  const withCurrent = all.map(item => item.id === task.id ? task : item);
  if (task.recurrence === "none" || task.seriesArchived || !task.sourceEnabled) return { tasks: withCurrent, current: task, next: null };
  const seriesId = task.seriesId ?? task.id;
  const existing = all.find(item => item.seriesId === seriesId && item.occurrenceNumber === task.occurrenceNumber + 1);
  if (existing) {
    if (existing.archived && !existing.done) {
      if (existing.auditHistory.at(-1)?.action !== "archived-after-reopen") return fail("recurrence-conflict", "The next occurrence was archived. Review the series before completing.");
      const restored = { ...existing, archived: false, status: "open" as const, updatedAt: now() };
      const current = { ...task, recurrenceGenerated: true };
      return { tasks: all.map(item => item.id === task.id ? current : item.id === restored.id ? restored : item), current, next: restored };
    }
    const current = { ...task, recurrenceGenerated: true };
    return { tasks: all.map(item => item.id === task.id ? current : item), current, next: existing };
  }
  if (task.recurrenceCount !== null && task.occurrenceNumber >= task.recurrenceCount) return { tasks: withCurrent, current: task, next: null };
  let dueDate: string;
  try {
    dueDate = nextOccurrence(task.dueDate, task.recurrence, task.recurrenceAnchorDay, task.recurrenceIntervalDays ?? 1);
  } catch {
    return fail("recurrence-conflict", "The recurrence rule is malformed.");
  }
  if (task.recurrenceEndDate && dueDate > task.recurrenceEndDate) return { tasks: withCurrent, current: task, next: null };
  const stamp = now();
  const next: Task = captureAssignmentSnapshots({
    ...task,
    id: crypto.randomUUID(),
    occurrenceId: crypto.randomUUID(),
    seriesId,
    occurrenceNumber: task.occurrenceNumber + 1,
    dueDate,
    done: false,
    status: "open",
    archived: false,
    recurrenceGenerated: false,
    scheduleId: null,
    completedAt: null,
    completedById: null,
    completionHistory: [],
    durationAdjustments: [],
    verificationState: task.verificationRequired ? "not_required" : "not_required",
    verificationHistory: [],
    assignmentAssetSnapshot: null,
    assignmentLocationSnapshot: null,
    assignmentCapturedAt: null,
    auditHistory: [audit("occurrence-generated", actorId, `Generated from ${task.occurrenceId}`)],
    createdAt: stamp,
    updatedAt: stamp,
    generated: true,
  });
  const current = { ...task, recurrenceGenerated: true, seriesId, updatedAt: stamp };
  return { tasks: all.map(item => item.id === task.id ? current : item).concat(next), current, next };
}
function persistWithSchedule(tasks: Task[], task: Task, next: Task | null): OperationResult {
  const previous = listTasks({});
  replaceTasks(tasks);
  const linked = ensureTaskSchedule(task.id);
  if (!linked.ok) {
    replaceTasks(previous);
    return fail("sync-failed", linked.message);
  }
  if (next) {
    const nextLinked = ensureTaskSchedule(next.id);
    if (!nextLinked.ok) {
      replaceTasks(previous);
      return fail("sync-failed", nextLinked.message);
    }
  }
  const saved = getTask(task.id) ?? task;
  return result(saved, next ? getTask(next.id) : null);
}
function preserveGardenActualDate(task: Task, stamp: string, operation: OperationResult) {
  if (operation.ok && task.source === "garden" && task.sourceRecordId && task.sourceRoutineId) {
    try { recordActualGardenDate(task.sourceRecordId, task.sourceRoutineId as GardenPlanStage["stageId"], localDate(stamp)); } catch { /* legacy Garden tasks may reference an area instead of a plan */ }
  }
  return operation;
}
function preserveMaintenanceCompletion(operation: OperationResult): OperationResult { if (!operation.ok) return operation; const recorded = recordMaintenanceCompletion(operation.task); return recorded.ok ? operation : fail("invalid-state", recorded.message); }

const pendingCompletions = new Map<string, { signature: string; body: object }>();
export async function completeTaskWork(taskId: string, context: Context): Promise<OperationResult> {
  let task: Task | null;
  try { task = getTask(taskId); }
  catch (cause) {
    if (cause instanceof Error) return fail("sync-failed", cause.message);
    try { await productionDataPlatform.ensureWorkOwners(); task = getTask(taskId); }
    catch (error) { return fail("sync-failed", error instanceof Error ? error.message : "These records are still loading. Wait before saving changes."); }
  }
  if (!task) return fail("missing-task", "The task is unavailable.");
  if (!usesServerTaskCompletion(task)) {
    try {
      await productionDataPlatform.ensureWorkOwners();
      return await productionDataPlatform.runAtomic(() => {
        const operation = completeTaskOccurrence(taskId, context);
        if (!operation.ok) throw new Error(operation.message);
        return operation;
      });
    } catch (cause) { return fail("sync-failed", cause instanceof Error ? cause.message : "Could not save the linked work."); }
  }
  await productionDataPlatform.flush();
  const evidence = { taskId, notes: context.notes?.trim() ?? "", actualDurationMinutes: context.actualDurationMinutes ?? null, checkedSteps: context.checkedSteps ?? [], surface: context.surface, ...(["garden", "property"].includes(task.source) ? { completedLocalDate: dateOnlyFromLocalDate(), ...(context.maintenanceReading ? { maintenanceReading: context.maintenanceReading } : {}) } : {}) };
  const signature = JSON.stringify(evidence);
  const accountId = loadSessionAccount()?.id;
  const pendingKey = `${accountId}:${taskId}`;
  const prior = pendingCompletions.get(pendingKey);
  if (prior && prior.signature !== signature) return fail("sync-failed", "Retry the previous completion unchanged before submitting different details.");
  const pending = prior ?? { signature, body: { ...evidence, operationId: crypto.randomUUID(), expectedVersion: productionDataPlatform.recordVersion("tasks", taskId) } };
  pendingCompletions.set(pendingKey, pending);
  let response: DataTransactionResult;
  try { response = await localApiRequest<DataTransactionResult>("/api/tasks/complete", { method: "POST", body: JSON.stringify(pending.body) }); }
  catch (error) { if (error instanceof LocalApiError && error.status && error.status >= 400 && error.status < 500) pendingCompletions.delete(pendingKey); throw error; }
  if (loadSessionAccount()?.id !== accountId) throw new Error("The account changed. Refresh to view its work.");
  productionDataPlatform.acceptCommandResult(response);
  pendingCompletions.delete(pendingKey);
  const saved = getTask(taskId);
  return saved ? result(saved, null) : fail("missing-task", "Completion saved, but the task needs a refresh.");
}

export function completeTaskOccurrence(taskId: string, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected task occurrence could not be found.");
  if (usesServerTaskCompletion(task)) return fail("sync-failed", "Complete this task through the work form to save its linked records together.");
  const permission = authorize(task, context, "complete");
  if (!permission.ok) return permission;
  if (task.archived || task.status === "archived" || task.status === "cancelled") return fail("invalid-state", "Archived or cancelled work cannot be completed.");
  if (task.done || task.status === "completed" || task.status === "awaiting_verification") return fail("duplicate-completion", "This occurrence has already been completed or submitted.");
  if (task.checklist.some(step => !context.checkedSteps?.includes(step))) return fail("invalid-state", "Confirm each listed work step before completing this task.");
  const readingRequirement = maintenanceReadingRequirement(task);
  if (context.maintenanceReading) {
    if (!readingRequirement || context.maintenanceReading.kind !== readingRequirement.kind) return fail("invalid-state", "The submitted meter reading does not match this maintenance plan.");
    const reading = recordMeterReading(readingRequirement.assetId, readingRequirement.kind, context.maintenanceReading.value, null, task.id);
    if (!reading.ok) return fail("invalid-state", reading.message);
  }
  const maintenanceValidation = validateMaintenanceCompletion(task);
  if (!maintenanceValidation.ok) return fail("invalid-state", maintenanceValidation.message);
  const stamp = now();
  const snapshots = completionSnapshots(task);
  const resultingState: TaskStatus = task.verificationRequired ? "awaiting_verification" : "completed";
  const completion: TaskCompletion = {
    id: crypto.randomUUID(),
    taskId: task.id,
    occurrenceId: task.occurrenceId,
    seriesId: task.seriesId,
    completedAt: stamp,
    completedById: permission.actor.id,
    previousState: task.status,
    resultingState,
    source: context.surface,
    notes: context.notes?.trim() ?? "",
    actualDurationMinutes: context.actualDurationMinutes ?? null,
    checkedSteps: [...task.checklist],
    verificationState: task.verificationRequired ? "awaiting" : "not_required",
    assetSnapshot: snapshots.assetSnapshot,
    locationSnapshot: snapshots.locationSnapshot,
    locationResolutionSource: snapshots.locationResolutionSource,
    audit: { createdAt: stamp },
  };
  let completed: Task = {
    ...task,
    done: !task.verificationRequired,
    status: resultingState,
    verificationState: task.verificationRequired ? "awaiting" : "not_required",
    completedAt: stamp,
    completedById: permission.actor.id,
    derivedCurrentLocationId: snapshots.derivedCurrentLocationId,
    locationResolutionSource: snapshots.locationResolutionSource,
    completionHistory: [...task.completionHistory, completion],
    auditHistory: [...task.auditHistory, audit("completed", permission.actor.id, context.surface)],
    updatedAt: stamp,
  };
  if (task.verificationRequired) {
    const tasks = listTasks({}).map(item => item.id === task.id ? completed : item);
    return preserveMaintenanceCompletion(preserveGardenActualDate(task, stamp, persistWithSchedule(tasks, completed, null)));
  }
  const advanced = nextRecurringTask(completed, permission.actor.id);
  if ("ok" in advanced) return advanced;
  completed = advanced.current;
  return preserveMaintenanceCompletion(preserveGardenActualDate(task, stamp, persistWithSchedule(advanced.tasks, completed, advanced.next)));
}

export function approveTaskCompletion(taskId: string, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected task occurrence could not be found.");
  const permission = authorize(task, context, "verify");
  if (!permission.ok) return permission;
  if (task.status !== "awaiting_verification" || task.verificationState !== "awaiting") return fail("duplicate-verification", "This completion is not awaiting approval.");
  const completion = task.completionHistory.at(-1);
  if (!completion) return fail("invalid-state", "No completion submission is available to verify.");
  const stamp = now();
  const verification: TaskVerification = { id: crypto.randomUUID(), completionId: completion.id, taskId: task.id, occurrenceId: task.occurrenceId, decision: "approved", decidedById: permission.actor.id, decidedAt: stamp, reason: context.reason?.trim() ?? "", previousState: task.status, resultingState: "completed" };
  let approved: Task = { ...task, done: true, status: "completed", verificationState: "approved", verificationHistory: [...task.verificationHistory, verification], auditHistory: [...task.auditHistory, audit("verification-approved", permission.actor.id)], updatedAt: stamp };
  const advanced = nextRecurringTask(approved, permission.actor.id);
  if ("ok" in advanced) return advanced;
  approved = advanced.current;
  return preserveMaintenanceCompletion(persistWithSchedule(advanced.tasks, approved, advanced.next));
}

export function rejectTaskCompletion(taskId: string, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected task occurrence could not be found.");
  const permission = authorize(task, context, "verify");
  if (!permission.ok) return permission;
  if (task.status !== "awaiting_verification" || task.verificationState !== "awaiting") return fail("duplicate-verification", "This completion is not awaiting a verification decision.");
  const completion = task.completionHistory.at(-1);
  if (!completion) return fail("invalid-state", "No completion submission is available to reject.");
  const stamp = now();
  const verification: TaskVerification = { id: crypto.randomUUID(), completionId: completion.id, taskId: task.id, occurrenceId: task.occurrenceId, decision: "rejected", decidedById: permission.actor.id, decidedAt: stamp, reason: context.reason?.trim() ?? "", previousState: task.status, resultingState: "needs_rework" };
  const rejected: Task = { ...task, done: false, status: "needs_rework", verificationState: "rejected", completedAt: null, completedById: null, verificationHistory: [...task.verificationHistory, verification], auditHistory: [...task.auditHistory, audit("verification-rejected", permission.actor.id, verification.reason)], updatedAt: stamp };
  return persistWithSchedule(listTasks({}).map(item => item.id === task.id ? rejected : item), rejected, null);
}

export function reopenTaskOccurrence(taskId: string, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected task occurrence could not be found.");
  const permission = authorize(task, context, "reopen");
  if (!permission.ok) return permission;
  if (!task.done && task.status !== "awaiting_verification") return fail("invalid-reopen", "This occurrence is already actionable.");
  const all = listTasks({});
  const recurringFuture = task.seriesId ? all.find(item => item.seriesId === task.seriesId && item.occurrenceNumber === task.occurrenceNumber + 1 && !item.archived) : null;
  const maintenanceFuture = task.source === "property" && task.sourceRoutineId ? all.find(item => item.id !== task.id && item.sourceRoutineId === task.sourceRoutineId && item.generated && !item.done && !item.archived) : null;
  const future = recurringFuture ?? maintenanceFuture;
  const futureEvents = maintenanceFuture ? allEvents().filter(event => !event.archived && event.generated && event.linkedTaskIds.includes(maintenanceFuture.id)) : [];
  if (futureEvents.some(event => event.userOverriddenFields.length > 0)) return fail("recurrence-conflict", "The next maintenance event was manually modified. Resolve it before reopening this occurrence.");
  if (future && !future.done && (future.userOverriddenFields.length > 0 || !future.generated)) return fail("recurrence-conflict", "The next occurrence was manually modified. Resolve it before reopening this occurrence.");
  const stamp = now();
  const reopened: Task = { ...task, done: false, status: "open", verificationState: "not_required", completedAt: null, completedById: null, recurrenceGenerated: future?.done ? task.recurrenceGenerated : false, auditHistory: [...task.auditHistory, audit("reopened", permission.actor.id, context.reason?.trim() ?? "")], updatedAt: stamp };
  const next = all.map(item => item.id === task.id ? reopened : future && item.id === future.id && !future.done ? { ...item, archived: true, status: "archived" as const, auditHistory: [...item.auditHistory, audit("archived-after-reopen", permission.actor.id)] } : item);
  const operation = persistWithSchedule(next, reopened, null);
  if (operation.ok && future && !future.done && future.scheduleId) { const schedule = getSchedule(future.scheduleId); if (schedule) updateSchedule(schedule.id, { archived: true, state: "archived" }); }
  if (operation.ok) for (const event of futureEvents) archiveEvent(event.id);
  if (operation.ok) recordMaintenanceReopen(operation.task, context.reason);
  return operation;
}

export function effectiveCompletionDuration(task: Task, completionId: string) { const completion = task.completionHistory.find((item) => item.id === completionId), adjustment = [...task.durationAdjustments].reverse().find((item) => item.completionId === completionId); return adjustment?.adjustedMinutes ?? completion?.actualDurationMinutes ?? null; }

export function adjustTaskCompletionDuration(taskId: string, completionId: string, minutes: number, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected task occurrence could not be found.");
  const { actorId, actor } = participantContext(context);
  if (!actorId || !actor) return fail("actor-unavailable", "Sign in with an available participant account to adjust duration.");
  if (!actor.active) return fail("inactive-actor", "Inactive participants cannot adjust operational records.");
  if (!isManager(actor)) return fail("unauthorized", "Only an owner or adult manager can adjust recorded duration.");
  const completion = task.completionHistory.find((item) => item.id === completionId);
  if (!completion) return fail("invalid-state", "The completion record is unavailable.");
  if (!Number.isFinite(minutes) || minutes < 0 || !Number.isInteger(minutes)) return fail("invalid-state", "Adjusted duration must be non-negative whole minutes.");
  if (!context.reason?.trim()) return fail("invalid-state", "A reason is required for a duration adjustment.");
  const adjusted = { ...task, durationAdjustments: [...task.durationAdjustments, { id: crypto.randomUUID(), completionId, previousMinutes: effectiveCompletionDuration(task, completionId), adjustedMinutes: minutes, reason: context.reason.trim(), adjustedById: actor.id, adjustedAt: now() }], auditHistory: [...task.auditHistory, audit("duration-adjusted", actor.id, context.reason.trim())], updatedAt: now() };
  return persistWithSchedule(listTasks({}).map((item) => item.id === task.id ? adjusted : item), adjusted, null);
}

export function editTaskOccurrence(taskId: string, patch: Partial<Task>, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected occurrence could not be found.");
  const permission = authorize(task, context, "edit");
  if (!permission.ok) return permission;
  const changed = Object.keys(patch);
  const edited = { ...task, ...patch, id: task.id, occurrenceId: task.occurrenceId, completionHistory: task.completionHistory, verificationHistory: task.verificationHistory, userOverriddenFields: [...new Set([...task.userOverriddenFields, ...changed])], auditHistory: [...task.auditHistory, audit("occurrence-edited", permission.actor.id, changed.join(","))], updatedAt: now() };
  return persistWithSchedule(listTasks({}).map(item => item.id === task.id ? edited : item), edited, null);
}
export function editTaskFuture(taskId: string, patch: Partial<Task>, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected occurrence could not be found.");
  const permission = authorize(task, context, "edit");
  if (!permission.ok) return permission;
  const all = listTasks({});
  const changed = Object.keys(patch);
  const next = all.map(item => item.seriesId === task.seriesId && item.occurrenceNumber >= task.occurrenceNumber && !item.done && !item.archived ? {
    ...item, ...Object.fromEntries(Object.entries(patch).filter(([key]) => !item.userOverriddenFields.includes(key))), completionHistory: item.completionHistory, verificationHistory: item.verificationHistory, auditHistory: [...item.auditHistory, audit("future-series-edited", permission.actor.id, changed.join(","))], updatedAt: now()
  } as Task : item);
  const edited = next.find(item => item.id === task.id)!;
  replaceTasks(next);
  next.filter(item => item.seriesId === task.seriesId && !item.archived).forEach(item => ensureTaskSchedule(item));
  return result(edited, null);
}
export function deleteTaskOccurrence(taskId: string, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected occurrence could not be found.");
  const permission = authorize(task, context, "archive");
  if (!permission.ok) return permission;
  if (task.done) return fail("invalid-state", "Completed occurrences are preserved as history.");
  const archived = { ...task, archived: true, status: "archived" as const, auditHistory: [...task.auditHistory, audit("occurrence-deleted", permission.actor.id)], updatedAt: now() };
  return persistWithSchedule(listTasks({}).map(item => item.id === task.id ? archived : item), archived, null);
}
export function archiveTaskSeries(taskId: string, context: Context): OperationResult {
  const task = getTask(taskId);
  if (!task) return fail("missing-task", "The selected occurrence could not be found.");
  const permission = authorize(task, context, "archive");
  if (!permission.ok) return permission;
  if (!task.seriesId) return deleteTaskOccurrence(taskId, context);
  const next = listTasks({}).map(item => item.seriesId === task.seriesId && !item.done && item.occurrenceNumber >= task.occurrenceNumber ? { ...item, archived: true, status: "archived" as const, seriesArchived: true, auditHistory: [...item.auditHistory, audit("series-archived", permission.actor.id)], updatedAt: now() } : item);
  replaceTasks(next);
  archiveScheduleSeries(task.seriesId, task.dueDate);
  return result(next.find(item => item.id === task.id)!, null);
}
