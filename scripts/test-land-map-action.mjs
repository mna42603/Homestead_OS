import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const mode = 'candidate';
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui = mode === 'baseline' ? join(installed.run, 'App/app/ui') : candidate;
const output = resolve('artifacts/land-map-action-review'); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
  const context = await browser.newContext({viewport}); const page = await context.newPage(); page.setDefaultTimeout(30000); const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(session => { sessionStorage.setItem('hearthland.auth.token.v1', session.token); sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user)); }, owner);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if(url.origin !== new URL(fixture.url).origin){external.push(url.origin);return route.abort();}
    if(url.pathname.startsWith('/api/')) return route.continue();
    const path = resolve(ui, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); assert.ok(!relative(ui,path).startsWith('..'));
    try {return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)});} catch{return route.fulfill({status:404,body:'Missing UI file'});}
  });
  await page.addLocatorHandler(page.getByRole('dialog',{name:'Create the right record'}), dialog => dialog.getByRole('button',{name:'Skip',exact:true}).click());
  await page.goto(fixture.url+'/#setup/profile');
  await expect(page.getByRole('heading',{name:'Homestead profile',exact:true})).toBeVisible();
  await page.locator('.profile-setup summary').filter({hasText:'Land Map details'}).click();
  await page.getByLabel('Full street address',{exact:true}).fill('4600 Silver Hill Rd, Suitland, MD 20746');
  await page.getByLabel('Estimated acreage',{exact:true}).fill(String(30+Math.floor(Date.now()%10000)/10000));
  await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');
  await page.getByRole('link',{name:'Open Land management',exact:true}).click();
  const empty=page.locator('.landmap-empty');
  await expect(empty.getByRole('heading',{name:'Load your aerial map'})).toBeVisible();
  const load=empty.getByRole('button',{name:'Load aerial image',exact:true});
  await load.scrollIntoViewIfNeeded(); await expect(load).toBeEnabled();
  assert.ok(await load.evaluate(el=>{const r=el.getBoundingClientRect(); return r.width>=44 && r.height>=44;}));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:join(output,`empty-map-${viewport.width}.png`),fullPage:true});
  await load.click();
  await expect(empty.getByRole('status')).toContainText('Approve U.S. Census geocoder and USGS imagery');
  await expect(page.locator('details[open] > summary').filter({hasText:'Map-service approvals'})).toBeVisible();
  assert.equal(external.length,0); assert.deepEqual(errors,[]);
  results.push({width:viewport.width,loadActionInMap:true,missingApprovalsOpened:true,statusInsideMap:true,externalRequests:external.length,pageErrors:errors});
  await context.close();
}}finally{await browser.close();}
await writeFile(join(output,'result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));


