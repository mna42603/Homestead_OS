import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { farmFixture, farmDocuments, inspectFixture, planScaleProfile, scaleProfiles, canonicalScaleProfile } from './scale-farm-fixture.mjs';
import { assertDiskPreflight, assertIsolatedFixtureTarget, fixtureDiskBudget } from './scale-farm-safety.mjs';

test('synthetic fixture uses recognized types, consistent dates, and linked source history', () => {
  const rows = [...farmFixture('smoke')];
  assert.deepEqual([...farmFixture('smoke')], rows);
  assert.equal(rows.reduce((count, row) => count + row.businessCount, 0), scaleProfiles.smoke.observations);
  const catalog = name => new Set(parse(readFileSync(new URL(`../config/agriculture/${name}.yaml`, import.meta.url), 'utf8')).map(item => item.id));
  const types = catalog('growing-area-types'), crops = catalog('crops');
  const areas = rows.find(row => row.recordType === 'growing-area-repository').payload.areas;
  const garden = rows.find(row => row.recordType === 'garden-records').payload;
  const byId = new Map(rows.filter(row => row.payload.id).map(row => [row.payload.id, row.payload]));
  for (const area of areas) {
    assert.ok(types.has(area.typeId), area.typeId);
    assert.equal(area.dimensions.length.dimension, 'length');
  }
  for (const plan of garden.plans) {
    assert.ok(crops.has(plan.cropId));
    assert.ok(areas.some(area => area.id === plan.growingAreaId));
    for (const stage of plan.stages) {
      const task = byId.get(stage.taskId), schedule = byId.get(stage.scheduleId), event = byId.get(stage.calendarEventId);
      assert.ok(task && schedule && event);
      assert.equal(task.dueDate, stage.selectedDate);
      assert.equal(schedule.dueDate, stage.selectedDate);
      assert.equal(event.startDate, stage.selectedDate);
      assert.equal(task.done, Boolean(stage.actualDate));
      assert.ok(event.linkedTaskIds.includes(task.id));
      assert.equal(schedule.taskId, task.id);
    }
  }
  for (const placement of garden.placements) for (const result of placement.results) {
    assert.ok(placement.sourceHistory.some(source => source.id === result.sourceRevisionId));
    assert.ok(result.date >= placement.plannedStartDate);
  }
  for (const row of rows) {
    if (row.recordType === 'livestock-health-record') for (const id of row.payload.target.ids) assert.ok(byId.get(id).birth.exactDate <= row.payload.occurredAt);
    if (row.recordType === 'livestock-breeding-record') {
      const parents = row.payload.parentAnimalIds.map(id => byId.get(id));
      assert.deepEqual(new Set(parents.map(parent => parent.sex)), new Set(['female', 'male']));
      assert.ok(row.payload.expectedWindow.start > row.payload.serviceDate);
      assert.ok(row.payload.expectedWindow.end > row.payload.expectedWindow.start);
    }
    if (row.recordType === 'animal-history') assert.ok(byId.get(row.payload.animalId));
  }
  const animals = rows.filter(row => row.recordType === 'animal');
  assert.equal(animals.length, scaleProfiles.smoke.animals);
  assert.ok(animals.some(row => row.payload.careRoutines.length));
  assert.ok(rows.some(row => row.recordType === 'expense'));
  assert.ok(rows.some(row => row.recordType === 'inventory-transaction'));
  assert.ok(rows.some(row => row.recordType === 'maintenance-repository'));
  assert.equal([...farmDocuments('smoke')].length, scaleProfiles.smoke.documents);
});

test('smoke profile reports domain observations, rows, revisions, embedded documents and attachments separately', () => {
  const logical = inspectFixture('smoke');
  const stored = inspectFixture('smoke', true);
  assert.equal(logical.domainObservations, 1000);
  assert.equal(logical.businessObservations, 1000);
  assert.equal(stored.domainObservations, 1000);
  assert.ok(stored.databaseRecords >= logical.databaseRecords);
  assert.equal(stored.immutableRevisions, stored.databaseRecords);
  assert.ok(logical.embeddedDocumentBytes > 0);
  assert.ok(logical.embeddedDocuments['garden-records'] > 0);
  assert.ok(logical.embeddedDocuments['growing-area-repository'] > 0);
  assert.ok(logical.embeddedDocuments['maintenance-repository'] > 0);
  assert.ok(logical.attachmentBytes > 0);
  assert.equal(logical.documentCount, scaleProfiles.smoke.documents);
  assert.notEqual(logical.embeddedDocumentBytes, logical.attachmentBytes);
  assert.equal(logical.years, 10);
});

