import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const mode = process.argv[2] || 'candidate';
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui = mode === 'baseline' ? join(installed.run, 'App/app/ui') : candidate;
const output = resolve('artifacts/setup-review'); await mkdir(output, { recursive: true });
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
    await page.getByLabel('Homestead name (optional)',{exact:true}).fill('Synthetic setup review');
    await page.getByRole('button',{name:'Save profile',exact:true}).click();
    await expect(page.getByText('Profile saved.',{exact:true})).toBeVisible();
    await page.locator('.profile-setup summary').filter({hasText:'Land Map details'}).click();
    await page.getByLabel('Full street address',{exact:true}).fill('');
    await page.getByRole('button',{name:'Save profile',exact:true}).click();
    await expect(page.getByText('Profile saved.',{exact:true})).toBeVisible();
  }
  await page.goto(fixture.url+'/#setup/weather');
  await expect(page.getByRole('heading',{name:mode==='baseline'?'Weather & units':'Set up weather',exact:true})).toBeVisible();
  if(mode!=='baseline') {
    await page.getByLabel('ZIP / postal code',{exact:true}).fill('72768');
    await page.getByLabel('Weather provider',{exact:true}).selectOption('nws');
    const approved = page.getByRole('button',{name:'Approve',exact:true});
    if(await approved.count()) {await page.getByRole('checkbox',{name:'Approve disclosure for National Weather Service'}).check();await approved.click();}
    await expect(page.getByRole('button',{name:'Revoke',exact:true})).toBeVisible();
    await page.getByRole('checkbox',{name:'Enable weather',exact:true}).uncheck();
    await page.getByRole('button',{name:'Save weather settings',exact:true}).click();
    await expect(page.getByText('Saved. Weather is off.',{exact:true})).toBeVisible();
    const rows = (await api(owner.token,'/api/data/records?owner=settings&limit=500')).items;
    assert.ok(rows.some(row=>row.recordType==='homestead-profile'&&row.payload.postalCode==='72768'));
    await page.reload(); await expect(page.getByLabel('ZIP / postal code',{exact:true})).toHaveValue('72768');
    await expect(page.getByRole('checkbox',{name:'Enable weather',exact:true})).not.toBeChecked();
    assert.equal(await page.locator('.external-provider').count(),1);
  }
  if(mode !== 'baseline') {
    const save = page.getByRole('button',{name:'Save weather settings',exact:true});
    await save.scrollIntoViewIfNeeded();
    assert.ok(await save.evaluate(button => {const r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}), 'Save must not be covered by mobile navigation');
  }
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:join(output,`${mode}-weather-${viewport.width}.png`),fullPage:true});
  const dimensions = await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}));
  assert.ok(dimensions.scrollWidth <= dimensions.width, 'Weather must fit the viewport');
  assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
  results.push({viewport,profileHeight,weatherHeight:dimensions.height,noHorizontalOverflow:true,pageErrors:errors,externalRequests:external}); await context.close();
} await writeFile(join(output,mode+'-result.json'),JSON.stringify({mode,scope:'Isolated synthetic farm; no physical-device claim',results},null,2)); console.log(JSON.stringify({mode,results})); }
finally {await browser.close();}
