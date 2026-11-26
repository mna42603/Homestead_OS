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
const output = resolve('artifacts/setup-autosave-review'); await mkdir(output, { recursive: true });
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
  await expect(page.getByRole('heading',{name:mode==='baseline'?'Tell Hearthland about your homestead once':'Homestead profile',exact:true})).toBeVisible();
  const profileHeight = await page.evaluate(()=>document.documentElement.scrollHeight);
  await page.screenshot({path:join(output,`${mode}-profile-${viewport.width}.png`),fullPage:true});
  if(mode!=='baseline') {
    assert.equal(await page.locator('.profile-setup details[open]').count(),0);
    await page.getByLabel('Homestead name (optional)',{exact:true}).fill('Synthetic autosave '+Date.now());
    await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');
    await page.locator('.profile-setup summary').filter({hasText:'Land Map details'}).click();
    await page.getByLabel('Full street address',{exact:true}).fill('');
    await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');
  }
  if (viewport.width === 1280) {
    const retryName = 'Synthetic autosave retry ' + Date.now(), operations = [];
    await page.route('**/api/data/transactions', async route => {
      const body = route.request().postDataJSON();
      if (!body.writes?.some(write => write.recordType === 'homestead-profile' && write.payload.name === retryName)) return route.fallback();
      operations.push(body.operationId);
      if (operations.length === 1) { const committed = await route.fetch(); assert.ok(committed.ok()); return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Synthetic lost acknowledgement"}'}); }
      return route.continue();
    });
    await page.getByLabel('Homestead name (optional)',{exact:true}).fill(retryName);
    await expect(page.locator('.onboarding-page .setup-autosave')).toContainText('Not saved.');
    await expect(page.getByLabel('Homestead name (optional)',{exact:true})).toHaveValue(retryName);
    await page.locator('.onboarding-page').getByRole('button',{name:'Retry save',exact:true}).click();
    await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');
    assert.equal(operations.length,2); assert.equal(operations[0],operations[1]);
    await page.unroute('**/api/data/transactions');
    await page.getByLabel('Full street address',{exact:true}).fill('123 Synthetic Farm Rd, Town, TX 78624');
    await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');
    const land = page.locator('details').filter({has:page.locator('summary',{hasText:'Land Map details'})});
    const census = land.locator('.external-provider').filter({hasText:'U.S. Census geocoder'});
    await census.getByRole('checkbox').check(); await census.getByRole('button',{name:'Approve',exact:true}).click();
    await expect(census.getByRole('button',{name:'Revoke',exact:true})).toBeVisible();
    const imagery = land.locator('.external-provider').filter({hasText:'USGS imagery'});
    await imagery.getByRole('checkbox').check(); await imagery.getByRole('button',{name:'Approve',exact:true}).click();
    await expect(imagery.getByRole('button',{name:'Revoke',exact:true})).toBeVisible();
    await page.locator('.profile-setup summary').filter({hasText:'Growing location'}).click();
    const growing = page.locator('details').filter({has:page.locator('summary',{hasText:'Growing location'})});
    await expect(growing.locator('.external-provider').filter({hasText:'U.S. Census geocoder'}).getByRole('button',{name:'Revoke',exact:true})).toBeVisible();
    await growing.getByLabel('USDA hardiness zone',{exact:true}).selectOption('7b');
    await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');
    await page.locator('.profile-setup summary').filter({hasText:'Modules & farm preferences'}).click();
    const week = page.getByLabel('First day of Calendar week',{exact:true}), nextDay = (await week.inputValue()) === 'sunday' ? 'monday' : 'sunday';
    await week.selectOption(nextDay);
    await expect(page.locator('.settings-workflows .setup-autosave [role=status]')).toHaveText('Saved');
    assert.equal(await page.getByRole('button',{name:'Save settings',exact:true}).count(),0);
    await page.getByLabel('Full street address',{exact:true}).fill('');
    // Navigate immediately: the guard must finish this pending change first.
  }
  await page.getByRole('link',{name:'Weather',exact:true}).filter({has:page.locator('span')}).click();
  await expect(page.getByRole('heading',{name:mode==='baseline'?'Weather & units':'Set up weather',exact:true})).toBeVisible();
  if(mode!=='baseline') {
    const postal = page.getByLabel('ZIP / postal code',{exact:true});
    const nextPostal = (await postal.inputValue()) === '78624' ? '72768' : '78624';
    await postal.fill(nextPostal);
    await page.getByLabel('Weather provider',{exact:true}).selectOption('nws');
    const approved = page.getByRole('button',{name:'Approve',exact:true});
    if(await approved.count()) {await page.getByRole('checkbox',{name:'Approve disclosure for National Weather Service'}).check();await approved.click();}
    await expect(page.getByRole('button',{name:'Revoke',exact:true})).toBeVisible();
    await page.getByRole('checkbox',{name:'Enable weather',exact:true}).uncheck();
    await expect(page.locator('.weather-setup-flow > .setup-autosave [role=status]')).toHaveText('Saved');
    const rows = (await api(owner.token,'/api/data/records?owner=settings&limit=500')).items;
    assert.ok(rows.some(row=>row.recordType==='homestead-profile'&&row.payload.postalCode===nextPostal));
    await page.reload(); await expect(page.getByLabel('ZIP / postal code',{exact:true})).toHaveValue(nextPostal);
    await expect(page.getByRole('checkbox',{name:'Enable weather',exact:true})).not.toBeChecked();
    assert.equal(await page.locator('.external-provider').count(),1);
  }
  assert.equal(await page.getByRole('button',{name:'Save weather settings',exact:true}).count(),0);
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:join(output,`${mode}-weather-${viewport.width}.png`),fullPage:true});
  const dimensions = await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}));
  assert.ok(dimensions.scrollWidth <= dimensions.width, 'Weather must fit the viewport');
  assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
  results.push({viewport,profileHeight,weatherHeight:dimensions.height,noHorizontalOverflow:true,pageErrors:errors,externalRequests:external}); await context.close();
} await writeFile(join(output,mode+'-result.json'),JSON.stringify({mode,scope:'Isolated synthetic farm; no physical-device claim',results},null,2)); console.log(JSON.stringify({mode,results})); }
finally {await browser.close();}
