import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const ui = resolve('dist'), errors = [];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage(); page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(session => { sessionStorage.setItem('hearthland.auth.token.v1', session.token); sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user)); }, owner);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(fixture.url).origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.continue();
    const path = resolve(ui, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    assert.ok(!relative(ui, path).startsWith('..'));
    const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml' };
    try { await route.fulfill({ contentType: mime[extname(path)] || 'application/octet-stream', body: await readFile(path) }); }
    catch { await route.fulfill({ status: 404, body: 'Missing UI file' }); }
  });
  await page.addLocatorHandler(page.getByRole('dialog', { name: 'Create the right record' }), dialog => dialog.getByRole('button', { name: 'Skip', exact: true }).click());
  await page.goto(fixture.url + '/#inventory');
  await expect(page.locator('.inventory-list article').first()).toBeVisible();
  await page.getByText('Supplies reserved for work', { exact: true }).click();
  const reservations = page.locator('.inventory-reservations');
  while (await reservations.getByRole('button', { name: 'Release reservation', exact: true }).count()) {
    await reservations.getByRole('button', { name: 'Release reservation', exact: true }).first().click();
    await expect(page.locator('.inventory-state')).toHaveCount(0);
    if ((await reservations.getAttribute('open')) === null) await reservations.locator('summary').click();
  }
  if ((await reservations.getAttribute('open')) === null) await reservations.locator('summary').click();
  const supplyName = await reservations.locator('select').first().locator('option:checked').textContent();
  const supply = page.locator('.inventory-list article').filter({ has: page.getByText(supplyName, { exact: true }) });
  const before = await supply.innerText();
  await reservations.locator('select[name="taskId"]').selectOption({ label: 'Check pasture water · 2026-09-21' });
  await reservations.getByLabel('Quantity', { exact: true }).fill('2');
  await expect(reservations.getByRole('button', { name: 'Reserve supplies', exact: true })).toBeEnabled();
  await reservations.getByRole('button', { name: 'Reserve supplies', exact: true }).click();
  await expect(supply).toContainText('2 reserved');
  await reservations.locator('summary').click();
  await reservations.getByRole('button', { name: 'Release reservation', exact: true }).click();
  await expect.poll(() => supply.innerText()).toBe(before);
  const name = `Demo seed packets ${Date.now()}`;
  await page.getByRole('button', { name: 'Add item', exact: true }).click();
  await page.getByLabel('Item name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save item', exact: true }).click();
  const item = page.locator('.inventory-list article').filter({ has: page.getByText(name, { exact: true }) });
  await expect(item).toBeVisible();
  for (const [kind, amount] of [['purchase', '12'], ['consumption', '3']]) {
    await page.getByRole('button', { name: 'Record stock', exact: true }).click();
    const form = page.locator('.inventory-transaction-form');
    await form.locator('select[name="itemId"]').selectOption({ label: name });
    await form.locator('select[name="kind"]').selectOption(kind);
    await form.getByLabel('Amount', { exact: true }).fill(amount);
    await form.getByRole('button', { name: 'Record transaction', exact: true }).click();
    await expect(form).toHaveCount(0);
  }
  await expect(item).toContainText('9 available · 0 reserved');
  await page.reload();
  await expect(item).toContainText('9 available · 0 reserved');
  await page.getByText('Stock history', { exact: true }).click();
  await expect(page.getByText(new RegExp(`${name} · purchase`))).toBeVisible();
  await expect(page.getByText(new RegExp(`${name} · consumption`))).toBeVisible();
  assert.deepEqual(errors, []);
  const result = { defaultSupplyReserveRelease: true, purchaseAndUse: true, balanceAfterReload: 9, historyRetained: true, pageErrors: errors };
  await writeFile('artifacts/monday-inventory-result.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
