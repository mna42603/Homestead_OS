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
const ui=resolve('dist');
const output = resolve('artifacts/monday-customer-presentation/build/screens'); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1366,height:900}]) {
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
  const name=page.getByLabel('Homestead name (optional)',{exact:true}); if(await name.inputValue()!=='Willow Creek Demo'){await name.fill('Willow Creek Demo');await expect(page.locator('.onboarding-page .setup-autosave [role=status]')).toHaveText('Saved');}
  await page.locator('summary').filter({hasText:'Modules & farm preferences'}).click();
  const homeschool=page.locator('.settings-module').filter({has:page.locator('b',{hasText:/^Homeschool$/})}).locator('input');
  if(!await homeschool.isChecked()){await homeschool.check();await expect(page.locator('.settings-workflows .setup-autosave [role=status]')).toHaveText('Saved');}
  await page.goto(fixture.url+'/#homeschool');
  await expect(page.getByRole('heading',{name:'Homeschool',exact:true})).toBeVisible();
  await page.goto(fixture.url+'/#livestock/settings/species');
  await expect(page.getByRole('checkbox',{name:'Chickens',exact:true})).toBeVisible();
  await page.getByRole('checkbox',{name:'Chickens',exact:true}).check();
  await page.getByRole('checkbox',{name:'Cattle',exact:true}).check();
  await page.getByRole('button',{name:'Save settings',exact:true}).click();
  await expect(page.getByText('Settings saved to the shared authority. Historical records were not changed.',{exact:true})).toBeVisible();
  for(const item of [{kind:'task',title:'Check pasture water',date:'2026-09-21'},{kind:'task',title:'Harvest the kitchen garden',date:'2026-09-22'},{kind:'event',title:'Farm walk and weekly planning',date:'2026-09-21',time:'09:00'},{kind:'event',title:'Farrier visit',date:'2026-09-23',time:'14:30'}]){
    const records=await api(owner.token,'/api/data/records?owner='+ (item.kind==='task'?'tasks':'calendar')+'&limit=500');
    if(records.items.some(r=>r.payload.title===item.title))continue;
    await page.goto(fixture.url+'/#overview');
    await page.getByRole('button',{name:'Create task or event',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:item.kind==='task'?/^Task Work/:/^Calendar event Something/}).click();
    const form=page.getByRole('dialog');
    if(item.kind==='task'){
      await form.getByLabel('Task name',{exact:true}).fill(item.title);
      await form.locator('summary').filter({hasText:'Choose a different date'}).click();
      await form.getByLabel('Due date',{exact:true}).fill(item.date);
      await form.getByRole('button',{name:'Create task',exact:true}).click();
    }else{
      await form.getByLabel('Event title',{exact:true}).fill(item.title);
      await form.getByLabel('Date',{exact:true}).fill(item.date);
      await form.getByLabel('All day',{exact:true}).uncheck();
      await form.getByLabel('Time',{exact:true}).fill(item.time);
      await form.getByRole('button',{name:'Create event',exact:true}).click();
    }
    await expect(form).toHaveCount(0);
    await expect(page.getByText('Saving changes to this computer… Keep this window open until saving finishes.',{exact:true})).toHaveCount(0,{timeout:30000});
  }
  const captured=[];
  for(const route of ['overview','tasks','calendar','garden','livestock','property','inventory','homeschool','weather-history','setup/profile','setup/weather','setup/users','setup/backup']) {
    await page.goto(fixture.url+'/#'+route);
    await expect(page.locator('.content h1, .content h2').first()).toBeVisible();
    await expect(page.getByRole('heading',{name:'Opening this page…',exact:true})).toHaveCount(0);
    if(route==='tasks')await expect(page.locator('.todo-list > article').first()).toBeVisible();
    if(route==='calendar'){await expect(page.getByText('Loading scheduled tasks…',{exact:true})).toHaveCount(0,{timeout:30000});await expect(page.getByText('Loading events…',{exact:true})).toHaveCount(0,{timeout:30000});await expect(page.getByText('Farm walk and weekly planning',{exact:true}).first()).toBeVisible();}
    await expect(page.getByText('Saving changes to this computer… Keep this window open until saving finishes.',{exact:true})).toHaveCount(0,{timeout:30000});
    await page.evaluate(()=>window.scrollTo(0,0));
    const file=route.replaceAll('/','-')+'.png';
    await page.screenshot({path:join(output,file),clip:{x:300,y:85,width:1040,height:780}});
    captured.push(route); console.log(JSON.stringify({captured:route}));
  }
  await writeFile(join(output,'capture.json'),JSON.stringify({syntheticOnly:true,url:fixture.url,captured,pageErrors:errors},null,2));
  console.log(JSON.stringify({captured:captured.length,pageErrors:errors}));
  await context.close();
}}finally{await browser.close();}
