import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
const config=JSON.parse((await readFile('artifacts/private-user-acceptance-login.json','utf8')).replace(/^\uFEFF/,''));
assert.equal(new URL(config.url).origin,'http://127.0.0.1:57353');
const auth=await fetch(config.url+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:config.username,password:config.password})});
assert.equal(auth.status,200);const session=await auth.json();
const candidate=false;
const ui=resolve((await readFile('artifacts/current-consent-hotfix-root.txt','utf8')).trim(),'dist');
const browser=await chromium.launch({headless:true}),checks=[];
try{for(const width of [1280,390]){
 const context=await browser.newContext({viewport:{width,height:900}}),errors=[];
 context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
 await context.addInitScript(({session,origin})=>{if(location.origin!==origin)return;sessionStorage.setItem('hearthland.auth.token.v1',session.token);sessionStorage.setItem('hearthland.auth.account.v1',JSON.stringify(session.user));},{session,origin:new URL(config.url).origin});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==new URL(config.url).origin)return route.abort();
  if(url.pathname.startsWith('/api/')){
   if(!['GET','HEAD'].includes(request.method()))return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Read-only presentation review"}'});
   return route.continue();
  }
  if(!candidate)return route.continue();
  const path=resolve(ui,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));assert.ok(!relative(ui,path).startsWith('..'));
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
  try{return route.fulfill({contentType:types[extname(path)]||'application/octet-stream',body:await readFile(path)});}catch{return route.fulfill({status:404,body:'Missing candidate asset'});}
 });
 const page=await context.newPage();
 await page.addLocatorHandler(page.getByRole('dialog',{name:'Create the right record'}),dialog=>dialog.getByRole('button',{name:'Skip',exact:true}).click());
 await page.goto(config.url+'/#setup/profile');
 await page.getByText('Growing location',{exact:false}).filter({has:page.locator('span')}).first().click();
 await expect(page.getByLabel('Growing lookup address',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Growing lookup postal code',{exact:true})).toBeVisible();
 await page.goto(config.url+'/#setup/weather');
 await expect(page.getByLabel('Weather provider',{exact:true})).toBeHidden();
 await page.getByText('Change weather service (optional)',{exact:true}).click();
 await expect(page.getByLabel('Weather provider',{exact:true})).toBeVisible();
 await page.goto(config.url+'/#setup/land');
 await expect(page.getByLabel('Full street address',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Estimated acreage',{exact:true})).toBeVisible();
 await expect(page.locator('.landmap-page a[href="#setup"]')).toHaveCount(0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.goto(config.url+'/#overview');
 await page.getByRole('button',{name:'Create task or event',exact:true}).click();
 await page.getByRole('button',{name:'Task Work that needs to be completed',exact:true}).click();
 await page.getByText('Date and assignment (optional)',{exact:true}).click();
 await expect(page.getByLabel(/^Assigned to/)).toBeVisible();
 await page.screenshot({path:`artifacts/roadmap-live-${width}.png`});
 assert.deepEqual(errors,[]);checks.push({width,mapPrerequisitesInline:true,quickAssignmentInline:true,growingInputsInline:true,weatherProviderDisclosure:true,farmWrites:0,pageErrors:errors});await context.close();
}await writeFile('artifacts/roadmap-live-result.json',JSON.stringify({checks},null,2));console.log(JSON.stringify({checks}));}finally{await browser.close();}
