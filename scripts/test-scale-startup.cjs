// Run against an isolated scale fixture started by the local service harness.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

(async () => {
  const profile = process.argv[2] || 'smoke';
  if (!['smoke', 'large', 'stress'].includes(profile)) throw new Error('Unknown synthetic profile');
  const repo = path.resolve(__dirname, '..');
  const current = read(path.join(repo, `artifacts/current-scale-${profile}.json`));
  const run = fs.realpathSync(current.run);
  if (path.dirname(run) !== path.join(repo, 'artifacts') || !/^scale-[a-f0-9]{32}$/.test(path.basename(run))) throw new Error('Synthetic fixture required');
  const fixture = read(path.join(run, 'fixture.json'));
  if (fixture.syntheticOnly !== true || fixture.profile !== profile || new URL(fixture.url).hostname !== '127.0.0.1') throw new Error('Isolated loopback fixture required');
  const login = read(path.join(run, 'private-login.json'));
  if (login.url !== fixture.url) throw new Error('Fixture URL mismatch');
  const browser = await chromium.launch({ headless: true });
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let paused = true, heldRequests = 0, heldAt = 0;
  const errors = [], loadedCatalogs = [];
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', request => { if (/public-plant-catalog|usda-plant-taxonomy/.test(request.url())) loadedCatalogs.push(request.url()); });
    await page.route('**/api/data/records?*', async route => {
      const query = new URL(route.request().url()).searchParams;
      if (paused && query.get('owner') === 'accounting' && !query.get('recordType')) { heldRequests++; heldAt = performance.now(); await held; }
      await route.continue();
    });
    await page.addLocatorHandler(page.getByRole('dialog', { name: 'Create the right record' }), dialog => dialog.getByRole('button', { name: 'Skip', exact: true }).click());
    await page.goto(`${fixture.url}/#tasks`);
    await page.getByLabel('Username', { exact: true }).fill(login.username);
    await page.getByLabel('Password', { exact: true }).fill(login.password);
    const start = performance.now();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click({ noWaitAfter: true });
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible({ timeout: 120000 });
    const tasksMs = Math.round(performance.now() - start);
    const secondaryWaitAtTasksMs = heldAt ? Math.round(performance.now() - heldAt) : null;
    console.log(JSON.stringify({ profile, stage: 'tasks-visible', tasksMs, secondaryWaitAtTasksMs }));
    await expect.poll(() => heldRequests, { timeout: 120000 }).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Create task', exact: true })).toBeEnabled();
    await page.evaluate(() => { window.location.hash = '#calendar'; });
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
    await page.evaluate(() => { window.location.hash = '#garden'; });
    await expect(page.getByRole('heading', { name: /^(Opening this page…|This page could not open)$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add growing area', exact: true })).toHaveCount(0);
    // Holding the response through the real client deadline must produce recoverable failure.
    await expect(page.getByRole('heading', { name: 'This page could not open', exact: true })).toBeVisible({ timeout: 15000 });
    paused = false; release();
    await page.getByRole('button', { name: 'Retry page', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Growing areas', exact: true })).toBeVisible({ timeout: 120000 });
    const unexpectedErrors = errors.filter(message => !message.startsWith('LocalApiError: The local service did not respond.') && !message.includes('net::ERR_ABORTED'));
    expect(unexpectedErrors).toEqual([]);
    expect(loadedCatalogs).toEqual([]);
    const result = { profile, viewport: '390x844 emulation', tasksMs, secondaryWaitAtTasksMs, heldSecondaryRequests: heldRequests, tasksAndCalendarBeforeExpenses: true, gardenEditorWaited: true, secondaryTimeoutAndRetry: 'passed', referenceCatalogRequests: 0, unexpectedErrors };
    fs.writeFileSync(path.join(run, 'startup-result.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } catch (error) {
    fs.writeFileSync(path.join(run, 'startup-failure.txt'), JSON.stringify({ errors, body: (await page.locator('body').innerText()).slice(0, 12000) }, null, 2));
    throw error;
  } finally { paused = false; release(); await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
