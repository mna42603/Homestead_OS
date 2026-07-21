import {
  APPLICATION_CONTRACT_VERSION,
  applicationError,
  validateCommandEnvelope,
  validateQueryEnvelope,
  type AdapterCompatibility,
  type ApplicationResult,
  type CommandEnvelope,
  type Page,
  type QueryEnvelope,
  type RecordVersion,
  type ResultMeta,
  type RuntimeKind,
} from "./contracts";
import { evaluateApplicationPolicies, type ApplicationPolicies } from "./policies";

export const COMPLETE_TASK_COMMAND = "tasks.complete" as const;
export const LIST_TASKS_QUERY = "tasks.list" as const;

export type CompleteTaskPayload = { taskId: string; surface: "tasks" | "calendar" | "overview" | "module"; notes: string };
export type CompleteTaskCommand = CommandEnvelope<typeof COMPLETE_TASK_COMMAND, CompleteTaskPayload>;
export type TaskListFilter = { status?: "open" | "awaiting_verification" | "completed" | "needs_rework" | "cancelled" | "archived"; assigneeId?: string; from?: string; to?: string };
export type ListTasksQuery = QueryEnvelope<typeof LIST_TASKS_QUERY, TaskListFilter>;

type TaskViewShape = {
  id: string;
  farmContextId: string;
  title: string;
  status: TaskListFilter["status"];
  dueDate: string;
  assigneeIds: string[];
  completedAt: string | null;
  completedById: string | null;
  scheduleId: string | null;
  version: RecordVersion;
};

export type TaskStatus = NonNullable<TaskListFilter['status']>;
export type TaskView = Omit<TaskViewShape, 'status'> & { status: TaskStatus };
export type TaskCompletionView = { task: TaskView; scheduleId: string | null };

export interface TaskCalendarWorkflowPort {
  readonly compatibility: AdapterCompatibility;
  complete(command: CompleteTaskCommand): ApplicationResult<TaskCompletionView>;
  list(query: ListTasksQuery): ApplicationResult<Page<TaskView>>;
}

export interface IdempotencyPort {
  read(key: string): ApplicationResult<TaskCompletionView> | null;
  write(key: string, result: ApplicationResult<TaskCompletionView>): void;
}

export class MemoryIdempotencyPort implements IdempotencyPort {
  private readonly entries = new Map<string, ApplicationResult<TaskCompletionView>>();
  read(key: string) { return this.entries.get(key) ?? null; }
  write(key: string, result: ApplicationResult<TaskCompletionView>) { this.entries.set(key, result); }
}

function meta(operationId: string, correlationId: string, source: RuntimeKind, recordVersion: string | null, replayed = false): ResultMeta {
  return { operationId, correlationId, source, recordVersion, replayed, servedAt: new Date().toISOString() };
}

export function createTaskCalendarApplication(port: TaskCalendarWorkflowPort, policies: ApplicationPolicies, idempotency: IdempotencyPort = new MemoryIdempotencyPort()) {
  return {
    execute(command: CompleteTaskCommand): ApplicationResult<TaskCompletionView> {
      const invalid = validateCommandEnvelope(command);
      if (invalid) return { ok: false, error: invalid };
      if (command.commandName !== COMPLETE_TASK_COMMAND || command.recordId !== command.payload.taskId) {
        return { ok: false, error: applicationError("validation.failed", "The task command name, record ID, and payload do not agree.", command.correlationId) };
      }
      const replayKey = `${command.context.installationId}:${command.context.farmContextId}:${command.actor.accountId}:${command.idempotencyKey}`;
      const replay = idempotency.read(replayKey);
      if (replay) return replay.ok ? { ...replay, meta: { ...replay.meta, replayed: true } } : replay;
      const decision = evaluateApplicationPolicies(policies, {
        actorId: command.actor.participantId,
        context: command.context,
        client: command.client,
        permission: { capabilityId: "capability.task-lifecycle", action: "participate", recordType: "task", recordId: command.payload.taskId },
        sensitiveAction: false,
        providerId: null,
      });
      if (!decision.allowed) return { ok: false, error: applicationError(decision.code, decision.reason, command.correlationId) };
      const result = port.complete(command);
      if (result.ok) idempotency.write(replayKey, result);
      return result;
    },

    query(query: ListTasksQuery): ApplicationResult<Page<TaskView>> {
      const invalid = validateQueryEnvelope(query);
      if (invalid) return { ok: false, error: invalid };
      if (query.queryName !== LIST_TASKS_QUERY) return { ok: false, error: applicationError("validation.failed", "Unsupported Task query.", query.queryId) };
      const decision = evaluateApplicationPolicies(policies, {
        actorId: query.actor.participantId,
        context: query.context,
        client: query.client,
        permission: query.permissionScope,
        sensitiveAction: false,
        providerId: null,
      });
      if (!decision.allowed) return { ok: false, error: applicationError(decision.code, decision.reason, query.queryId) };
      return port.list(query);
    },
  };
}

export function successfulCompletion(command: CompleteTaskCommand, source: RuntimeKind, value: TaskCompletionView): ApplicationResult<TaskCompletionView> {
  return { ok: true, value, meta: meta(command.operationId, command.correlationId, source, value.task.version) };
}

export function successfulTaskPage(query: ListTasksQuery, source: RuntimeKind, value: Page<TaskView>): ApplicationResult<Page<TaskView>> {
  return { ok: true, value, meta: meta(query.queryId, query.queryId, source, null) };
}

export const taskCalendarCompatibility = (adapterId: string, runtime: RuntimeKind, supportsOffline: boolean): AdapterCompatibility => ({
  adapterId,
  contractVersion: APPLICATION_CONTRACT_VERSION,
  runtime,
  commands: [COMPLETE_TASK_COMMAND],
  queries: [LIST_TASKS_QUERY],
  supportsOffline,
});
