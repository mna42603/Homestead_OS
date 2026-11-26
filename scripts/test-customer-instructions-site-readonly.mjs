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
 await page.goto(config.url+'/#setup/network');
 await expect(page.getByRole('heading',{name:'Connect without giving up control'})).toBeVisible();
 await expect(page.getByText('Tailscale is connected on the host.',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Do you already use a private VPN?').locator('option[value="no-vpn"]')).toHaveCount(1);
 await page.screenshot({path:`artifacts/device-onboarding-live-${width}.png`,fullPage:true});
 await page.goto(config.url+'/#device-check');
 await expect(page.getByRole('heading',{name:'Welcome to this device'})).toBeVisible();
 await page.getByRole('button',{name:'Check signed-in connection'}).click();
 await expect(page.getByText('Signed-in connection confirmed just now.',{exact:false})).toBeVisible();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.goto(config.url+'/#setup/network');
 await page.getByLabel('Do you already use a private VPN?').selectOption('no-vpn');
 await page.getByLabel('How would you like to connect?').selectOption('ngrok');
 await expect(page.getByText('Try a service-provided address',{exact:true})).toBeVisible();
 await expect(page.getByTestId('customer-tunnel-command')).toHaveCount(0);
 await expect(page.getByLabel('I have reviewed the service, costs, and traffic handling')).not.toBeChecked();
 await page.getByLabel('I have reviewed the service, costs, and traffic handling').check();
 await expect(page.getByTestId('customer-tunnel-command')).toBeVisible();
 await expect(page.getByLabel('Homestead OS local web port on the host')).toHaveValue('57353');
 await page.getByLabel('What do you see?').selectOption('upstream');
 await expect(page.locator('.connection-recovery')).toContainText('correct the port here');

 assert.deepEqual(errors,[]);checks.push({width,requiredCommandVisible:true,recoveryVisible:true,customerServiceChoice:true,realHostDetection:true,deviceCheck:true,farmWrites:0,pageErrors:errors});await context.close();
}await writeFile('artifacts/customer-instructions-live-result.json',JSON.stringify({checks},null,2));console.log(JSON.stringify({checks}));}finally{await browser.close();}
