import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import JSZip from 'jszip';
import { scaleClient } from './scale-client.mjs';

const profile = process.argv[2] || 'large';
const { root, owner, api } = await scaleClient(profile);
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
page.setDefaultTimeout(120000);
const errors = [], downloads = [], reads = {};
let stage = 'starting';
const mark = value => { stage = value; console.log(JSON.stringify({ profile, stage, reads })); };
page.on('pageerror', error => errors.push(error.message));
page.on('crash', () => errors.push('Browser renderer crashed'));
page.on('request', request => { const url = new URL(request.url()); if (url.pathname === '/api/data/records') { const owner = url.searchParams.get('owner') || 'all'; reads[owner] = (reads[owner] || 0) + 1; } });
page.on('download', download => downloads.push(download));
const history = async () => (await api(owner.token, '/api/data/records?owner=accounting&recordType=accounting-package&limit=500')).items;
try {
  await page.addInitScript(session => { sessionStorage.setItem('hearthland.auth.token.v1', session.token); sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user)); }, owner);
  await page.addLocatorHandler(page.getByRole('dialog', { name: 'Create the right record' }), dialog => dialog.getByRole('button', { name: 'Skip', exact: true }).click());
  mark('opening-property');
  await page.goto(`${fixture.url}/#property`, { waitUntil: 'domcontentloaded' });
  mark('waiting-for-property-records');
  const generate = page.getByRole('button', { name: 'Generate ZIP package', exact: true });
  await expect(generate).toBeEnabled({ timeout: 120000 });
  mark('property-ready');
  await page.getByLabel('Reporting year', { exact: true }).fill('2017');
  const before = await history();
  await generate.click();
  mark('cancelling-export');
  await page.getByRole('button', { name: 'Cancel export', exact: true }).click();
  await expect(page.getByText('Export cancelled. No package was downloaded.', { exact: true })).toBeVisible();
  assert.equal(downloads.length, 0);
  assert.deepEqual(await history(), before);
  mark('cancelled-with-history-preserved');
  const started = performance.now();
  const downloadPromise = page.waitForEvent('download', { timeout: 180000 });
  await generate.click();
  const download = await downloadPromise;
  const output = join(root, 'accounting-export.zip');
  await download.saveAs(output);
  mark('downloaded');
  const elapsedMs = Math.round(performance.now() - started);
  const bytes = await readFile(output), zip = await JSZip.loadAsync(bytes);
  const manifest = JSON.parse(await zip.file('package-manifest.json').async('string'));
  assert.ok(manifest.recordCounts.expenses > 0, 'The reporting year must include synthetic expenses');
  for (const file of manifest.files) {
    const data = await zip.file(file.path).async('nodebuffer');
    assert.equal(data.length, file.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256);
  }
  await expect.poll(async () => (await history()).length).toBe(before.length + 1);
  assert.deepEqual(errors, []);
  const result = { profile, cancelledWithoutDownloadOrHistory: true, completedAfterCancellation: true, elapsedMs, zipBytes: bytes.length, verifiedFiles: manifest.files.length, recordCounts: manifest.recordCounts, pageErrors: errors, scope: 'Local Chromium; full owner hydration remains required on Property entry' };
  await writeFile(join(root, 'accounting-export-result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} catch (error) { const body = await page.locator('body').innerText({ timeout: 5000 }).catch(() => 'The renderer did not respond to diagnostic capture.'); await writeFile(join(root, 'accounting-export-failure.txt'), JSON.stringify({ stage, reads, errors, failure: error.message, body: body.slice(0, 15000) }, null, 2)); throw error; }
finally { await browser.close(); }
