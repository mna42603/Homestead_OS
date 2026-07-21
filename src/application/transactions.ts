import { applicationError, type ApplicationResult, type CommandEnvelope } from './contracts';
import { CHANGE_JOURNAL_VERSION, readJournalPage, type ChangeJournalEntry, type ChangeJournalReaderPort, type ConsumerCheckpoint, type JournalPage } from './journal';

export const TRANSACTION_CONTRACT_VERSION = 'transaction.v1' as const;
export const MATERIALIZE_SOURCE_COMMAND = 'scheduling.materialize-source' as const;

export type ConflictClass =
  | 'stale-version'
  | 'idempotency-key-reused'
  | 'operation-id-reused'
  | 'unique-source-output'
  | 'foreign-context-reference'
  | 'protected-history'
  | 'human-review-required';

export type SourceMaterializationPayload = {
  source: { owner: 'garden' | 'livestock' | 'property'; recordId: string; routineId: string; version: string };
  output: { taskId: string; eventId: string; dedupKey: string; title: string; dueDate: string };
  expectedTaskVersion: string | null;
  expectedEventVersion: string | null;
};

export type SourceMaterializationCommand = CommandEnvelope<typeof MATERIALIZE_SOURCE_COMMAND, SourceMaterializationPayload>;
export type MaterializedRecord = { id: string; farmContextId: string; dedupKey: string; title: string; dueDate: string; sourceRecordId: string; sourceRoutineId: string; version: string; updatedAt: string };
export type AuditFact = { id: string; farmContextId: string; operationId: string; actorId: string; action: 'source-materialized'; subjectIds: string[]; at: string };
export type MaterializationResult = { task: MaterializedRecord; event: MaterializedRecord; auditId: string; journalPositions: number[] };

type StoredOperation = { operationId: string; fingerprint: string; result: MaterializationResult };
type TransactionState = {
  tasks: Map<string, MaterializedRecord>;
  events: Map<string, MaterializedRecord>;
  operationsByKey: Map<string, StoredOperation>;
  operationFingerprints: Map<string, string>;
  audits: AuditFact[];
  journal: ChangeJournalEntry[];
  checkpoints: Map<string, ConsumerCheckpoint>;
};

export type TransactionFailpoint = 'after-task' | 'after-event' | 'before-journal' | null;

const copyMap = <T>(source: Map<string, T>) => new Map([...source].map(([key, value]) => [key, structuredClone(value)]));
const copyState = (source: TransactionState): TransactionState => ({
  tasks: copyMap(source.tasks),
  events: copyMap(source.events),
  operationsByKey: copyMap(source.operationsByKey),
  operationFingerprints: new Map(source.operationFingerprints),
  audits: structuredClone(source.audits),
  journal: structuredClone(source.journal),
  checkpoints: copyMap(source.checkpoints),
});

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  return JSON.stringify(value);
}

function conflict(command: SourceMaterializationCommand, conflictClass: ConflictClass, message: string): ApplicationResult<MaterializationResult> {
  return { ok: false, error: applicationError(conflictClass === 'stale-version' ? 'record.stale-version' : 'record.conflict', message, command.correlationId, { details: { conflictClass } }) };
}

function versionAfter(record: MaterializedRecord | null) { return String((record ? Number(record.version) : 0) + 1); }
function recordKey(farmContextId: string, id: string) { return `${farmContextId}:${id}`; }

export class MemoryTaskCalendarTransactionStore implements ChangeJournalReaderPort {
  private state: TransactionState = { tasks: new Map(), events: new Map(), operationsByKey: new Map(), operationFingerprints: new Map(), audits: [], journal: [], checkpoints: new Map() };
  private failpoint: TransactionFailpoint = null;

  failNextAt(failpoint: Exclude<TransactionFailpoint, null>) { this.failpoint = failpoint; }

