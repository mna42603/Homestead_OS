import { describe, expect, it } from 'vitest';
import { APPLICATION_CONTRACT_VERSION } from './contracts';
import { BACKGROUND_JOB_OWNERS, MemoryBackgroundJobStore, retryDelay, type BackgroundJobType, type EnqueueJob } from './backgroundJobs';
import { canCompactJournal } from './journal';
import { MATERIALIZE_SOURCE_COMMAND, MemoryTaskCalendarTransactionStore, type SourceMaterializationCommand } from './transactions';
import { sourceDedupKey } from '../sourceSynchronization';

const at = '2026-07-21T05:00:00.000Z';
const later = (milliseconds: number) => new Date(Date.parse(at) + milliseconds).toISOString();
const farm = 'farm:transaction';

function command(overrides: Partial<SourceMaterializationCommand> = {}): SourceMaterializationCommand {
  const dedupKey = sourceDedupKey({ source: 'garden', sourceRecordId: 'plan:one', sourceRoutineId: 'water', outputType: 'both', enabled: true, title: 'Water seedlings', dueDate: '2026-07-22' }, 'actionable');
  const base: SourceMaterializationCommand = {
    schemaVersion: APPLICATION_CONTRACT_VERSION,
    commandName: MATERIALIZE_SOURCE_COMMAND,
    operationId: 'operation:materialize:1',
    idempotencyKey: 'materialize-plan-one-water',
    actor: { accountId: 'account:owner', participantId: 'participant:owner' },
    context: { installationId: 'installation:one', farmContextId: farm },
    client: { clientId: 'client:test', deviceId: 'device:test', runtime: 'test' },
    recordId: 'plan:one',
    expectedVersion: 'source:1',
    correlationId: 'correlation:materialize',
    causationId: 'event:plan-accepted',
    requestedAt: at,
    payload: { source: { owner: 'garden', recordId: 'plan:one', routineId: 'water', version: 'source:1' }, output: { taskId: 'task:water', eventId: 'event:water', dedupKey, title: 'Water seedlings', dueDate: '2026-07-22' }, expectedTaskVersion: null, expectedEventVersion: null },
  };
  return { ...base, ...overrides, payload: { ...base.payload, ...overrides.payload, source: { ...base.payload.source, ...overrides.payload?.source }, output: { ...base.payload.output, ...overrides.payload?.output } } };
}

