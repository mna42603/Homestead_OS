// Test-only. All filesystem changes are confined to a new harness-owned folder.
import assert from 'node:assert/strict';
import { mkdir, readFile, realpath, rename, writeFile, lstat } from 'node:fs/promises';
import { resolve, relative, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
const base = process.env.HOMESTEAD_ACCEPTANCE_URL;
const password = process.env.HOMESTEAD_ACCEPTANCE_PASSWORD;
const parent = await realpath(process.env.HOMESTEAD_ACCEPTANCE_BACKUPS ?? '');
const workspace = await realpath(process.cwd());
assert.match(relative(workspace, parent).replaceAll('\\', '/'), /^artifacts\/recovery-transfer-[a-f0-9]{32}\/Encrypted Backups$/);
assert.match(base ?? '', /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(password);
const root = resolve(parent, 'Storage Failures-' + randomUUID());
const offline = root + '.offline';
for (const path of [root, offline]) assert.ok(path.startsWith(parent + (process.platform === 'win32' ? '\\' : '/')));
assert.equal(await lstat(offline).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; }), false);
await mkdir(root);
let token;
async function api(path, input, expected = 200) {
  const response = await fetch(new URL(path, base), {
    method: input === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const body = await response.json();
  assert.equal(response.status, expected, body.error ?? 'Unexpected fixture API status');
  return body;
}
token = (await api('/api/auth/login', { username: 'acceptance_owner', password })).token;
const context = await api('/api/data/context');
const recordsPath = '/api/data/records?farmContextId=' + encodeURIComponent(context.farmContextId) + '&owner=tasks';
const before = await api(recordsPath);
const destination = await api('/api/backup-destinations', { label: 'Synthetic disconnect drill', kind: 'folder', path: root }, 201);
assert.equal((await api(`/api/backup-destinations/${encodeURIComponent(destination.id)}/test`, {})).status, 'available');
const create = (runId, status = 201) => api('/api/backups', { runId, destinationId: destination.id, passphrase: password }, status);
const good = await create('backup:' + randomUUID());
const original = await readFile(good.archivePath);
const checksum = bytes => createHash('sha256').update(bytes).digest('hex');
const originalHash = checksum(original);
await rename(root, offline);
try {
  const failedId = 'backup:' + randomUUID();
  await create(failedId, 503);
  const destinations = await api('/api/backup-destinations');
  assert.equal(destinations.find(item => item.id === destination.id).status, 'unavailable');
  const run = (await api('/api/backups')).find(item => item.id === failedId);
  assert.ok(run, 'The failed attempt must remain in history');
  assert.equal(run.status, 'failed'); assert.equal(run.archivePath, null);
  assert.equal(run.errorCode, 'destination-unavailable');
  const missing = await api('/api/restores/preview', { archivePath: good.archivePath, passphrase: password, mode: 'full', selectedOwners: [] }, 404);
  assert.match(missing.error, /unavailable/);
} finally { await rename(offline, root); }
assert.equal((await api(`/api/backup-destinations/${encodeURIComponent(destination.id)}/test`, {})).status, 'available');
assert.equal((await create('backup:' + randomUUID())).manifest.completeness, 'complete');
const damaged = Buffer.from(original); damaged[damaged.length - 1] ^= 1;
for (const [name, contents] of [['damaged.age', damaged], ['truncated.age', original.subarray(0, Math.floor(original.length / 2))]]) {
  const path = join(root, name);
  await writeFile(path, contents, { flag: 'wx' });
  await api('/api/restores/preview', { archivePath: path, passphrase: password, mode: 'full', selectedOwners: [] }, 422);
}
assert.equal(checksum(await readFile(good.archivePath)), originalHash, 'The verified archive must remain unchanged');
assert.deepEqual(await api(recordsPath), before, 'Rejected recovery must leave current records unchanged');
await api('/api/restores/preview', { archivePath: good.archivePath, passphrase: password, mode: 'full', selectedOwners: [] }, 201);
console.log('destination-disconnect=ok failed-attempt-history=ok reconnect-same-destination=ok damaged-and-truncated-rejected=ok verified-copy-preserved=ok');
