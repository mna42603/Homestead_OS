import { hasPatchChanges } from "./recordPatch";
import { getSchedule, getScheduleByTask, loadSchedule, archiveSchedule, createSchedule, updateSchedule, type CreateSchedule } from "./scheduling";
import { getTask, getTaskBySchedule, listTasks, updateTask } from "./taskRepository";
import type { Task } from "./taskDomain";

export type SyncResult<T> = { ok: true; value: T } | { ok: false; code: "orphan-link" | "incomplete-write" | "missing-task" | "missing-schedule"; message: string };

export function taskScheduleInput(task: Task): CreateSchedule {
  return {
      taskId: task.id,
      occurrenceId: task.occurrenceId,
      occurrenceNumber: task.occurrenceNumber,
      title: task.title,
      description: task.description,
      category: task.categoryId,
      dueDate: task.dueDate,
      time: task.dueTime,
      timeZone: task.timeZone,
      recurrence: task.recurrence,
      recurrenceAnchorDay: task.recurrenceAnchorDay,
      intervalDays: task.recurrenceIntervalDays,
      recurrenceEndDate: task.recurrenceEndDate,
      recurrenceCount: task.recurrenceCount,
      reminderMinutes: task.reminderMinutes,
      assigneeIds: task.assigneeIds,
      source: task.source,
      sourceRecordId: task.sourceRecordId,
      sourceRoutineId: task.sourceRoutineId,
      dedupKey: task.dedupKey ? task.dedupKey + ":schedule" : null,
      sourceEnabled: task.sourceEnabled,
      generated: task.generated,
      seriesId: task.seriesId,
      state: task.status === "completed" ? "completed" : task.status === "awaiting_verification" ? "awaiting_verification" : task.status === "needs_rework" ? "needs_rework" : "open",
      archived: task.archived,
      completedAt: task.completedAt,
      completedById: task.completedById,
      points: 0,
      householdVisible: task.visibility === "household",
      userOverriddenFields: task.userOverriddenFields,
    };
}

export function ensureTaskSchedule(taskOrId: Task | string): SyncResult<{ task: Task; scheduleId: string | null }> {
  const task = typeof taskOrId === "string" ? getTask(taskOrId) : taskOrId;
  if (!task) return { ok: false, code: "missing-task", message: "The task occurrence could not be found." };
  if (!task.dueDate || task.archived) {
    const linked = task.scheduleId ? getSchedule(task.scheduleId) : getScheduleByTask(task.id);
    if (linked && !linked.archived) archiveSchedule(linked.id);
    if (task.scheduleId) updateTask(task.id, { scheduleId: null });
    return { ok: true, value: { task: getTask(task.id) ?? task, scheduleId: null } };
  }
  let schedule = task.scheduleId ? getSchedule(task.scheduleId) : getScheduleByTask(task.id);
  if (!schedule) {
    schedule = createSchedule(taskScheduleInput(task));
  } else {
    const patch: Parameters<typeof updateSchedule>[1] = {
      taskId: task.id,
      occurrenceId: task.occurrenceId,
      title: task.title,
      description: task.description,
      category: task.categoryId,
      dueDate: task.dueDate,
      time: task.dueTime,
      timeZone: task.timeZone,
      recurrence: task.recurrence,
      recurrenceAnchorDay: task.recurrenceAnchorDay,
      intervalDays: task.recurrenceIntervalDays,
      recurrenceEndDate: task.recurrenceEndDate,
      recurrenceCount: task.recurrenceCount,
      reminderMinutes: task.reminderMinutes,
      assigneeIds: task.assigneeIds,
      archived: task.archived,
      sourceEnabled: task.sourceEnabled,
      state: task.status === "completed" ? "completed" : task.status === "awaiting_verification" ? "awaiting_verification" : task.status === "needs_rework" ? "needs_rework" : task.archived ? "archived" : "open",
      completedAt: task.completedAt,
      completedById: task.completedById,
    };
    if (hasPatchChanges(schedule, patch)) schedule = updateSchedule(schedule.id, patch);
  }
  if (!task.scheduleId || task.scheduleId !== schedule?.id) updateTask(task.id, { scheduleId: schedule?.id ?? null });
  const saved = getTask(task.id);
  if (!schedule || !saved?.scheduleId) return { ok: false, code: "incomplete-write", message: "The linked calendar write is incomplete and can be repaired." };
  return { ok: true, value: { task: saved, scheduleId: schedule.id } };
}

export function syncScheduleTimingToTask(scheduleId: string): SyncResult<Task> {
  const schedule = getSchedule(scheduleId);
  if (!schedule) return { ok: false, code: "missing-schedule", message: "The calendar occurrence could not be found." };
  const task = schedule.taskId ? getTask(schedule.taskId) : getTaskBySchedule(schedule.id);
  if (!task) return { ok: false, code: "orphan-link", message: "This calendar occurrence is no longer linked to a task." };
  const saved = updateTask(task.id, {
    title: schedule.title,
    dueDate: schedule.dueDate,
    dueTime: schedule.time,
    time: schedule.time,
    timeZone: schedule.timeZone,
    categoryId: schedule.category,
    recurrence: schedule.recurrence,
    recurrenceAnchorDay: schedule.recurrenceAnchorDay,
    recurrenceIntervalDays: schedule.intervalDays,
    recurrenceEndDate: schedule.recurrenceEndDate,
    recurrenceCount: schedule.recurrenceCount,
    reminderMinutes: schedule.reminderMinutes,
    scheduleId: schedule.id,
    archived: schedule.archived,
    userOverriddenFields: [...new Set([...task.userOverriddenFields, "schedule"])],
  });
  return saved ? { ok: true, value: saved } : { ok: false, code: "incomplete-write", message: "The task timing update could not be persisted." };
}

export function archiveLinkedSchedule(taskId: string) {
  const task = getTask(taskId);
  const schedule = task?.scheduleId ? getSchedule(task.scheduleId) : getScheduleByTask(taskId);
  if (schedule) archiveSchedule(schedule.id);
  return schedule?.id ?? null;
}

export function repairTaskScheduleLinks() {
  const repairs: string[] = [];
  for (const task of listTasks({})) {
    if (!task.dueDate || task.archived) continue;
    const result = ensureTaskSchedule(task);
    if (result.ok) repairs.push(task.id);
  }
  for (const schedule of loadSchedule()) {
    if (schedule.taskId && !getTask(schedule.taskId) && !schedule.completedAt && !schedule.archived) {
      archiveSchedule(schedule.id);
      repairs.push(schedule.id);
    }
  }
  return repairs;
}
