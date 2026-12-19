import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { scaleClient } from './scale-client.mjs';
import { scaleProfiles } from './scale-farm-fixture.mjs';

const { root, profile, api, request, signIn, owner, context, elevate } = await scaleClient(process.argv[2]);
const farmContextId = context.farmContextId, runId = randomUUID();
const pairOffset = Number(process.argv[3] || 0);
assert.ok(Number.isInteger(pairOffset) && pairOffset >= 0 && pairOffset + 1 < scaleProfiles[profile].sections * 2);
const prefix = (owner, source, id) => [farmContextId, owner, source, id].map(encodeURIComponent).join(':');
const get = (token, id) => api(token, '/api/data/records/' + encodeURIComponent(id));
async function getPlan(planId) {
  let document = await get(owner.token, prefix('garden', 'hearthland.garden.records.v1', 'document-1'));
  if (document.payload._gardenDocumentParts) document = await get(owner.token, prefix('garden', 'hearthland.garden.records.v1', `garden-part:plans:${planId}`));
  const plan = document.payload.plans.find(plan => plan.id === planId);
  assert.ok(plan, 'Linked Garden plan must exist');
  return plan;
}
const transact = (writes, operationId = randomUUID()) => api(owner.token, '/api/data/transactions', { farmContextId, operationId, writes }, [200, 201]);
const workers = [];
await elevate();
for (let i = 0; i < 3; i++) {
  const username = `scale_${runId.slice(0, 8)}_${i}`, password = 'Synthetic-' + randomUUID();
  await api(owner.token, '/api/users', { username, password, display_name: 'Synthetic concurrent worker', role: 'employee', permissions: { tasks: 'participate', calendar: 'view', garden: 'none', property: 'none', accounting: 'none' } }, 201);
  workers.push(await signIn(username, password));
}
const identity = await get(owner.token, prefix('identity', 'hearthland.identity.v1', 'document-1'));
for (const worker of workers) {
  identity.payload.accounts[worker.user.id] = { id: worker.user.id, status: 'active', createdAt: new Date().toISOString() };
  identity.payload.participants[worker.user.id] = { id: worker.user.id, accountId: worker.user.id, farmContextId, displayName: 'Synthetic concurrent worker', type: 'employee', status: 'active' };
}
await transact([{ ...identity, expectedVersion: identity.recordVersion }]);
const sessions = [owner, await signIn(), ...workers];
const results = [];
for (const [offset, count] of [2, 5].entries()) {
  const sourceId = 'synthetic:task:' + String(36 * scaleProfiles[profile].sections + (pairOffset + offset) * 2).padStart(7, '0');
  const id = prefix('tasks', 'homestead.chores.v1', sourceId);
  const before = await get(owner.token, id);
  assert.equal(before.payload.done, false, 'Use a fresh fixture for concurrency acceptance');
  const originalPlan = await getPlan(before.payload.sourceRecordId);
  before.payload.assigneeIds = sessions.map(session => session.user.id);
  before.payload.managerNotes = 'Synthetic private manager instructions';
  const changed = await transact([{ ...before, expectedVersion: before.recordVersion }]);
  const version = changed.records[0].recordVersion;
  const commands = sessions.slice(0, count).map((session, index) => ({ session, input: { operationId: `scale-race:${runId}:${count}:${index}`, taskId: sourceId, expectedVersion: version, notes: 'Synthetic concurrent field completion', actualDurationMinutes: 20, checkedSteps: [], surface: index % 2 ? 'calendar' : 'tasks', completedLocalDate: '2026-09-19' } }));
  const started = performance.now();
  const raced = await Promise.all(commands.map(async ({ session, input }) => {
    const response = await request(session.token, '/api/tasks/complete', input);
    const status = response.status;
    // Discard the successful response body, as if the client lost the acknowledgement.
    await response.body?.cancel();
    return status;
  }));
  assert.equal(raced.filter(status => status === 200).length, 1, JSON.stringify(raced));
  assert.ok(raced.every(status => status === 200 || status === 409), JSON.stringify(raced));
  const winner = commands[raced.indexOf(200)];
  const retry = await api(winner.session.token, '/api/tasks/complete', winner.input);
  assert.equal(retry.replayed, true);
  const saved = await get(owner.token, id);
  assert.equal(saved.recordVersion, version + 1);
  assert.equal(saved.payload.done, true);
  assert.equal(saved.payload.completionHistory.length, before.payload.completionHistory.length + 1);
  const restricted = await get(workers[0].token, id);
  assert.equal(restricted.payload.managerNotes, undefined);
  await api(workers[0].token, '/api/data/records?' + new URLSearchParams({ farmContextId, owner: 'garden' }), undefined, 403);
  await api(workers[0].token, '/api/data/records?' + new URLSearchParams({ farmContextId: 'synthetic:other-farm', owner: 'tasks' }), undefined, 403);
  const schedule = await get(owner.token, prefix('scheduling', 'hearthland.schedule.v2', saved.payload.scheduleId));
  assert.equal(schedule.payload.state, 'completed');
  const completedPlan = await getPlan(saved.payload.sourceRecordId);
  for (const stage of completedPlan.stages) {
    const original = originalPlan.stages.find(item => item.id === stage.id);
    assert.deepEqual(stage, { ...original, actualDate: stage.taskId === sourceId ? '2026-09-19' : original.actualDate });
    if (stage.taskId === sourceId) {
      const event = await get(owner.token, prefix('calendar', 'hearthland.calendar.events.v1', stage.calendarEventId));
      assert.equal(event.payload.startDate, before.payload.dueDate);
      assert.ok(event.payload.linkedTaskIds.includes(sourceId));
    }
  }
  results.push({ sessions: count, milliseconds: Math.round(performance.now() - started), successfulCompletions: 1, staleConflicts: count - 1, lostResponseReplay: true, privateProjection: true, linkedPlanScheduleAndEvent: true, sourceId });
}
const diagnostics = await api(owner.token, '/api/data/diagnostics');
assert.equal(diagnostics.integrity, 'ok');
assert.equal(diagnostics.historyMismatches, 0);
const report = { profile, results, integrity: 'ok', historyMismatches: 0, scope: 'Concurrent linked Garden completion, lost acknowledgements and owner/restricted sessions; inventory, recurring maintenance, exports and service interruption remain separate.' };
await writeFile(join(root, `concurrency-${runId}.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
