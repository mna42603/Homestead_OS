// Real Home -> Tasks -> server completion regression on the isolated smoke farm.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';

const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
const browser = await chromium.launch({ headless: true });
const title = `Synthetic Home task ${randomUUID().slice(0, 8)}`;
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
const fullWorkReads = [];
page.on('request', request => { const url = new URL(request.url()); if (url.pathname === '/api/data/records' && ['tasks', 'calendar', 'scheduling'].includes(url.searchParams.get('owner')) && !url.searchParams.has('workView')) fullWorkReads.push(url.searchParams.get('owner')); });
page.on('pageerror', error => errors.push(error.message));
try {
  await page.addInitScript(session => {
    sessionStorage.setItem('hearthland.auth.token.v1', session.token);
    sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user));
  }, owner);
  await page.addLocatorHandler(page.getByRole('dialog', { name: 'Create the right record' }), dialog => dialog.getByRole('button', { name: 'Skip', exact: true }).click());
  await page.goto(`${fixture.url}/#tasks`);
  await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create task', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Plan the work', exact: true });
  await form.getByLabel(/^Title/).fill(title);
  await form.getByRole('button', { name: 'Save task', exact: true }).click();
  await expect(form).toHaveCount(0);
  const findTask = async () => (await api(owner.token, '/api/data/records?owner=tasks&limit=500')).items.find(record => record.payload.title === title);
  await expect.poll(async () => Boolean(await findTask())).toBe(true);
  const task = await findTask();
  assert.equal(task.payload.primaryAssetId, null);
  assert.equal(task.payload.verificationRequired, false);
  assert.deepEqual(task.payload.checklist, []);
  await page.locator('.todo-item').filter({ hasText: title }).getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Update the work', exact: true });
  await edit.getByLabel(/^Priority/).selectOption('high');
  await edit.getByRole('button', { name: 'Save task', exact: true }).click();
  await expect(edit).toHaveCount(0);
  await expect.poll(async () => (await findTask()).payload.priority).toBe('high');
  await page.goto(`${fixture.url}/#overview`);
  await page.getByRole('button', { name: `Open work for ${title}`, exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true, level: 2 })).toBeVisible();
  const complete = page.getByRole('button', { name: 'Complete work', exact: true });
  await expect(complete).toBeEnabled();
  await complete.click();
  await expect.poll(async () => (await findTask()).payload.status).toBe('completed');
  const saved = await findTask();
  assert.equal(saved.payload.completionHistory.length, 1);
  assert.equal(saved.payload.completionHistory[0].source, 'overview');
  const schedules = await api(owner.token, '/api/data/records?owner=scheduling&limit=500');
  assert.equal(schedules.items.find(record => record.payload.id === saved.payload.scheduleId)?.payload.state, 'completed');
  await page.goto(`${fixture.url}/#overview`);
  await expect(page.getByRole('button', { name: `Open work for ${title}`, exact: true })).toHaveCount(0);
  await page.goto(`${fixture.url}/#tasks`);
  await page.getByRole('button', { name: 'completed', exact: true }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await page.screenshot({ path: join(root, 'home-task-completion.png') });
  assert.deepEqual(errors, []);
  assert.deepEqual(fullWorkReads, [], 'Creating and completing one Task loaded complete work history');
  const report = { profile: 'smoke', viewport: '390x844 emulation', createdThroughTasks: true, editedThroughTasks: true, homeOpenedWorkForm: true, serverCompletion: true, completionCount: 1, attribution: 'overview', linkedScheduleCompleted: true, reloadPersisted: true, completeWorkReads: 0, pageErrors: errors };
  await writeFile(join(root, 'home-task-result.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} catch (error) {
  await writeFile(join(root, 'home-task-failure.txt'), (await page.locator('body').innerText()).slice(0, 15000));
  throw error;
} finally { await browser.close(); }