describe('transactional Task and Calendar source materialization', () => {
  it('commits Task, Calendar, audit, durable operation, and ordered journal entries together', () => {
    const store = new MemoryTaskCalendarTransactionStore();
    const result = store.materialize(command());
    expect(result.ok && result.value).toMatchObject({ task: { id: 'task:water', version: '1' }, event: { id: 'event:water', version: '1' }, journalPositions: [1, 2] });
    expect(store.task(farm, 'task:water')).toMatchObject({ sourceRecordId: 'plan:one', sourceRoutineId: 'water' });
    expect(store.event(farm, 'event:water')).toBeTruthy();
    expect(store.auditFacts()).toHaveLength(1);
    expect(store.operationCount()).toBe(1);
    expect(store.journalEntries().map(entry => [entry.position, entry.owner, entry.correlationId, entry.causationId])).toEqual([[1, 'tasks', 'correlation:materialize', 'event:plan-accepted'], [2, 'calendar', 'correlation:materialize', 'event:plan-accepted']]);
  });

  it.each(['after-task', 'after-event', 'before-journal'] as const)('rolls every effect back when failure occurs at %s', failpoint => {
    const store = new MemoryTaskCalendarTransactionStore();
    store.failNextAt(failpoint);
    expect(store.materialize(command())).toMatchObject({ ok: false, error: { code: 'storage.failed', retryable: true } });
    expect(store.task(farm, 'task:water')).toBeNull();
    expect(store.event(farm, 'event:water')).toBeNull();
    expect(store.auditFacts()).toHaveLength(0);
    expect(store.journalEntries()).toHaveLength(0);
    expect(store.operationCount()).toBe(0);
  });

  it('replays the same accepted operation without repeating effects', () => {
    const store = new MemoryTaskCalendarTransactionStore();
    const first = store.materialize(command());
    const replay = store.materialize(command({ operationId: 'operation:client-retry' }));
    expect(first.ok && first.meta.replayed).toBe(false);
    expect(replay.ok && replay.meta.replayed).toBe(true);
    expect(replay.ok && replay.meta.operationId).toBe('operation:materialize:1');
    expect(store.operationCount()).toBe(1);
    expect(store.auditFacts()).toHaveLength(1);
    expect(store.journalEntries()).toHaveLength(2);
  });

  it('returns deterministic conflicts for stale versions and reused identities', () => {
    const store = new MemoryTaskCalendarTransactionStore();
    store.materialize(command());
    const stale = command({ operationId: 'operation:materialize:2', idempotencyKey: 'materialize-2', payload: { ...command().payload, expectedTaskVersion: null, expectedEventVersion: null } });
    expect(store.materialize(stale)).toMatchObject({ ok: false, error: { code: 'record.stale-version', details: { conflictClass: 'stale-version' } } });
    const reusedKey = command({ operationId: 'operation:materialize:3', payload: { ...command().payload, output: { ...command().payload.output, title: 'Changed title' } } });
    expect(store.materialize(reusedKey)).toMatchObject({ ok: false, error: { details: { conflictClass: 'idempotency-key-reused' } } });
    const reusedOperation = command({ idempotencyKey: 'materialize-other-key', payload: { ...command().payload, output: { ...command().payload.output, title: 'Another title' } } });
    expect(store.materialize(reusedOperation)).toMatchObject({ ok: false, error: { details: { conflictClass: 'operation-id-reused' } } });
  });

  it('enforces farm-scoped source-output uniqueness while allowing another farm', () => {
    const store = new MemoryTaskCalendarTransactionStore();
    store.materialize(command());
    const duplicate = command({ operationId: 'operation:duplicate', idempotencyKey: 'duplicate', payload: { ...command().payload, output: { ...command().payload.output, taskId: 'task:duplicate', eventId: 'event:duplicate' } } });
    expect(store.materialize(duplicate)).toMatchObject({ ok: false, error: { details: { conflictClass: 'unique-source-output' } } });
    const otherFarm = command({ operationId: 'operation:other-farm', idempotencyKey: 'other-farm', context: { installationId: 'installation:one', farmContextId: 'farm:other' } });
    expect(store.materialize(otherFarm).ok).toBe(true);
  });

  it('updates both linked records under expected versions and advances journal order', () => {
    const store = new MemoryTaskCalendarTransactionStore();
    store.materialize(command());
    const update = command({ operationId: 'operation:materialize:2', idempotencyKey: 'materialize-2', requestedAt: later(1000), payload: { ...command().payload, output: { ...command().payload.output, title: 'Water greenhouse seedlings' }, expectedTaskVersion: '1', expectedEventVersion: '1' } });
    const result = store.materialize(update);
    expect(result.ok && result.value).toMatchObject({ task: { version: '2', title: 'Water greenhouse seedlings' }, event: { version: '2' }, journalPositions: [3, 4] });
  });
});

describe('change-journal consumption boundaries', () => {
  it('pages by farm position and protects monotonic consumer checkpoints', () => {
    const store = new MemoryTaskCalendarTransactionStore();
    store.materialize(command());
    const first = store.readAfter(farm, 0, 1);
    expect(first).toMatchObject({ nextPosition: 1, highWatermark: 2 });
    expect(first.entries).toHaveLength(1);
    store.checkpoint('backup', farm, 1, at);
    expect(() => store.checkpoint('backup', farm, 0, later(1))).toThrow(/backward/);
    expect(() => store.checkpoint('backup', farm, 3, later(1))).toThrow(/high-water/);
  });

  it('permits compaction only after every required consumer reaches the boundary', () => {
    const checkpoints = [{ consumerId: 'backup', farmContextId: farm, position: 10, updatedAt: at }, { consumerId: 'sync', farmContextId: farm, position: 9, updatedAt: at }];
    expect(canCompactJournal(10, ['backup', 'sync'], checkpoints)).toBe(false);
    expect(canCompactJournal(9, ['backup', 'sync'], checkpoints)).toBe(true);
  });
});

