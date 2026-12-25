// Reconcile bounded HTTP queries with the full authorized synthetic fixture.
// Read-only apart from authentication; never merge projections into a write cache.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { scaleClient } from './scale-client.mjs';

const { root, profile, owner, context, request } = await scaleClient(process.argv[2]);
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const report = { profile, scope: 'HTTP owner query reconciliation; not physical-device UAT', build: { coreApiSha256: await hash(join(root, 'App/core-api.exe')), uiIndexSha256: await hash(join(root, 'App/ui/index.html')) }, queries: [] };
async function readPages(filters, limit, consume) {
  const seen = new Set();
  let afterId = '', pages = 0, bytes = 0;
  const started = performance.now();
  do {
    const query = new URLSearchParams({ farmContextId: context.farmContextId, ...filters, limit: String(limit), ...(afterId ? { afterId } : {}) });
    const response = await request(owner.token, `/api/data/records?${query}`);
    assert.equal(response.status, 200);
    const text = await response.text();
    bytes += Buffer.byteLength(text);
    const page = JSON.parse(text);
    assert.equal(page.coverage, filters.workView || filters.search ? 'filtered' : 'owner');
    assert.ok(page.items.length <= limit);
    for (const row of page.items) {
      assert.equal(row.owner, filters.owner);
      assert.equal(row.farmContextId, context.farmContextId);
      assert.equal(row.status, 'active');
      assert.ok(!seen.has(row.id), 'Cursor duplicated a record');
      assert.ok(row.id > afterId, 'Cursor must advance');
      seen.add(row.id);
      consume?.(row);
    }
    if (page.nextCursor) assert.ok(page.nextCursor > afterId, 'Cursor must advance on every page');
    afterId = page.nextCursor;
    assert.ok(++pages < 20000, 'Unexpected unbounded cursor loop');
  } while (afterId);
  return { ids: [...seen].sort(), pages, bytes, elapsedMs: Math.round(performance.now() - started) };
}

const expectedTasks = [];
const tasks = await readPages({ owner: 'tasks' }, 500, row => {
  const task = row.payload;
  if (!task.archived && !['completed', 'cancelled', 'archived'].includes(task.status ?? (task.done ? 'completed' : 'open'))) expectedTasks.push(row.id);
});
const current = await readPages({ owner: 'tasks', workView: 'current' }, profile === 'smoke' ? 17 : 100);
assert.deepEqual(current.ids, expectedTasks.sort());
assert.ok(current.bytes < tasks.bytes, 'Current-work pages must transfer fewer bytes than the full Task owner');
report.queries.push({ name: 'currentTasks', ownerRecords: tasks.ids.length, matchingRecords: current.ids.length, pages: current.pages, bytes: current.bytes, ownerBytes: tasks.bytes, elapsedMs: current.elapsedMs, exactIds: true });

const windows = [ { fromDate: '2026-09-19', throughDate: '2026-09-25' }, { fromDate: '2026-11-01', throughDate: '2026-11-30' } ];
const expectedEvents = windows.map(() => []);
const events = await readPages({ owner: 'calendar' }, 500, row => {
  const event = row.payload;
  windows.forEach((window, i) => {
    if (!event.archived && event.startDate <= window.throughDate && ((event.recurrence ?? 'none') !== 'none' || [event.startDate ?? '', event.endDate ?? ''].sort().at(-1) >= window.fromDate)) expectedEvents[i].push(row.id);
  });
});
for (const [i, window] of windows.entries()) {
  const actual = await readPages({ owner: 'calendar', workView: 'calendar', ...window }, profile === 'smoke' ? 7 : 100);
  assert.deepEqual(actual.ids, expectedEvents[i].sort());
  report.queries.push({ name: 'calendarWindow', ...window, ownerRecords: events.ids.length, matchingRecords: actual.ids.length, pages: actual.pages, bytes: actual.bytes, elapsedMs: actual.elapsedMs, exactIds: true });
}
const calendarWindow = { fromDate: '2026-09-19', throughDate: '2026-09-25' };
const expectedCalendarTasks = [];
await readPages({ owner: 'tasks' }, 500, row => {
  const task = row.payload;
  const unfinished = !task.archived && !['completed', 'cancelled', 'archived'].includes(task.status ?? (task.done ? 'completed' : 'open'));
  if (!task.archived && ((task.dueDate >= calendarWindow.fromDate && task.dueDate <= calendarWindow.throughDate) || (unfinished && task.dueDate < calendarWindow.fromDate))) expectedCalendarTasks.push(row.id);
});
const calendarTasks = await readPages({ owner: 'tasks', workView: 'calendar', ...calendarWindow }, profile === 'smoke' ? 17 : 100);
assert.deepEqual(calendarTasks.ids, expectedCalendarTasks.sort());
assert.ok(expectedCalendarTasks.some(id => expectedTasks.includes(id)), 'Calendar pages must retain unfinished overdue Tasks');
report.queries.push({ name: 'calendarTasksWithOverdue', ...calendarWindow, matchingRecords: calendarTasks.ids.length, pages: calendarTasks.pages, bytes: calendarTasks.bytes, elapsedMs: calendarTasks.elapsedMs, exactIds: true });
const search = await readPages({ owner: 'tasks', search: 'Harvest synthetic lettuce row 0' }, profile === 'smoke' ? 17 : 100);
assert.ok(search.ids.length > 0, 'Search must find synthetic Task titles');
assert.ok(search.bytes < tasks.bytes, 'Selective search pages must transfer fewer bytes than the full Task owner');
report.queries.push({ name: 'taskSearch', matchingRecords: search.ids.length, pages: search.pages, bytes: search.bytes, elapsedMs: search.elapsedMs });
const empty = await request(owner.token, '/api/data/records?' + new URLSearchParams({ farmContextId: context.farmContextId, owner: 'tasks', workView: 'current', afterId: 'zzzz', limit: '10' }));
assert.equal(empty.status, 200);
const emptyPage = await empty.json();
assert.deepEqual(emptyPage.items, []);
assert.equal(emptyPage.nextCursor, null);
report.emptyPage = true;
const invalid = await request(owner.token, '/api/data/records?' + new URLSearchParams({ owner: 'calendar', workView: 'calendar', fromDate: '2026-02-30', throughDate: '2026-03-01' }));
assert.equal(invalid.status, 400);
await invalid.body?.cancel();
report.invalidDateRejected = true;
await writeFile(join(root, 'work-query-http-result.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