test('linked Tasks, Schedules and Events stay consistent for garden, maintenance and care work', () => {
  const rows = [...farmFixture('smoke')];
  const tasks = rows.filter(row => row.recordType === 'chores');
  const schedules = new Map(rows.filter(row => row.recordType === 'schedule').map(row => [row.payload.id, row.payload]));
  const events = new Map(rows.filter(row => row.recordType === 'calendar-events').map(row => [row.payload.id, row.payload]));
  assert.ok(tasks.length > 0);
  assert.equal(tasks.length, schedules.size);
  assert.equal(tasks.length, events.size);
  const sources = new Set(tasks.map(row => row.payload.source));
  assert.deepEqual([...sources].sort(), ['garden', 'livestock', 'property']);
  for (const task of tasks) {
    const schedule = schedules.get(task.payload.scheduleId);
    const event = [...events.values()].find(item => item.linkedTaskIds.includes(task.payload.id));
    assert.ok(schedule && event);
    assert.equal(schedule.taskId, task.payload.id);
    assert.equal(schedule.dueDate, task.payload.dueDate);
    assert.equal(event.startDate, task.payload.dueDate);
    assert.equal(task.payload.sourceRecordId, schedule.sourceRecordId);
    assert.equal(task.payload.sourceRecordId, event.sourceRecordId);
  }
});

test('disk preflight and isolated fixture roots refuse production or existing QA targets', () => {
  const inspection = inspectFixture('smoke', true);
  const requiredBytes = fixtureDiskBudget(inspection);
  assert.equal(assertDiskPreflight({ availableBytes: requiredBytes + 1, requiredBytes }).ok, true);
  assert.throws(() => assertDiskPreflight({ availableBytes: requiredBytes, requiredBytes }), /Insufficient disk space/);
  assert.throws(() => assertDiskPreflight({ availableBytes: 1024, requiredBytes }), /Insufficient disk space/);

  const repo = mkdtempSync(join(tmpdir(), 'homestead-scale-'));
  const isolated = join(repo, 'artifacts', 'scale-0123456789abcdef0123456789abcdef');
  mkdirSync(isolated, { recursive: true });
  writeFileSync(join(isolated, 'fixture.json'), JSON.stringify({ syntheticOnly: true, profile: 'smoke' }));
  try {
    assert.equal(assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: isolated, fixtureConfig: { syntheticOnly: true, profile: 'smoke' } }).isolated, true);
    assert.throws(() => assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: repo }), /isolated artifacts/);
    assert.throws(() => assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: join(repo, 'artifacts', 'qa-farm') }), /isolated artifacts/);
    assert.throws(() => assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: join(repo, 'production') }), /isolated artifacts|production or QA/);
    const production = join(repo, 'Homestead OS');
    mkdirSync(production, { recursive: true });
    assert.throws(() => assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: isolated, dataDir: production }), /production or existing QA|outside the isolated fixture/);
    writeFileSync(join(isolated, 'seed-result.json'), '{}');
    assert.throws(() => assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: isolated, existingEntries: ['fixture.json', 'seed-result.json'], fixtureConfig: { syntheticOnly: true } }), /existing fixture or QA/);
    assert.throws(() => assertIsolatedFixtureTarget({ repoRoot: repo, targetRoot: isolated, existingEntries: ['fixture.json'], fixtureConfig: { syntheticOnly: true, queryCopyOf: 'scale-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } }), /copied QA/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('100k and 1m profiles keep exact scaling math without generating the stress corpus in CI', () => {
  assert.equal(canonicalScaleProfile('large'), '100k');
  assert.equal(canonicalScaleProfile('stress'), '1m');
  const large = planScaleProfile('100k');
  const stress = planScaleProfile('1m');
  assert.equal(large.observations, 100000);
  assert.equal(stress.observations, 1000000);
  assert.equal(large.animals, 5000);
  assert.equal(stress.animals, 5000);
  assert.equal(large.sections, 1000);
  assert.equal(stress.sections, 1000);
  assert.equal(large.years, 10);
  assert.equal(stress.years, 10);
  assert.equal(large.counted.plans, 20000);
  assert.equal(stress.counted.plans, 20000);
  assert.equal(large.counted.harvests, 18000);
  assert.equal(large.fixedObservations + large.remainingFill, 100000);
  assert.equal(stress.fixedObservations + stress.remainingFill, 1000000);
  assert.ok(large.remainingFill > 0);
  assert.ok(stress.remainingFill > large.remainingFill);
  assert.equal(planScaleProfile('large').observations, 100000);
  assert.equal(planScaleProfile('stress').observations, 1000000);
});

test('100k stored fragments stay within the API request budget', () => {
  const result = inspectFixture('100k', true);
  assert.equal(result.businessObservations, 100000);
  assert.deepEqual(result.oversized, []);
  assert.ok(result.databaseRecords > result.businessObservations);
  assert.equal(result.animals, 5000);
  assert.equal(result.sections, 1000);
  assert.ok(result.embeddedDocumentBytes > result.attachmentBytes);
});
