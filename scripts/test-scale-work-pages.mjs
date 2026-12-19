// Exercise daily projections without loading complete work owners.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';

const profile = process.argv[2] || 'smoke';
const { root, owner } = await scaleClient(profile);
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [], workRequests = [];
let failNext = false;
page.on('pageerror', error => errors.push(error.message));
page.on('request', request => {
  const url = new URL(request.url());
  if (url.pathname === '/api/data/records' && ['tasks', 'calendar', 'scheduling'].includes(url.searchParams.get('owner'))) workRequests.push(Object.fromEntries(url.searchParams));
});
await page.route('**/api/data/records?*', async route => {
  const query = new URL(route.request().url()).searchParams;
  if (failNext && query.get('owner') === 'tasks' && query.get('afterId')) {
    failNext = false;
    return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic page unavailable' }) });
  }
  await route.continue();
});
try {
  await page.addLocatorHandler(page.getByRole('dialog', { name: 'Create the right record' }), dialog => dialog.getByRole('button', { name: 'Skip', exact: true }).click());
  await page.addInitScript(session => {
    sessionStorage.setItem('hearthland.auth.token.v1', session.token);
    sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user));
  }, owner);
  const started = performance.now();
  await page.goto(`${fixture.url}/#tasks`);
  await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.locator('.todo-list > article').first()).toBeVisible({ timeout: 60000 });
  const tasksReadyMs = Math.round(performance.now() - started);
  const firstCount = await page.locator('.todo-list > article').count();
  assert.ok(firstCount > 0 && firstCount <= 100);
  let paginationRetry = 'not needed';
  if (profile !== 'smoke') {
    failNext = true;
    await page.getByRole('button', { name: 'Load more tasks', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Retry tasks', exact: true })).toBeVisible();
    assert.equal(await page.locator('.todo-list > article').count(), firstCount);
    await page.getByRole('button', { name: 'Retry tasks', exact: true }).click();
    await expect.poll(() => page.locator('.todo-list > article').count()).toBeGreaterThan(firstCount);
    paginationRetry = 'passed';
  }
  await page.getByRole('button', { name: 'completed', exact: true }).click();
  await expect(page.locator('.todo-list > article').first()).toBeVisible();
  await expect.poll(() => workRequests.some(query => query.workView === 'completed')).toBe(true);
  await page.goto(`${fixture.url}/#calendar`);
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
  await expect(page.getByText('Loading scheduled tasks…', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Loading events…', { exact: true })).toHaveCount(0);
  await expect.poll(() => workRequests.some(query => query.owner === 'tasks' && query.workView === 'calendar')).toBe(true);
  assert.equal(workRequests.filter(query => !query.workView).length, 0, 'Daily browsing hydrated complete work history');
  assert.deepEqual(errors, []);
  await page.screenshot({ path: join(root, 'paged-work-calendar.png') });
  const report = { profile, viewport: '390x844 emulation', tasksReadyMs, firstCount, paginationRetry, completedHistory: true, calendarDateWindow: true, completeWorkReads: 0, workRequests: workRequests.length, pageErrors: errors };
  await writeFile(join(root, 'paged-work-browser-result.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} catch (error) {
  await writeFile(join(root, 'paged-work-browser-failure.txt'), (await page.locator('body').innerText()).slice(0, 15000));
  throw error;
} finally { await browser.close(); }
