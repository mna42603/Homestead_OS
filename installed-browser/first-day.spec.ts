import { test, expect, type Page } from "@playwright/test";
const password=process.env.HOMESTEAD_ACCEPTANCE_PASSWORD!;
const phase=process.env.HOMESTEAD_ACCEPTANCE_PHASE;
test.beforeEach(async ({page,baseURL}) => {
  await page.addLocatorHandler(page.getByRole("dialog",{name:/Create the right record/}), async dialog => {
    await dialog.getByRole("button",{name:"Skip",exact:true}).click();
  });
  await page.route("**/*",route => {
    const url=route.request().url();
    if (url.startsWith(baseURL+"/") || url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
    return route.abort();
  });
});
async function flush(page: Page) {
  await page.evaluate(async () => { if (!await (window as any).homesteadPrepareToClose()) throw new Error("Writes are still pending"); });
}
async function signIn(page: Page) {
  await page.goto("/#setup/users");
  await page.getByLabel("Username",{exact:true}).fill("browser_owner");
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByLabel("Password",{exact:true})).toHaveCount(0);
  await page.goto("/#setup/users");
  await expect(page.getByRole("button",{name:"Sign out",exact:true})).toBeVisible();
}
test("first owner saves setup, completes work, and recovers access through the installed UI",async ({page}) => {
  test.skip(phase!=="create");
  await page.goto("/#setup/users");
  await page.getByLabel("Your name",{exact:true}).fill("Synthetic Browser Owner");
  await page.getByLabel("Username",{exact:true}).fill("browser_owner");
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Create owner account",exact:true}).click();
  await expect(page.getByLabel("Password",{exact:true})).toHaveCount(0);
  await page.goto("/#setup/users");
  await expect(page.getByRole("button",{name:"Sign out",exact:true})).toBeVisible();
  const recovery=page.getByRole("region",{name:"Owner recovery key"});
  await recovery.getByLabel("Your current password").fill(password);
  await recovery.getByRole("button",{name:"Create recovery key",exact:true}).click();
  await expect(recovery.getByRole("textbox",{name:"Your recovery key",exact:true})).toBeVisible();
  const key=await recovery.getByRole("textbox",{name:"Your recovery key",exact:true}).inputValue();
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  await recovery.getByRole("button",{name:"I have saved my recovery key"}).click();
  await page.goto("/#setup/profile");
  await page.getByLabel("Homestead name",{exact:true}).fill("Synthetic Restart Homestead");
  await page.getByRole("textbox",{name:"ZIP / postal code"}).fill("78624");
  await page.locator('input[type="file"]').setInputFiles({name:"synthetic-logo.svg",mimeType:"image/svg+xml",buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#356859"/></svg>')});
  await expect(page.getByText(/Logo scanned locally/)).toBeVisible();
  await page.getByRole("button",{name:"Save setup",exact:true}).click(); await flush(page);
  await page.reload();
  await expect(page.getByLabel("Homestead name",{exact:true})).toHaveValue("Synthetic Restart Homestead");
  await page.getByRole("button",{name:"Remove",exact:true}).click();
  await page.getByRole("button",{name:"Save setup",exact:true}).click(); await flush(page);
  await page.goto("/#tasks");
  await page.getByRole("button",{name:"Create task",exact:true}).click();
  const form=page.getByRole("dialog",{name:"Plan the work"});
  await form.getByRole("textbox",{name:/^Title/}).fill("Synthetic installed fence inspection");
  await form.getByRole("button",{name:"Save task",exact:true}).click();
  await expect(form).toHaveCount(0); await flush(page);
  await page.getByRole("button",{name:"Complete task",exact:true}).click();
  const details=page.getByRole("dialog",{name:"Synthetic installed fence inspection"});
  await details.getByRole("button",{name:"Complete work",exact:true}).click();
  await expect(details).toContainText("Completed by");
  await details.getByRole("button",{name:"Close task details"}).click(); await flush(page);
  await page.goto("/#setup/users");
  await page.getByRole("button",{name:"Sign out",exact:true}).click();
  await page.getByRole("button",{name:"Forgot your owner password?"}).click();
  const recover=page.getByRole("region",{name:"Recover owner account"});
  await recover.getByLabel("Owner username",{exact:true}).fill("browser_owner");
  await recover.getByLabel("Saved recovery key").fill(key);
  await recover.getByLabel("New owner password",{exact:true}).fill(password);
  await recover.getByLabel("Confirm new owner password",{exact:true}).fill(password);
  await recover.getByRole("button",{name:"Reset owner password",exact:true}).click();
  await expect(recover).toContainText("Password reset.");
  await signIn(page); await flush(page);
});
test("service restart retains setup and completed history in a fresh browser at four widths",async ({page}) => {
  test.skip(phase!=="verify");
  await signIn(page);
  for (const width of [1366,768,390,320]) {
    await page.setViewportSize({width,height:900});
    await page.goto("/#setup/profile");
    await expect(page.getByLabel("Homestead name",{exact:true})).toHaveValue("Synthetic Restart Homestead");
    await page.goto("/#tasks");
    await page.getByRole("button",{name:"completed",exact:true}).click();
    const task=page.getByRole("button",{name:/Synthetic installed fence inspection/});
    await expect(task).toBeVisible(); await task.click();
    const details=page.getByRole("dialog",{name:"Synthetic installed fence inspection"});
    await expect(details).toContainText("Completed by");
    const bounds = await details.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await details.getByRole("button",{name:"Close task details"}).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  }
});
