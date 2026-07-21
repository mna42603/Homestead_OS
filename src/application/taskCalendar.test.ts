// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createContextRegistry, saveContextRegistry } from '../contextModel';
import { createTask } from '../taskRepository';
import type { Participant } from '../participants';
import { capabilityRegistry } from '../settingsRegistry';
import { demoRoutes } from '../demo/demoRegistry';
import { APPLICATION_CONTRACT_VERSION, assertAdapterCompatibility, validateCommandEnvelope } from './contracts';
import { BrowserTaskCalendarAdapter } from './browserTaskCalendarAdapter';
import { MemoryTaskCalendarAdapter } from './memoryTaskCalendarAdapter';
import { allowAllApplicationPolicies, type ApplicationPolicies } from './policies';
import { taskCalendarRouteContracts, validateRouteCapabilityBindings } from './routeCapabilities';
import { exerciseTaskCalendarContract } from './taskCalendar.contract';
import { COMPLETE_TASK_COMMAND, LIST_TASKS_QUERY, createTaskCalendarApplication, type CompleteTaskCommand, type ListTasksQuery, type TaskCalendarWorkflowPort, type TaskView } from './taskCalendar';

const now = '2026-07-20T18:00:00.000Z';
const owner: Participant = { id: 'participant:owner', accountId: 'account:owner', displayName: 'Owner', color: '#345', type: 'owner', active: true, updatedAt: now, inactiveLabel: 'Owner' };
const ids: Record<string, string> = { installation: 'installation:one', household: 'household:one', farm: 'farm:contract', property: 'property:one', membership: 'membership:one' };

function envelope(version = '1'): CompleteTaskCommand {
  return {
    schemaVersion: APPLICATION_CONTRACT_VERSION,
    commandName: COMPLETE_TASK_COMMAND,
    operationId: 'operation:complete-1',
    idempotencyKey: 'complete-task-1',
    actor: { accountId: owner.accountId!, participantId: owner.id },
    context: { installationId: ids.installation, farmContextId: ids.farm },
    client: { clientId: 'client:test', deviceId: 'device:test', runtime: 'test' },
    recordId: 'task:one',
    expectedVersion: version,
    correlationId: 'correlation:one',
    causationId: null,
    requestedAt: now,
    payload: { taskId: 'task:one', surface: 'tasks', notes: 'Contract completion' },
  };
}

function query(): ListTasksQuery {
  return {
    schemaVersion: APPLICATION_CONTRACT_VERSION,
    queryName: LIST_TASKS_QUERY,
    queryId: 'query:one',
    actor: { accountId: owner.accountId!, participantId: owner.id },
    context: { installationId: ids.installation, farmContextId: ids.farm },
    client: { clientId: 'client:test', deviceId: 'device:test', runtime: 'test' },
    permissionScope: { capabilityId: 'capability.task-lifecycle', action: 'view', recordType: 'task' },
    filter: {},
    sort: [{ field: 'dueDate', direction: 'asc' }],
    page: { cursor: null, limit: 25 },
    projection: ['id', 'title', 'status', 'dueDate'],
    freshness: { mode: 'authoritative' },
    requestedAt: now,
  };
}

function seed(version = '1'): TaskView {
  return { id: 'task:one', farmContextId: ids.farm, title: 'Check the gate', status: 'open', dueDate: '2026-07-21', assigneeIds: [owner.id], completedAt: null, completedById: null, scheduleId: null, version };
}

function memoryFixture() { return { port: new MemoryTaskCalendarAdapter([seed()]), command: envelope(), query: query() }; }

function browserFixture() {
  const registry = createContextRegistry({ now, idFactory: kind => ids[kind], participantId: owner.id });
  saveContextRegistry(registry);
  const created = createTask({ id: 'task:one', occurrenceId: 'occurrence:one', title: 'Check the gate', done: false, dueDate: '2026-07-21', assigneeIds: [owner.id], visibility: 'assigned', source: 'manual' });
  return { port: new BrowserTaskCalendarAdapter([owner]), command: envelope(created.updatedAt), query: query() };
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe.each([
  ['in-memory', memoryFixture],
  ['browser-local', browserFixture],
])('Task/Calendar application contract: %s adapter', (_name, factory) => {
  it('queries, completes, links Calendar state, and replays idempotently', () => {
    const observation = exerciseTaskCalendarContract(factory());
    expect(observation.before.ok && observation.before.value.items).toHaveLength(1);
    expect(observation.completed.ok && observation.completed.value.task).toMatchObject({ status: 'completed', completedById: owner.id });
    expect(observation.completed.ok && observation.completed.value.scheduleId).toBeTruthy();
    expect(observation.replay.ok && observation.replay.meta.replayed).toBe(true);
    expect(observation.after.ok && observation.after.value.items).toHaveLength(1);
  });

  it('returns the stable stale-version error', () => {
    const fixture = factory();
    const result = createTaskCalendarApplication(fixture.port, allowAllApplicationPolicies()).execute({ ...fixture.command, expectedVersion: 'stale' });
    expect(result).toMatchObject({ ok: false, error: { schemaVersion: APPLICATION_CONTRACT_VERSION, code: 'record.stale-version', retryable: false } });
  });
});

describe('application envelope, policy, and registry contracts', () => {
  it('rejects unattributed commands before an adapter is invoked', () => {
    const invalid = { ...envelope(), actor: { accountId: '', participantId: '' }, idempotencyKey: '' };
    expect(validateCommandEnvelope(invalid)).toMatchObject({ code: 'validation.failed', fieldErrors: { idempotencyKey: expect.any(String), 'actor.accountId': expect.any(String), 'actor.participantId': expect.any(String) } });
  });

  it('applies deny-by-default policy decisions as versioned errors', () => {
    const fixture = memoryFixture();
    const deny = { evaluate: () => ({ allowed: false as const, code: 'authorization.denied' as const, reason: 'No matching farm grant.' }) };
    const policies: ApplicationPolicies = { ...allowAllApplicationPolicies(), authorization: deny };
    const result = createTaskCalendarApplication(fixture.port, policies).execute(fixture.command);
    expect(result).toMatchObject({ ok: false, error: { code: 'authorization.denied', correlationId: fixture.command.correlationId } });
  });

  it('keeps API JSON and in-process envelopes structurally identical', () => {
    const command = envelope();
    expect(JSON.parse(JSON.stringify(command))).toEqual(command);
  });

  it('binds Task and Calendar routes to registered capabilities', () => {
    expect(validateRouteCapabilityBindings(taskCalendarRouteContracts, demoRoutes, capabilityRegistry)).toBe(true);
  });

  it('rejects adapters that omit a required operation', () => {
    const adapter: TaskCalendarWorkflowPort = memoryFixture().port;
    expect(() => assertAdapterCompatibility({ ...adapter.compatibility, commands: [] }, [COMPLETE_TASK_COMMAND], [LIST_TASKS_QUERY])).toThrow(/missing commands/);
  });
});
