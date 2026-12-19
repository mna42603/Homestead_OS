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
const output = resolve('artifacts/roadmap-creation-review'); await mkdir(output, { recursive: true });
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


  await page.goto(fixture.url+'/#property');
  const assets=page.locator('.asset-workspace');await assets.getByRole('button',{name:'Add asset',exact:true}).click();
  const editor=assets.locator('.asset-editor'),name=`Roadmap asset ${viewport.width} ${Date.now()}`;
  await editor.locator('input[name=name]').fill(name);await editor.locator('select[name=assetTypeId]').selectOption('utility-tractor');
  await expect(editor.locator('input[name=serialNumber]')).toBeHidden();
  await expect(editor.locator('select[name=conditionRating]')).toBeVisible();
  await page.screenshot({path:join(output,`asset-${viewport.width}.png`)});
  await editor.getByRole('button',{name:'Save asset',exact:true}).click();await expect(editor).toHaveCount(0);
  await expect(assets).toContainText(name);await page.reload();await expect(page.locator('.asset-workspace')).toContainText(name);
  await page.getByText(name,{exact:true}).first().click();
  const maintenance=page.locator('.maintenance-panel');
  await maintenance.getByRole('button',{name:'Plan',exact:true}).click();
  const form=maintenance.locator('form').first();await form.locator('input[name=title]').fill('Roadmap monthly inspection');
  await form.locator('input[name=intervalValue]').fill('30');await form.locator('input[name=nextDueDate]').fill('2027-04-01');
  await form.locator('input[name=verificationRequired]').check();
  await expect(form.getByLabel('Maintenance plan preview',{exact:true})).toContainText('30 days');
  await expect(form.getByLabel('Maintenance plan preview',{exact:true})).toContainText('needs verification');
  await page.screenshot({path:join(output,`maintenance-${viewport.width}.png`)});
  await form.getByRole('button',{name:'Save plan',exact:true}).click();await expect(form).toHaveCount(0);
  await expect(maintenance).toContainText('Roadmap monthly inspection');
  await page.goto(fixture.url+'/#livestock');await page.getByRole('button',{name:'Add livestock group',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByLabel('Group review',{exact:true})).toBeVisible();
  await page.screenshot({path:join(output,`group-${viewport.width}.png`)});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const groupName=`Roadmap herd ${viewport.width} ${Date.now()}`;
  await dialog.getByLabel('Group name',{exact:true}).fill(groupName);
  await dialog.getByLabel('Opening count',{exact:true}).fill('3');
  await dialog.getByLabel('Female count',{exact:true}).fill('1');await dialog.getByLabel('Male count',{exact:true}).fill('1');
  await dialog.getByLabel('Source snapshot (required)',{exact:true}).fill('Synthetic acquisition source');
  await expect(dialog.getByLabel('Group review',{exact:true})).toContainText('1 sex unknown');
  await expect(page.getByText(/Saving changes to this computer/)).toBeHidden({timeout:30000});
  let interruptGroupSave=true;
  await page.route('**/api/data/transactions',async route=>{
    const body=route.request().postDataJSON();
    if(interruptGroupSave && body?.writes?.some(write=>write.owner==='livestock'))return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Synthetic group save interruption"}'});
    return route.fallback();
  });
  await dialog.getByRole('button',{name:'Save group',exact:true}).click();
  try{await expect(dialog.getByRole('button',{name:'Retry group save',exact:true})).toBeVisible({timeout:30000});}catch(error){await writeFile(join(output,'group-save-failure.txt'),await dialog.innerText());throw error;}
  await expect(dialog.getByLabel('Group name',{exact:true})).toHaveValue(groupName);
  interruptGroupSave=false;await dialog.getByRole('button',{name:'Retry group save',exact:true}).click();
  await expect(dialog).toHaveCount(0,{timeout:30000});
  await page.reload();await expect(page.locator('body')).toContainText(groupName,{timeout:30000});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({width:viewport.width,assetSavedReload:true,maintenancePreviewAndSave:true,groupReviewVisible:true,groupCreatedReload:true,groupInterruptedSaveRetained:true,pageErrors:errors,externalRequests:0});await context.close();
}}finally{await browser.close();}
await writeFile(join(output,'candidate-result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
