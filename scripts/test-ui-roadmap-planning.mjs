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
const output = resolve(process.argv.includes('--candidate')?'artifacts/roadmap-planning-review':'artifacts/roadmap-planning-source-review'); await mkdir(output, { recursive: true });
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


  await page.goto(fixture.url+'/#garden');await page.getByText(`Synthetic market row ${viewport.width===1280?4:viewport.width===768?5:6}`,{exact:true}).first().click();
  await page.getByRole('button',{name:'Plan a crop',exact:true}).click();
  await expect(page.getByText('Placement, quantity, and spacing (optional)',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Calculate guidance',exact:true}).click();
  await expect(page.getByText('Work included in this plan',{exact:true})).toBeVisible();
  const stages=page.locator('.stage-row');
  for(let i=0;i<await stages.count();i++){
    const row=stages.nth(i),check=row.locator('input[type=checkbox]').first();
    if(await check.isChecked())await row.locator('input[type=date]').first().fill(`2027-04-${String(10+i).padStart(2,'0')}`);
  }
  const proceed=page.locator('.proceed-choice input');if(await proceed.count())await proceed.check();
  await page.screenshot({path:join(output,`garden-review-${viewport.width}.png`),fullPage:true});
  await page.getByRole('button',{name:'Accept plan and create work',exact:true}).click();
  await writeFile(join(output,'garden-after-accept.txt'),await page.locator('body').innerText());await expect(page.getByRole('button',{name:'Plan accepted',exact:true})).toBeDisabled();
  await page.reload();await expect(page.locator('.garden-workspace')).toContainText('accepted');
  await page.goto(fixture.url+'/#homeschool');
  const planning=page.locator('.homeschool-planning');
  await planning.getByRole('button',{name:'Course',exact:true}).click();
  if(await planning.getByRole('button',{name:'Add school year',exact:true}).count()){
    await planning.getByRole('button',{name:'Add school year',exact:true}).click();
    await planning.getByLabel('Name',{exact:true}).fill('Roadmap learning year');
    await planning.getByLabel('Starts',{exact:true}).fill('2026-09-01');await planning.getByLabel('Ends',{exact:true}).fill('2027-08-31');
    await planning.getByRole('button',{name:'Save school year',exact:true}).click();
  }
  if(await planning.getByRole('button',{name:'Create learner profile here',exact:true}).count()){
    const options=planning.locator('select[name=participantId] option:not([disabled])');const id=await options.first().getAttribute('value');
    await planning.locator('select[name=participantId]').selectOption(id);
    await planning.getByRole('button',{name:'Create learner profile here',exact:true}).click();
  }
  if(await planning.locator('.homeschool-resources').count()){
    const resources=planning.locator('.homeschool-resources');await resources.getByRole('button',{name:'Add resource',exact:true}).first().click();
    await resources.locator('input[name=title]').fill('Roadmap field science');await resources.locator('form').getByRole('button',{name:'Add resource',exact:true}).click();
    const plans=planning.locator('.homeschool-plans');await plans.getByRole('button',{name:'New plan',exact:true}).click();
    const resourceId=await plans.locator('select[name=resourceId] option:not([disabled])').first().getAttribute('value');
    await plans.locator('select[name=resourceId]').selectOption(resourceId);await plans.locator('input[name=learnerIds]').first().check();
    await plans.getByLabel('Term or year',{exact:true}).fill('2026–27');await plans.getByRole('button',{name:'Save plan',exact:true}).click();
  }
  const course=`Roadmap course ${viewport.width} ${Date.now()}`;
  await planning.getByLabel('Course title',{exact:true}).fill(course);
  const learner=await planning.locator('select[name=learner] option').first().getAttribute('value');await planning.locator('select[name=learner]').selectOption(learner);
  await planning.getByRole('button',{name:'Save course',exact:true}).click();
  await planning.getByRole('button',{name:'Unit',exact:true}).click();
  await planning.locator('select[name=course]').selectOption({label:course});await planning.getByLabel('Unit title',{exact:true}).fill('Seed observation');
  await planning.getByLabel('Starts',{exact:true}).fill('2027-04-01');await planning.getByLabel('Target finish',{exact:true}).fill('2027-05-01');
  await planning.getByRole('button',{name:'Save unit',exact:true}).click();
  await planning.locator('.homeschool-resource-list article').filter({hasText:course}).getByRole('button',{name:'Review schedule',exact:true}).click();
  const review=planning.locator('.homeschool-import-review').filter({hasText:course}).filter({has:page.getByRole('button',{name:'Accept schedule',exact:true})});
  await expect(review.locator('li')).toHaveCount(5);
  await page.screenshot({path:join(output,`school-review-${viewport.width}.png`),fullPage:true});
  await review.getByRole('button',{name:'Accept schedule',exact:true}).click();
  await expect(planning).toContainText('Reviewed Tasks and Calendar dates created.');
  await page.reload();await expect(page.locator('.homeschool-planning')).toContainText(course);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({width:viewport.width,gardenAccepted:true,schoolPrerequisitesInline:true,schoolScheduleReviewed:true,schoolAcceptedReload:true,pageErrors:errors,externalRequests:0});await context.close();
}}finally{await browser.close();}
await writeFile(join(output,'candidate-result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