const retry = { maxAttempts: 2, initialDelayMs: 1000, multiplier: 2, maxDelayMs: 10_000 };
function job(overrides: Partial<EnqueueJob> = {}): EnqueueJob {
  return { id: 'job:backup:1', farmContextId: farm, type: 'backup', dedupKey: 'nightly:2026-07-21', payload: { targetId: 'backup:primary' }, priority: 10, retry, runAfter: at, createdAt: at, ...overrides };
}

describe('durable background-job ownership and recovery', () => {
  it('assigns exactly one declared owner to every production job type', () => {
    const types: BackgroundJobType[] = ['recurrence-roll-forward', 'hazard-poll', 'backup', 'sync', 'search-index', 'scheduled-report', 'import', 'update', 'sensor-ingest'];
    expect(Object.keys(BACKGROUND_JOB_OWNERS).sort()).toEqual([...types].sort());
    expect(new Set(Object.values(BACKGROUND_JOB_OWNERS)).size).toBe(9);
  });

  it('deduplicates active jobs and grants only one unexpired lease', () => {
    const store = new MemoryBackgroundJobStore();
    expect(store.enqueue(job()).id).toBe(store.enqueue(job({ id: 'job:duplicate' })).id);
    const claimed = store.claim('worker:one', ['backup'], at, 5000)!;
    expect(claimed).toMatchObject({ state: 'running', owner: 'backup', attempt: 1, lease: { workerId: 'worker:one' } });
    expect(store.claim('worker:two', ['backup'], later(1000), 5000)).toBeNull();
  });

  it('recovers an expired lease after restart and rejects the old token', () => {
    const store = new MemoryBackgroundJobStore();
    store.enqueue(job());
    const first = store.claim('worker:one', ['backup'], at, 5000)!;
    const recovered = store.claim('worker:two', ['backup'], later(5000), 5000)!;
    expect(recovered).toMatchObject({ attempt: 2, lease: { workerId: 'worker:two' } });
    expect(() => store.complete(first.id, first.lease!.token, later(5001))).toThrow(/does not own/);
  });

  it('uses bounded exponential retry and dead-letters after the final attempt', () => {
    const store = new MemoryBackgroundJobStore();
    store.enqueue(job());
    const first = store.claim('worker:one', ['backup'], at, 5000)!;
    const retrying = store.fail(first.id, first.lease!.token, later(1), 'destination-offline', 'Backup target is offline.');
    expect(retrying).toMatchObject({ state: 'retry-wait', attempt: 1, runAfter: later(1001) });
    expect(retryDelay(retry, 10)).toBe(10_000);
    const second = store.claim('worker:two', ['backup'], later(1001), 5000)!;
    expect(store.fail(second.id, second.lease!.token, later(1002), 'destination-offline', 'Still offline.')).toMatchObject({ state: 'dead-letter', attempt: 2, completedAt: later(1002) });
  });

  it('persists cancellation and requires a running worker to acknowledge it', () => {
    const store = new MemoryBackgroundJobStore();
    store.enqueue(job());
    const claimed = store.claim('worker:one', ['backup'], at, 5000)!;
    expect(store.requestCancellation(claimed.id, later(1))).toMatchObject({ state: 'running', cancelRequestedAt: later(1) });
    expect(store.complete(claimed.id, claimed.lease!.token, later(2))).toMatchObject({ state: 'cancelled', completedAt: later(2), lease: null });
  });

  it('lets a recovery worker acknowledge cancellation after the original lease expires', () => {
    const store = new MemoryBackgroundJobStore();
    store.enqueue(job());
    const original = store.claim('worker:one', ['backup'], at, 5000)!;
    store.requestCancellation(original.id, later(1));
    const recovered = store.claim('worker:recovery', ['backup'], later(5000), 5000)!;
    expect(recovered).toMatchObject({ cancelRequestedAt: later(1), lease: { workerId: 'worker:recovery' } });
    expect(store.complete(recovered.id, recovered.lease!.token, later(5001))).toMatchObject({ state: 'cancelled' });
  });
});
