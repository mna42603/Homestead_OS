// Create a restricted synthetic participant and assign two existing linked Tasks.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { scaleClient } from './scale-client.mjs';

const { root, profile, owner, context, api, signIn, elevate } = await scaleClient(process.argv[2]);
const farmContextId = context.farmContextId;
await elevate();
const username = `query_${randomUUID().slice(0, 8)}`, password = 'Synthetic-' + randomUUID();
await api(owner.token, '/api/users', { username, password, display_name: 'Synthetic query worker', role: 'employee', permissions: { tasks: 'participate', calendar: 'view', accounting: 'none', garden: 'none' } }, 201);
const worker = await signIn(username, password);
const identityId = [farmContextId, 'identity', 'hearthland.identity.v1', 'document-1'].map(encodeURIComponent).join(':');
const identity = await api(owner.token, `/api/data/records/${encodeURIComponent(identityId)}`);
identity.payload.accounts[worker.user.id] = { id: worker.user.id, status: 'active', createdAt: new Date().toISOString() };
identity.payload.participants[worker.user.id] = { id: worker.user.id, accountId: worker.user.id, farmContextId, displayName: 'Synthetic query worker', type: 'employee', status: 'active' };
const first = await api(owner.token, '/api/data/records?' + new URLSearchParams({ owner: 'tasks', workView: 'current', limit: '100' }));
assert.equal(first.coverage, 'filtered');
const selected = first.items.slice(-2);
assert.equal(selected.length, 2);
for (const record of selected) {
  record.payload.assigneeIds = [...new Set([...record.payload.assigneeIds, worker.user.id])];
  record.payload.managerNotes = 'Synthetic manager-only query test note';
}
await api(owner.token, '/api/data/transactions', { farmContextId, operationId: randomUUID(), writes: [identity, ...selected].map(record => ({ ...record, expectedVersion: record.recordVersion })) }, [200, 201]);
const expected = selected.map(row => row.id).sort();
let cursor = '', seen = [];
for (let pageNumber = 0; pageNumber < 3; pageNumber++) {
  const page = await api(worker.token, '/api/data/records?' + new URLSearchParams({ owner: 'tasks', workView: 'current', limit: '1', ...(cursor ? { afterId: cursor } : {}) }));
  assert.equal(page.coverage, 'filtered');
  assert.equal(page.items.length, pageNumber < 2 ? 1 : 0);
  for (const record of page.items) {
    assert.equal(record.payload.managerNotes, undefined);
    seen.push(record.id);
  }
  if (pageNumber < 2) assert.equal(page.nextCursor, expected[pageNumber]);
  else assert.equal(page.nextCursor, null);
  cursor = page.nextCursor;
}
assert.deepEqual(seen, expected);
await api(worker.token, '/api/data/records?owner=accounting', undefined, 403);
const report = { profile, assignedTasks: 2, pageLimit: 1, fullVisiblePagesBeforeTerminalPage: true, privateNotesRemoved: true, deniedOwner: true, scope: 'Restricted HTTP pagination; assignments changed only in the isolated synthetic farm' };
await writeFile(join(root, 'work-query-permissions-result.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
