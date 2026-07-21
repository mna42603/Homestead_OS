import { activeFarmContextId } from "../contextModel";
import { listTasks } from "../taskRepository";
import { completeTaskOccurrence } from "../taskOperations";
import type { Task } from "../taskDomain";
import { applicationError, type ApplicationResult, type Page } from "./contracts";
import {
  successfulCompletion,
  successfulTaskPage,
  taskCalendarCompatibility,
  type CompleteTaskCommand,
  type ListTasksQuery,
  type TaskCalendarWorkflowPort,
  type TaskCompletionView,
  type TaskView,
} from "./taskCalendar";

import type { Participant } from '../participants';

const view = (task: Task): TaskView => ({
  id: task.id,
  farmContextId: task.farmContextId,
  title: task.title,
  status: task.status,
  dueDate: task.dueDate,
  assigneeIds: [...task.assigneeIds],
  completedAt: task.completedAt,
  completedById: task.completedById,
  scheduleId: task.scheduleId,
  version: task.updatedAt,
});

function contextFailure(correlationId: string) {
  return { ok: false as const, error: applicationError("context.denied", "The requested farm is not the active farm context.", correlationId) };
}

export class BrowserTaskCalendarAdapter implements TaskCalendarWorkflowPort {
  constructor(private readonly participants?: Participant[]) {}
  readonly compatibility = taskCalendarCompatibility("browser-local-task-calendar", "browser-demo", true);

  complete(command: CompleteTaskCommand): ApplicationResult<TaskCompletionView> {
    if (command.context.farmContextId !== activeFarmContextId()) return contextFailure(command.correlationId);
    const current = listTasks({}).find(task => task.id === command.payload.taskId) ?? null;
    if (!current) return { ok: false, error: applicationError("record.not-found", "The selected task was not found.", command.correlationId) };
    if (command.expectedVersion && command.expectedVersion !== current.updatedAt) {
      return { ok: false, error: applicationError("record.stale-version", "The task changed after it was loaded.", command.correlationId, { details: { expectedVersion: command.expectedVersion, actualVersion: current.updatedAt } }) };
    }
    try {
      const result = completeTaskOccurrence(command.payload.taskId, { actorId: command.actor.participantId, participants: this.participants, surface: command.payload.surface, notes: command.payload.notes });
      if (!result.ok) {
        const code = result.code === "missing-task" ? "record.not-found" : result.code.startsWith("duplicate") ? "operation.duplicate" : result.code.includes("unauthorized") || result.code.includes("actor") || result.code === "not-visible" ? "authorization.denied" : "record.conflict";
        return { ok: false, error: applicationError(code, result.message, command.correlationId) };
      }
      const task = view(result.task);
      return successfulCompletion(command, this.compatibility.runtime, { task, scheduleId: result.schedule?.id ?? task.scheduleId });
    } catch (error) {
      return { ok: false, error: applicationError("storage.failed", error instanceof Error ? error.message : "The Task adapter failed.", command.correlationId, { retryable: true }) };
    }
  }

  list(query: ListTasksQuery): ApplicationResult<Page<TaskView>> {
    if (query.context.farmContextId !== activeFarmContextId()) return contextFailure(query.queryId);
    try {
      let tasks = listTasks(query.filter).map(view);
      for (const term of [...query.sort].reverse()) tasks = tasks.sort((a, b) => String(a[term.field as keyof TaskView] ?? "").localeCompare(String(b[term.field as keyof TaskView] ?? "")) * (term.direction === "desc" ? -1 : 1));
      const offset = query.page.cursor ? Number(query.page.cursor) : 0;
      const items = tasks.slice(offset, offset + query.page.limit);
      return successfulTaskPage(query, this.compatibility.runtime, { items, total: tasks.length, nextCursor: offset + items.length < tasks.length ? String(offset + items.length) : null });
    } catch (error) {
      return { ok: false, error: applicationError("storage.failed", error instanceof Error ? error.message : "The Task query failed.", query.queryId, { retryable: true }) };
    }
  }
}
