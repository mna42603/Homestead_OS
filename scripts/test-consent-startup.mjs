// Fresh browser contexts; live farm APIs are read-only and all browser writes are blocked.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
const readJson = async path => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
const login = await readJson('artifacts/private-user-acceptance-login.json');
const current = await readJson('artifacts/current-user-acceptance.json');
assert.equal(login.url, current.url);
assert.equal(new URL(login.url).hostname, '127.0.0.1');
assert.equal(new URL(login.url).port, '57353');
const response = await fetch(login.url + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: login.username, password: login.password }) });
assert.equal(response.status, 200, 'Test-site sign-in failed');
const session = await response.json();
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const mode = process.argv[2] || 'candidate';
assert.ok(['baseline', 'candidate', 'installed'].includes(mode));
const values = {
  'hearthland.external-consent.v1': JSON.stringify({ census_geocoder: { disclosureVersion: 'map-climate.v1', consentedAt: '2026-09-19' } }),
  'hearthland.external-consent-history.v1': JSON.stringify([{ providerId: 'census_geocoder', action: 'granted', changedAt: '2026-09-19' }]),
  'hearthland.external-health.v1': JSON.stringify({ census_geocoder: { status: 'unknown' } }),
  'hearthland.external-rate-limit.v1': JSON.stringify({ census_geocoder: [] }),
};
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const errors = [], blockedWrites = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(30000);
try {
  await page.addInitScript(({ session, values }) => {
    sessionStorage.setItem('hearthland.auth.token.v1', session.token);
    sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user));
    if (!sessionStorage.getItem('consent-test-seeded')) {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      sessionStorage.setItem('consent-test-seeded', 'yes');
    }
  }, { session, values });
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== new URL(login.url).origin) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      if (!['GET', 'HEAD'].includes(req.method())) {
        const body = req.postDataJSON();
        blockedWrites.push({ path: url.pathname, recordTypes: (body?.writes || []).map(write => write.recordType) });
        assert.ok(!JSON.stringify(body).includes('hearthland.external-'), 'Local adapter state must never be imported');
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Read-only startup acceptance probe' }) });
      }
      return route.continue();
    }
    if (mode !== 'candidate') return route.continue();
    const path = resolve(candidate, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    assert.ok(!relative(candidate, path).startsWith('..'));
    try { return route.fulfill({ status: 200, contentType: mime[extname(path)] || 'application/octet-stream', body: await readFile(path) }); }
    catch { return route.fulfill({ status: 404, body: 'Missing candidate file' }); }
  });
  await page.goto(login.url + '/#tasks');
  if (mode === 'baseline') {
    await expect(page.getByText('Startup paused', { exact: true })).toBeVisible();
    await expect(page.getByText(/external-consent.*no authoritative owner/)).toBeVisible();
  } else {
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
    await expect(page.getByText('Startup paused', { exact: true })).toHaveCount(0);
  }
  const preserved = await page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), Object.keys(values));
  assert.deepEqual(preserved, values);
  assert.equal(await page.evaluate(() => localStorage.getItem('homestead.migration.installed-only.v1')), null);
  assert.ok(!blockedWrites.some(write => write.path === '/api/data/migrations/browser'), 'Consent-only browser must not trigger migration');
  assert.deepEqual(errors, []);
  const result = { mode, reproducedBlock: mode === 'baseline', startupAndReloadPassed: mode !== 'baseline', browserConsentPreserved: true, installedOnlyBypassUsed: false, farmWrites: 0, blockedBackgroundWrites: blockedWrites, pageErrors: errors };
  await writeFile('artifacts/consent-startup-' + mode + '.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