  materialize(command: SourceMaterializationCommand): ApplicationResult<MaterializationResult> {
    const fingerprint = canonical({ commandName: command.commandName, context: command.context, recordId: command.recordId, payload: command.payload });
    const idempotencyScope = `${command.context.installationId}:${command.context.farmContextId}:${command.actor.accountId}:${command.idempotencyKey}`;
    const prior = this.state.operationsByKey.get(idempotencyScope);
    if (prior) {
      if (prior.fingerprint !== fingerprint) return conflict(command, 'idempotency-key-reused', 'The idempotency key was already used for a different mutation.');
      return { ok: true, value: structuredClone(prior.result), meta: { operationId: prior.operationId, correlationId: command.correlationId, recordVersion: prior.result.task.version, servedAt: command.requestedAt, source: command.client.runtime, replayed: true } };
    }
    const operationFingerprint = this.state.operationFingerprints.get(command.operationId);
    if (operationFingerprint && operationFingerprint !== fingerprint) return conflict(command, 'operation-id-reused', 'The operation ID was already used for a different mutation.');

    const taskKey = recordKey(command.context.farmContextId, command.payload.output.taskId);
    const eventKey = recordKey(command.context.farmContextId, command.payload.output.eventId);
    const task = this.state.tasks.get(taskKey) ?? null;
    const event = this.state.events.get(eventKey) ?? null;
    if ((task?.version ?? null) !== command.payload.expectedTaskVersion || (event?.version ?? null) !== command.payload.expectedEventVersion) return conflict(command, 'stale-version', 'A linked output changed after the source routine was loaded.');
    const duplicate = [...this.state.tasks.values(), ...this.state.events.values()].find(item => item.farmContextId === command.context.farmContextId && item.dedupKey === command.payload.output.dedupKey && item.id !== command.payload.output.taskId && item.id !== command.payload.output.eventId);
    if (duplicate) return conflict(command, 'unique-source-output', 'This source routine already has a different active output.');

    const draft = copyState(this.state);
    try {
      const base = { farmContextId: command.context.farmContextId, dedupKey: command.payload.output.dedupKey, title: command.payload.output.title, dueDate: command.payload.output.dueDate, sourceRecordId: command.payload.source.recordId, sourceRoutineId: command.payload.source.routineId, updatedAt: command.requestedAt };
      const nextTask: MaterializedRecord = { ...base, id: command.payload.output.taskId, version: versionAfter(task) };
      draft.tasks.set(taskKey, nextTask);
      if (this.failpoint === 'after-task') throw new Error('Injected transaction failure after Task write.');
      const nextEvent: MaterializedRecord = { ...base, id: command.payload.output.eventId, version: versionAfter(event) };
      draft.events.set(eventKey, nextEvent);
      if (this.failpoint === 'after-event') throw new Error('Injected transaction failure after Calendar write.');
      const audit: AuditFact = { id: `audit:${command.operationId}`, farmContextId: command.context.farmContextId, operationId: command.operationId, actorId: command.actor.participantId, action: 'source-materialized', subjectIds: [nextTask.id, nextEvent.id], at: command.requestedAt };
      draft.audits.push(audit);
      if (this.failpoint === 'before-journal') throw new Error('Injected transaction failure before journal append.');
      const start = Math.max(0, ...draft.journal.filter(entry => entry.farmContextId === command.context.farmContextId).map(entry => entry.position));
      const changes = [{ owner: 'tasks' as const, aggregateType: 'task', record: nextTask, existed: Boolean(task) }, { owner: 'calendar' as const, aggregateType: 'calendar-event', record: nextEvent, existed: Boolean(event) }];
      const journalEntries = changes.map((change, index): ChangeJournalEntry => ({ schemaVersion: CHANGE_JOURNAL_VERSION, eventId: `event:${command.operationId}:${index + 1}`, farmContextId: command.context.farmContextId, position: start + index + 1, owner: change.owner, aggregateType: change.aggregateType, aggregateId: change.record.id, aggregateVersion: change.record.version, action: change.existed ? 'updated' : 'created', operationId: command.operationId, correlationId: command.correlationId, causationId: command.causationId, actorId: command.actor.participantId, occurredAt: command.requestedAt, recordedAt: command.requestedAt, payload: { sourceRecordId: command.payload.source.recordId, sourceRoutineId: command.payload.source.routineId, dedupKey: command.payload.output.dedupKey } }));
      draft.journal.push(...journalEntries);
      const result: MaterializationResult = { task: nextTask, event: nextEvent, auditId: audit.id, journalPositions: journalEntries.map(entry => entry.position) };
      draft.operationsByKey.set(idempotencyScope, { operationId: command.operationId, fingerprint, result });
      draft.operationFingerprints.set(command.operationId, fingerprint);
      this.state = draft;
      this.failpoint = null;
      return { ok: true, value: structuredClone(result), meta: { operationId: command.operationId, correlationId: command.correlationId, recordVersion: nextTask.version, servedAt: command.requestedAt, source: command.client.runtime, replayed: false } };
    } catch (error) {
      this.failpoint = null;
      return { ok: false, error: applicationError('storage.failed', error instanceof Error ? error.message : 'The transaction failed.', command.correlationId, { retryable: true }) };
    }
  }

  task(farmContextId: string, id: string) { return structuredClone(this.state.tasks.get(recordKey(farmContextId, id)) ?? null); }
  event(farmContextId: string, id: string) { return structuredClone(this.state.events.get(recordKey(farmContextId, id)) ?? null); }
  auditFacts() { return structuredClone(this.state.audits); }
  journalEntries() { return structuredClone(this.state.journal); }
  operationCount() { return this.state.operationsByKey.size; }
  readAfter(farmContextId: string, position: number, limit: number): JournalPage { return readJournalPage(this.state.journal, farmContextId, position, limit); }
  checkpoint(consumerId: string, farmContextId: string, position: number, updatedAt: string): ConsumerCheckpoint {
    const highWatermark = this.readAfter(farmContextId, 0, 1000).highWatermark;
    const key = `${farmContextId}:${consumerId}`;
    const prior = this.state.checkpoints.get(key);
    if (position < (prior?.position ?? 0) || position > highWatermark) throw new Error('Consumer checkpoints cannot move backward or beyond the journal high-water mark.');
    const checkpoint = { consumerId, farmContextId, position, updatedAt };
    this.state.checkpoints.set(key, checkpoint);
    return structuredClone(checkpoint);
  }
  consumerCheckpoint(consumerId: string, farmContextId: string) { return structuredClone(this.state.checkpoints.get(`${farmContextId}:${consumerId}`) ?? null); }
}
