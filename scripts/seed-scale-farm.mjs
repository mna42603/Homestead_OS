import assert from 'node:assert/strict';
import { readFile, writeFile, realpath, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { storedFarmFixture, inspectFixture, scaleProfiles, farmDocuments, canonicalScaleProfile } from './scale-farm-fixture.mjs';
import { assertDiskPreflight, assertIsolatedFixtureTarget, fixtureDiskBudget, listExistingFixtureEntries } from './scale-farm-safety.mjs';

const repo = await realpath(process.cwd());
const root = await realpath(process.env.HOMESTEAD_SCALE_ROOT ?? '');
const config = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assertIsolatedFixtureTarget({
  repoRoot: repo,
  targetRoot: root,
  dataDir: process.env.HOMESTEAD_DATA_DIR ?? '',
  databaseUrl: process.env.DATABASE_URL ?? '',
  existingEntries: listExistingFixtureEntries(root),
  fixtureConfig: config,
});
assert.equal(config.syntheticOnly, true);
assert.ok(scaleProfiles[config.profile]);
assert.match(config.url, /^http:\/\/127\.0\.0\.1:\d+$/);
const profile = canonicalScaleProfile(config.profile);
const inspection = inspectFixture(profile, true);
assert.equal(inspection.oversized.length, 0, 'Individual records exceed the safe batch size.');
const disk = await statfs(root);
assertDiskPreflight({
  availableBytes: Number(disk.bavail) * Number(disk.bsize),
  requiredBytes: fixtureDiskBudget(inspection),
});
let token;
async function api(path, input, status = 200) {
  const response = await fetch(config.url + path, { method: input === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
  assert.equal(response.status, status, `Synthetic API status for ${path.split('?')[0]}`);
  return response.json();
}
assert.equal((await api('/api/auth/bootstrap-status')).needs_owner, true, 'Only a new installation may be seeded.');
const password = 'Synthetic-' + randomUUID() + '!';
const bootstrapToken = process.env.HOMESTEAD_BOOTSTRAP_TOKEN;
assert.ok(bootstrapToken, 'HOMESTEAD_BOOTSTRAP_TOKEN is required to seed a new installation.');
const session = await api('/api/auth/bootstrap', { username: 'scale_owner', display_name: 'Synthetic scale owner', password, role: 'owner', bootstrap_token: bootstrapToken }, 201);
token = session.token;
await writeFile(join(root, 'private-login.json'), JSON.stringify({ username: 'scale_owner', password, url: config.url }));
const { farmContextId } = await api('/api/data/context');
assert.equal((await api('/api/data/records?' + new URLSearchParams({ farmContextId, limit: '1' }))).items.length, 0, 'Refusing to seed existing records.');
let batch = [], bytes = 0, sequence = 0, count = 0, observations = 0;
const start = performance.now();
const digest = createHash('sha256');
async function flush() {
  if (!batch.length) return;
  const operationId = `scale:${profile}:${sequence++}`;
  const result = await api('/api/data/transactions', { operationId, farmContextId, writes: batch }, 201);
  assert.equal(result.records.length, batch.length);
  count += batch.length;
  batch = [];
  bytes = 0;
  if (sequence % 50 === 0) console.log(JSON.stringify({ profile, persistedRecords: count, elapsedMs: Math.round(performance.now() - start) }));
}
for (const entry of storedFarmFixture(profile, farmContextId, session.user.id)) {
  const sourceId = typeof entry.payload.id === 'string' ? entry.payload.id : 'document-1';
  const recordId = entry.nativeId ?? [farmContextId, entry.owner, entry.sourceKey, sourceId].map(encodeURIComponent).join(':');
  const write = { id: recordId, owner: entry.owner, recordType: entry.recordType, schemaVersion: 6, expectedVersion: 0, status: 'active', payload: entry.payload, sourceOwner: entry.owner, sourceRecordId: sourceId, sourceRoutineId: null };
  const text = JSON.stringify(write);
  if (batch.length >= 100 || bytes + Buffer.byteLength(text) > 850000) await flush();
  batch.push(write);
  bytes += Buffer.byteLength(text);
  observations += entry.businessCount;
  digest.update(JSON.stringify({ id: recordId, payload: entry.payload }));
}
await flush();
assert.equal(count, inspection.databaseRecords);
assert.equal(observations, scaleProfiles[profile].observations);
let attachmentBytes = 0, documents = 0;
for (const document of farmDocuments(profile, farmContextId)) {
  const linkedRecord = [farmContextId, document.owner, 'homestead.livestock.animals.full', document.recordId].map(encodeURIComponent).join(':');
  const result = await api('/api/documents', { id: document.id, owner: document.owner, recordId: linkedRecord, fileName: document.fileName, mediaType: document.mediaType, contentBase64: document.bytes.toString('base64'), privacyClass: document.privacyClass, category: document.category, safeCaption: document.safeCaption, sourceDate: document.sourceDate }, 201);
  assert.equal(result.contentHash, createHash('sha256').update(document.bytes).digest('hex'));
  attachmentBytes += document.bytes.length;
  documents += 1;
}
assert.equal(attachmentBytes, inspection.attachmentBytes);
const diagnostics = await api('/api/data/diagnostics');
assert.equal(diagnostics.integrity, 'ok');
assert.equal(diagnostics.historyMismatches, 0);
const report = {
  ...inspection,
  persistedRecords: count,
  documents,
  attachmentBytes,
  domainObservations: observations,
  businessObservations: observations,
  immutableRevisions: diagnostics.historyMismatches === 0 ? count : inspection.immutableRevisions,
  writeMs: Math.round(performance.now() - start),
  fixtureOrderDigest: digest.digest('hex'),
  integrity: diagnostics.integrity,
  historyMismatches: diagnostics.historyMismatches,
  scope: 'Synthetic initial persistence; module UAT, concurrency, backup and device acceptance are separate.',
};
await writeFile(join(root, 'seed-result.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
