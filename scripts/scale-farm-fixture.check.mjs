import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { farmFixture, inspectFixture, scaleProfiles } from './scale-farm-fixture.mjs';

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
  }
});

test('large profile keeps exact business counts and every stored fragment within the API request budget', () => {
  const result = inspectFixture('large', true);
  assert.equal(result.businessObservations, 100000);
  assert.deepEqual(result.oversized, []);
  assert.ok(result.databaseRecords > result.businessObservations);
});
