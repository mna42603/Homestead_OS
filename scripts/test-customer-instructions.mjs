import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const login = JSON.parse((await readFile(join(root,'private-login.json'),'utf8')).replace(/^\uFEFF/,''));
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui=process.argv.includes('--candidate')?candidate:resolve('dist');
const output = resolve('artifacts/customer-instructions-review'); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1280,height:900},{width:768,height:1024},{width:390,height:844}]) {
  const context = await browser.newContext({viewport}); const page = await context.newPage(); page.setDefaultTimeout(30000); const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if(url.origin !== new URL(fixture.url).origin){external.push(url.origin);return route.abort();}
    if(url.pathname.startsWith('/api/')) return route.continue();
    const path = resolve(ui, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); assert.ok(!relative(ui,path).startsWith('..'));
    try {return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)});} catch{return route.fulfill({status:404,body:'Missing UI file'});}
  });
  await page.addLocatorHandler(page.getByRole('dialog',{name:'Create the right record'}), dialog => dialog.getByRole('button',{name:'Skip',exact:true}).click());


  await page.route('**/api/setup/network', route => route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({provider:'tailscale',state:'connected'})}));
  await page.goto(fixture.url+'/#device-check');
  await page.getByLabel('Username',{exact:true}).fill(login.username);
  await page.getByLabel('Password',{exact:true}).fill(login.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Welcome to this device'})).toBeVisible();
  await page.goto(fixture.url+'/#setup/network');
  await expect(page.getByText('Tailscale is connected on the host.',{exact:true})).toBeVisible();
  await page.getByLabel('Do you already use a private VPN?').selectOption('no-vpn');
  await page.getByLabel('How would you like to connect?').selectOption('ngrok');
  await expect(page.getByTestId('customer-tunnel-command')).toHaveCount(0);
  await page.getByLabel('I have reviewed the service, costs, and traffic handling').check();
  await expect(page.getByTestId('customer-tunnel-command')).toHaveText(`ngrok http http://127.0.0.1:${new URL(fixture.url).port} --inspect=false`);
  await page.getByLabel('Homestead OS local web port on the host').fill('0');
  await expect(page.getByTestId('customer-tunnel-command')).toHaveCount(0);
  await page.getByLabel('Homestead OS local web port on the host').fill(new URL(fixture.url).port);
  await expect(page.locator('.setup-autosave [role=status]')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByLabel('How would you like to connect?')).toHaveValue('ngrok');
  await expect(page.getByLabel('I have reviewed the service, costs, and traffic handling')).toBeChecked();
  await page.screenshot({path:join(output,`customer-service-${viewport.width}.png`),fullPage:true});
  await expect(page.getByTestId('customer-tunnel-command')).toBeVisible();
  const scenarios=[['install','close and reopen PowerShell'],['token','An API key or your account password is not an authtoken'],['upstream','correct the port here'],['stopped','does not restart this foreground command automatically'],['notice','choose Visit to continue'],['conflict','Do not stop an endpoint used by another application'],['limit','Homestead OS will not upgrade your plan'],['cellular','leave the cellular check pending']];
  for(const [symptom,recovery] of scenarios){
    await page.getByLabel('What do you see?').selectOption(symptom);
    await expect(page.locator('.connection-recovery')).toContainText(recovery);
    await expect(page.getByLabel('How would you like to connect?')).toHaveValue('ngrok');
    await expect(page.getByTestId('customer-tunnel-command')).toBeVisible();
  }
  await page.getByLabel('I have reviewed the service, costs, and traffic handling').uncheck();
  await expect(page.getByTestId('customer-tunnel-command')).toHaveCount(0);
  await expect(page.getByLabel('What do you see?')).toHaveCount(0);
  await page.getByLabel('I have reviewed the service, costs, and traffic handling').check();
  await expect(page.getByTestId('customer-tunnel-command')).toBeVisible();
  await expect(page.getByRole('heading',{name:'2. Install and check ngrok'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'3. Connect your ngrok account'})).toBeVisible();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:join(output,`instructions-${viewport.width}.png`),fullPage:true});
  await page.getByLabel('How would you like to connect?').selectOption('existing');
  await page.getByLabel('Homestead OS HTTPS address').fill('https://farm.homestead.net');
  await page.getByLabel('I opened this address and confirmed').check();
  await page.getByRole('button',{name:'Add device to checklist',exact:true}).click();
  const deviceName='Synthetic phone '+viewport.width+' '+Date.now();
  await page.getByLabel('Device name',{exact:true}).fill(deviceName);
  await page.getByLabel('Who will use it?').selectOption(owner.user.id);
  await page.getByLabel('Device OS and browser version').fill('Synthetic Chromium emulation');
  await expect(page.getByAltText('Scan to open Homestead OS on your device')).toBeVisible();
  await expect(page.getByRole('link',{name:'Open device setup',exact:true})).toHaveAttribute('href','https://farm.homestead.net/#device-check');
  await page.getByLabel('Connection works on home Wi-Fi',{exact:false}).check();
  await expect(page.locator('.setup-autosave [role=status]')).toHaveText('Saved');
  await page.reload();
  await page.getByLabel('Device',{exact:true}).selectOption({label:deviceName});
  await expect(page.getByLabel('Connection works on home Wi-Fi',{exact:false})).toBeChecked();
  await page.getByLabel('Do you already use a private VPN?').selectOption('other');
  await expect(page.getByAltText('Scan to open Homestead OS on your device')).toHaveCount(0);
  await page.getByLabel('Do you already use a private VPN?').selectOption('no-vpn');
  await page.getByLabel('I opened this address and confirmed').check();
  await page.getByLabel('Device',{exact:true}).selectOption({label:deviceName});
  await expect(page.getByLabel('Connection works on home Wi-Fi',{exact:false})).not.toBeChecked();
  await page.getByText('Prepare a self-managed HTTPS gateway',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Download gateway configuration'})).toBeDisabled();
  await page.getByLabel('I understand that running this configuration').check();
  await expect(page.getByRole('button',{name:'Download gateway configuration'})).toBeEnabled();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await expect(page.locator('.setup-autosave [role=status]')).toHaveText('Saved');
  await page.screenshot({path:join(output,`onboarding-${viewport.width}.png`),fullPage:true});
  await page.goto(fixture.url+'/#device-check');
  await expect(page.getByRole('heading',{name:'Welcome to this device'})).toBeVisible();
  await page.route('**/api/auth/me', route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"Simulated host unavailable"}'}));
  await page.getByRole('button',{name:'Check signed-in connection'}).click();
  await expect(page.getByText('Connection check failed.',{exact:false})).toBeVisible();
  await page.unroute('**/api/auth/me');
  await page.getByRole('button',{name:'Check signed-in connection'}).click();
  await expect(page.getByText('Signed-in connection confirmed just now.',{exact:false})).toBeVisible();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({width:viewport.width,requiredCommandVisible:true,recoveryScenarios:8,connectionFailureRetry:true,simulation:"user-reported symptoms plus intercepted local connection failure; no provider CLI or signup executed",customerServiceReview:true,customerServiceReload:true,qr:true,autosaveReload:true,modeInvalidatesChecks:true,gatewayReview:true,signedInCheck:true,qrLoginReturnsToDeviceSetup:true,discovery:'simulated API response',pageErrors:errors,externalRequests:external});
  await context.close();
} await writeFile(join(output,'result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results)); } finally { await browser.close(); }
