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

export class MemoryTaskCalendarAdapter implements TaskCalendarWorkflowPort {
  readonly compatibility = taskCalendarCompatibility("memory-task-calendar", "test", true);
  private readonly tasks: TaskView[];
  private version = 1;

  constructor(seed: TaskView[]) { this.tasks = seed.map(task => ({ ...task, assigneeIds: [...task.assigneeIds] })); }

  complete(command: CompleteTaskCommand): ApplicationResult<TaskCompletionView> {
    const task = this.tasks.find(item => item.id === command.payload.taskId && item.farmContextId === command.context.farmContextId);
    if (!task) return { ok: false, error: applicationError("record.not-found", "The selected task was not found.", command.correlationId) };
    if (command.expectedVersion && task.version !== command.expectedVersion) return { ok: false, error: applicationError("record.stale-version", "The task changed after it was loaded.", command.correlationId) };
    if (task.status === "completed") return { ok: false, error: applicationError("operation.duplicate", "This task is already complete.", command.correlationId) };
    task.status = "completed";
    task.completedAt = command.requestedAt;
    task.completedById = command.actor.participantId;
    task.scheduleId ??= `schedule:${task.id}`;
    task.version = String(++this.version);
    return successfulCompletion(command, this.compatibility.runtime, { task: { ...task, assigneeIds: [...task.assigneeIds] }, scheduleId: task.scheduleId });
  }

  list(query: ListTasksQuery): ApplicationResult<Page<TaskView>> {
    let tasks = this.tasks.filter(task => task.farmContextId === query.context.farmContextId);
    if (query.filter.status) tasks = tasks.filter(task => task.status === query.filter.status);
    if (query.filter.assigneeId) tasks = tasks.filter(task => task.assigneeIds.includes(query.filter.assigneeId!));
    if (query.filter.from) tasks = tasks.filter(task => task.dueDate >= query.filter.from!);
    if (query.filter.to) tasks = tasks.filter(task => task.dueDate <= query.filter.to!);
    for (const term of [...query.sort].reverse()) tasks = [...tasks].sort((a, b) => String(a[term.field as keyof TaskView] ?? "").localeCompare(String(b[term.field as keyof TaskView] ?? "")) * (term.direction === "desc" ? -1 : 1));
    const offset = query.page.cursor ? Number(query.page.cursor) : 0;
    const items = tasks.slice(offset, offset + query.page.limit).map(task => ({ ...task, assigneeIds: [...task.assigneeIds] }));
    return successfulTaskPage(query, this.compatibility.runtime, { items, total: tasks.length, nextCursor: offset + items.length < tasks.length ? String(offset + items.length) : null });
  }
}
