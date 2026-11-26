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
const output = resolve('artifacts/process-controls-review'); await mkdir(output, { recursive: true });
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
  await page.goto(fixture.url+'/#setup/land');
  await expect(page.getByRole('heading',{name:'Land Map',exact:true})).toBeVisible();
  await page.getByLabel('Full street address',{exact:true}).fill('4600 Silver Hill Rd, Suitland, MD 20746');
  const prior=Number(await page.getByLabel('Estimated acreage',{exact:true}).inputValue());
  const acres=(prior===3.28?3.29:3.28).toFixed(2);
  await page.getByLabel('Estimated acreage',{exact:true}).fill(acres);
  await expect(page.locator('.landmap-setup .setup-autosave [role=status]')).toHaveText('Saved');
  await page.reload();await expect(page.getByLabel('Estimated acreage',{exact:true})).toHaveValue(acres);
  await expect(page.locator('.landmap-page a[href="#setup"]')).toHaveCount(0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const button of await page.locator('button[data-process-action]:visible').all()) {
    const style=await button.evaluate(el=>{const s=getComputedStyle(el);return {height:el.getBoundingClientRect().height,font:s.fontSize,radius:s.borderRadius,color:s.color,bg:s.backgroundColor};});
    assert.ok(style.height>=44);assert.equal(style.font,'14px');assert.equal(style.radius,'9px');assert.notEqual(style.color,style.bg);
  }
  await page.screenshot({path:join(output,`map-${viewport.width}.png`),fullPage:true});
  await page.goto(fixture.url+'/#overview');
  await page.getByRole('button',{name:'Create task or event',exact:true}).click();
  await page.getByRole('button',{name:'Task Work that needs to be completed',exact:true}).click();
  const taskTitle=`Refinement task ${viewport.width} ${Date.now()}`;
  await page.getByLabel('Task name',{exact:true}).fill(taskTitle);
  await page.getByText('Date and assignment (optional)',{exact:true}).click();
  await page.getByLabel(/^Assigned to/).selectOption(owner.user.id);
  await page.getByLabel('Due date',{exact:true}).fill('2026-09-22');
  for(const button of await page.locator('button[data-process-action]:visible').all()) {
    const style=await button.evaluate(el=>{const s=getComputedStyle(el);return {height:el.getBoundingClientRect().height,font:s.fontSize,radius:s.borderRadius,color:s.color,bg:s.backgroundColor};});
    assert.ok(style.height>=44);assert.equal(style.font,'14px');assert.equal(style.radius,'9px');assert.notEqual(style.color,style.bg);
  }
  await page.screenshot({path:join(output,`quick-task-${viewport.width}.png`)});
  const actionColors=await page.getByRole('button',{name:'Create task',exact:true}).evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));
  assert.notEqual(actionColors.color,actionColors.background,'Primary action text is invisible');
  await page.getByRole('button',{name:'Create task',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'What needs doing?',exact:true})).toHaveCount(0);
  const findTask=async()=>(await api(owner.token,'/api/data/records?owner=tasks&limit=500')).items.find(row=>row.payload.title===taskTitle);
  await expect.poll(async()=>Boolean(await findTask())).toBe(true);
  const task=(await findTask()).payload;assert.ok(task.assigneeIds.includes(owner.user.id));assert.equal(task.dueDate,'2026-09-22');
  await page.goto(fixture.url+'/#inventory');
  await page.getByRole('button',{name:'Add item',exact:true}).click();
  const itemName=`Refinement supply ${viewport.width} ${Date.now()}`;
  await page.getByLabel('Item name',{exact:true}).fill(itemName);
  await page.getByRole('button',{name:'Save and add starting stock',exact:true}).click();
  const stock=page.locator('.inventory-transaction-form');await expect(stock).toBeVisible();
  await expect(stock.locator('select[name="itemId"] option:checked')).toHaveText(itemName);
  await expect(stock.locator('select[name="kind"]')).toHaveValue('opening-balance');
  await stock.getByLabel('Amount',{exact:true}).fill('5');
  await stock.getByRole('button',{name:'Record transaction',exact:true}).click();
  await expect(stock).toHaveCount(0);await page.reload();
  await expect(page.locator('.inventory-list article').filter({hasText:itemName})).toContainText('5 available');
  await page.getByRole('button',{name:'Add item',exact:true}).click();
  await page.getByLabel('Item name',{exact:true}).fill(itemName+' reload recovery');
  await page.route('**/api/data/records?**',async route=>{
    if(new URL(route.request().url()).searchParams.get('owner')==='inventory')return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Synthetic inventory reload interruption"}'});
    return route.fallback();
  });
  await page.getByRole('button',{name:'Save and add starting stock',exact:true}).click();
  await expect(page.locator('.inventory-error')).toBeVisible();
  await expect(stock).toHaveCount(0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({width:viewport.width,buttonContract:true,mapSetupInPlace:true,mapReloadPersisted:true,quickTaskAssigned:true,startingStockSelected:true,stockReloadPersisted:true,failedInventoryReloadDoesNotOpenWrongItem:true,pageErrors:errors,externalRequests:0});
  await context.close();
}}finally{await browser.close();}
await writeFile(join(output,process.argv.includes('--candidate')?'candidate-result.json':'result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
