import { loadChores, saveChores } from "./choreStorage";
import { migrateTask, type LegacyTask, type Task, type TaskPriority } from "./taskDomain";
import { assertCapabilityAvailable } from "./navigationEligibility";
import { loadSessionAccount } from "./userAccounts";
import { captureAssignmentSnapshots, refreshTaskLinks } from "./taskAssetLocation";
import { productionDataPlatform } from "./dataPlatformRuntime";

export type TaskFilter = {
  archived?: boolean;
  done?: boolean;
  status?: Task["status"];
  assigneeId?: string;
  unassigned?: boolean;
  source?: Task["source"];
  categoryId?: string;
  priority?: TaskPriority;
  recurring?: boolean;
  generated?: boolean;
  from?: string;
  to?: string;
  assetId?: string;
  locationId?: string;
};
const read = () => loadChores([]).map(refreshTaskLinks);
export function replaceTasks(tasks: Task[]) {
  saveChores(tasks.map(task => migrateTask(task)));
  return tasks;
}
export function listTasks(filter: TaskFilter = {}) {
  return read().filter(task =>
    (filter.archived === undefined || task.archived === filter.archived) &&
    (filter.done === undefined || task.done === filter.done) &&
    (!filter.status || task.status === filter.status) &&
    (!filter.assigneeId || task.assigneeIds.includes(filter.assigneeId)) &&
    (!filter.unassigned || !task.assigneeIds.length) &&
    (!filter.source || task.source === filter.source) &&
    (!filter.categoryId || task.categoryId === filter.categoryId) &&
    (!filter.priority || task.priority === filter.priority) &&
    (filter.recurring === undefined || (task.recurrence !== "none") === filter.recurring) &&
    (filter.generated === undefined || task.generated === filter.generated) &&
    (!filter.from || task.dueDate >= filter.from) &&
    (!filter.to || task.dueDate <= filter.to) &&
    (!filter.assetId || task.primaryAssetId === filter.assetId || task.relatedAssetIds.includes(filter.assetId)) &&
    (!filter.locationId || task.derivedCurrentLocationId === filter.locationId || task.explicitLocationId === filter.locationId)
  );
}
export const getTask = (id: string) => {
  const cached = productionDataPlatform.cachedSourceRecord<Task>("tasks", "homestead.chores.v1", id);
  return cached ? refreshTaskLinks(migrateTask(cached)) : read().find(task => task.id === id) ?? null;
};
export const getTaskBySchedule = (id: string) => read().find(task => task.scheduleId === id) ?? null;
export const getTaskByOccurrence = (occurrenceId: string) => read().find(task => task.occurrenceId === occurrenceId) ?? null;
export const getTaskByDedupKey = (dedupKey: string) => read().filter(task => task.dedupKey === dedupKey).sort((a, b) => a.occurrenceNumber - b.occurrenceNumber || a.createdAt.localeCompare(b.createdAt))[0] ?? null;

export function prepareTask(input: LegacyTask) {
  assertCapabilityAvailable("capability.task-lifecycle", loadSessionAccount());
  if (!input.title.trim()) throw new Error("Task title is required.");
  return captureAssignmentSnapshots(migrateTask(input));
}
export function createTask(input: LegacyTask) {
  const task = prepareTask(input);
  const existing = task.dedupKey ? getTaskByDedupKey(task.dedupKey) : null;
  if (existing) return existing;
  const tasks = read();
  if (tasks.some(item => item.id === task.id || item.occurrenceId === task.occurrenceId)) return tasks.find(item => item.id === task.id || item.occurrenceId === task.occurrenceId)!;
  saveChores([...tasks, task]);
  return task;
}
export function prepareTaskUpdate(task: Task, patch: Partial<Task>) {
  if (patch.title !== undefined && !patch.title.trim()) throw new Error("Task title is required.");
  return captureAssignmentSnapshots(migrateTask({
    ...task,
    ...patch,
    id: task.id,
    occurrenceId: task.occurrenceId,
    completionHistory: task.completionHistory,
    verificationHistory: task.verificationHistory,
    auditHistory: task.auditHistory,
    assignmentAssetSnapshot: task.assignmentAssetSnapshot,
    assignmentLocationSnapshot: task.assignmentLocationSnapshot,
    assignmentCapturedAt: task.assignmentCapturedAt,
    updatedAt: new Date().toISOString(),
  }));
}
export function updateTask(id: string, patch: Partial<Task>) {
  if (patch.title !== undefined && !patch.title.trim()) throw new Error("Task title is required.");
  const next = read().map(task => task.id === id ? prepareTaskUpdate(task, patch) : task);
  saveChores(next);
  return next.find(task => task.id === id) ?? null;
}
export function saveOperationalTask(task: Task) {
  const next = read().map(item => item.id === task.id ? migrateTask(task) : item);
  if (!next.some(item => item.id === task.id)) next.push(migrateTask(task));
  saveChores(next);
  return task;
}
export const archiveTask = (id: string) => updateTask(id, { archived: true, status: "archived", seriesArchived: true });
export const restoreTask = (id: string) => updateTask(id, { archived: false, status: "open", seriesArchived: false });
export function removeTask(id: string) {
  const task = getTask(id);
  if (!task) return { ok: false as const, reason: "missing" };
  if (task.done || task.completionHistory.length || task.verificationHistory.length || task.generated || task.sourceRecordId) return { ok: false as const, reason: "history-protected" };
  saveChores(read().filter(item => item.id !== id));
  return { ok: true as const };
}
