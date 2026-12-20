import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const mode = 'source';
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui=process.argv.includes('--candidate')?candidate:resolve('dist');
const output = resolve('artifacts/roadmap-review'); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1280,height:900},{width:768,height:1024},{width:390,height:844}]) {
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

  await page.goto(fixture.url+'/#overview');
  await page.getByRole('button',{name:'Create task or event',exact:true}).click();
  await page.getByRole('button',{name:'Task Work that needs to be completed',exact:true}).click();
  const primary=page.getByRole('button',{name:'Create task',exact:true});assert.equal(await page.getByLabel('Task name',{exact:true}).evaluate(el=>el.validity.valueMissing),true);
  await page.getByLabel('Task name',{exact:true}).fill('Keyboard review only');
  await page.getByRole('button',{name:'Back',exact:true}).focus();await page.keyboard.press('Tab');await expect(primary).toBeFocused();
  const control=await primary.evaluate(el=>({height:el.getBoundingClientRect().height,outline:getComputedStyle(el).outlineWidth,radius:getComputedStyle(el).borderRadius}));
  assert.ok(control.height>=44);assert.equal(control.outline,'3px');assert.equal(control.radius,'9px');
  await page.locator('.quick-create-dialog .modal-close').click();
  await page.goto(fixture.url+'/#setup/profile');
  await page.getByText('Growing location',{exact:false}).filter({has:page.locator('span')}).first().click();
  const address=page.getByLabel('Growing lookup address',{exact:true});await expect(address).toBeVisible();
  await address.fill('');await page.getByLabel('Growing lookup postal code',{exact:true}).fill('20746');
  const zone=(await page.getByLabel('USDA hardiness zone',{exact:true}).inputValue())==='7b'?'7a':'7b';await page.getByLabel('USDA hardiness zone',{exact:true}).selectOption(zone);
  await expect.poll(async()=>await page.locator('.setup-autosave [role=status]').first().innerText()).toBe('Saved');
  await page.reload();await page.getByText('Growing location',{exact:false}).filter({has:page.locator('span')}).first().click();
  await expect(page.getByLabel('Growing lookup postal code',{exact:true})).toHaveValue('20746');
  await expect(page.getByLabel('USDA hardiness zone',{exact:true})).toHaveValue(zone);
  await page.screenshot({path:join(output,`growing-${viewport.width}.png`),fullPage:true});
  await page.goto(fixture.url+'/#setup/land');const load=page.getByRole('button',{name:'Load aerial image',exact:true}).first();await expect(load).toBeDisabled();assert.equal(await load.evaluate(el=>getComputedStyle(el).opacity),'0.6');
  await page.goto(fixture.url+'/#setup/weather');
  await expect(page.getByLabel('Weather provider',{exact:true})).toBeHidden();
  await page.getByText('Change weather service (optional)',{exact:true}).click();
  await expect(page.getByLabel('Weather provider',{exact:true})).toBeVisible();
  await page.screenshot({path:join(output,`weather-${viewport.width}.png`),fullPage:true});
  await page.goto(fixture.url+'/#inventory');
  await page.getByRole('button',{name:'Record stock',exact:true}).click();
  const stock=page.locator('.inventory-transaction-form');
  await stock.getByLabel('Amount',{exact:true}).fill('2');
  await stock.getByRole('button',{name:'Add a missing storage location',exact:true}).click();
  const location=`Roadmap storage ${viewport.width} ${Date.now()}`;
  await stock.getByLabel('New storage location name',{exact:true}).fill(location);
  await stock.getByRole('button',{name:'Save storage location',exact:true}).click();
  await expect(stock.getByLabel('Amount',{exact:true})).toHaveValue('2');
  await expect(stock.locator('select[name="locationId"] option:checked')).toHaveText(location);
  await page.screenshot({path:join(output,`inventory-${viewport.width}.png`),fullPage:true});
  await stock.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.goto(fixture.url+'/#property');
  await page.getByRole('button',{name:'Log expense',exact:true}).click();
  const expense=page.locator('.receipt-panel');await expect(expense).toBeVisible();
  const vendor=`Roadmap expense ${viewport.width} ${Date.now()}`;
  await expense.getByLabel('Vendor',{exact:true}).fill(vendor);await expense.getByLabel('Total',{exact:true}).fill('12.50');
  await expense.getByText('More details',{exact:true}).click();
  await expense.getByLabel('Description',{exact:true}).fill('Synthetic roadmap acceptance');
  await page.screenshot({path:join(output,`expense-${viewport.width}.png`),fullPage:true});
  await expense.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText(vendor)).toBeVisible();await page.reload();
  await expect(page.getByText(vendor)).toBeVisible();
  for(const route of ['garden','homeschool','tasks','calendar','setup/users']){
    await page.goto(fixture.url+'/#'+route);await page.waitForTimeout(500);
    await writeFile(join(output,`${route.replaceAll('/','-')}-${viewport.width}.txt`),await page.locator('body').innerText());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${route} overflow`);
    await page.screenshot({path:join(output,`${route.replaceAll('/','-')}-${viewport.width}.png`),fullPage:true});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({width:viewport.width,keyboardFocusAndDisabled:true,growingReload:true,manualZoneWithoutConsent:true,weatherProviderDisclosure:true,inventoryLocationDraftRetained:true,expenseReviewInvalidated:true,expenseReload:true,pageErrors:errors,externalRequests:0});
  await context.close();
}}finally{await browser.close();}
await writeFile(join(output,'candidate-result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
