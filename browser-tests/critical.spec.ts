import { expect, test, type Page } from "@playwright/test";

const profile = { name: "Browser QA Homestead", postalCode: "78624", interests: ["garden", "livestock", "property"], practices: { animals: [], garden: [], property: [] } };
const viewports = [
  { name: "phone-320", width: 320, height: 800 }, { name: "phone-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 }, { name: "tablet-landscape", width: 1024, height: 768 },
  { name: "desktop-1366", width: 1366, height: 768 }, { name: "desktop-1440", width: 1440, height: 900 }, { name: "desktop-1920", width: 1920, height: 1080 },
];

async function fixture(page: Page) {
  await page.addInitScript((value) => {
    if (sessionStorage.getItem("browser-fixture-initialized")) return;
    localStorage.clear(); sessionStorage.clear();
    localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify(value));
    localStorage.setItem("homestead.walkthrough.v1", JSON.stringify({ version: 1, completedReleaseIds: ["2026-08-create-and-feedback"], progress: null }));
    sessionStorage.setItem("browser-fixture-initialized", "true");
  }, profile);
}
async function visualFixture(page: Page) {
  await page.clock.install({ time: new Date("2026-08-04T12:00:00.000Z") });
  await fixture(page);
}
async function managerFixture(page: Page) {
  const farmContextId = "farm:browser-qa", now = "2026-08-04T00:00:00.000Z", ownerId = "browser-qa-owner";
  const records: Array<Record<string, unknown>> = [];
  await page.route("**/api/data/context", route => route.fulfill({ json: { installationId: "installation:browser-qa", farmContextId } }));
  const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
  await page.route("**/api/users", route => route.fulfill({ json: [account] }));
  await page.route("**/api/auth/bootstrap-status", route => route.fulfill({ json: { needs_owner: false } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: account }));
  await page.route("**/api/data/migrations/browser", async route => {
    const request = route.request(), body = request.postDataJSON() as { runId: string; items: Array<{ records: Array<Record<string, unknown>> }> };
    body.items.flatMap(item => item.records).forEach((write) => { const record = { ...write, farmContextId, recordVersion: 1, status: write.status ?? "active", createdAt: now, updatedAt: now, deletedAt: null }; const index = records.findIndex(item => item.id === record.id); if (index >= 0) records[index] = record; else records.push(record); });
    await route.fulfill({ json: { runId: body.runId, imported: records.length, skipped: 0 } });
  });
  await page.route("**/api/data/transactions", async route => {
    const body = route.request().postDataJSON() as { operationId: string; writes: Array<Record<string, unknown>> };
    const saved = body.writes.map((write) => ({ ...write, farmContextId, recordVersion: 1, status: write.status ?? "active", createdAt: now, updatedAt: now, deletedAt: null }));
    saved.forEach((record) => { const index = records.findIndex(item => item.id === record.id); if (index >= 0) records[index] = record; else records.push(record); });
    await route.fulfill({ json: { operationId: body.operationId, records: saved, replayed: false } });
  });  await page.route("**/api/data/records?*", route => {
    const owner = new URL(route.request().url()).searchParams.get("owner");
    route.fulfill({ json: { items: records.filter(record => !owner || record.owner === owner), nextCursor: null, limit: 500 } });
  });
  await page.addInitScript(({ farmContextId, now, ownerId, value }) => {
    if (sessionStorage.getItem("browser-manager-fixture-initialized")) return;
    localStorage.clear(); sessionStorage.clear();
    const registry = { schemaVersion: 1, productMode: "single-farm-v1", installation: { id: "installation:browser-qa", label: "Browser fixture", createdAt: now }, households: [{ id: "household:browser-qa", installationId: "installation:browser-qa", name: "Browser household", status: "active", createdAt: now }], farms: [{ id: farmContextId, householdId: "household:browser-qa", name: "Browser farm", status: "active", createdAt: now, archivedAt: null }], properties: [{ id: "property:browser-qa", farmContextId, name: "Browser property", status: "active", createdAt: now, archivedAt: null }], memberships: [{ id: "membership:browser-qa", participantId: ownerId, farmContextId, roles: ["owner"], status: "active", createdAt: now, archivedAt: null }], activeFarmContextId: farmContextId, migratedLegacyAliases: ["local"], updatedAt: now };
    const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
    const identity = { schemaVersion: 1, farmContextId, accounts: { [ownerId]: { id: ownerId, status: "active", createdAt: now, updatedAt: now, username: account.username, role: account.role, permissions: account.permissions, displayName: account.display_name } }, participants: { [ownerId]: { id: ownerId, accountId: ownerId, farmContextId, displayName: account.display_name, color: account.color, type: "owner", status: "active", updatedAt: now, inactiveLabel: account.display_name } }, profiles: {}, migratedLegacyKeys: ["hearthland.participants.cache.v1", "hearthland.auth.account.v1"], updatedAt: now };
    localStorage.setItem("hearthland.context.registry.v1", JSON.stringify(registry)); localStorage.setItem("hearthland.identity.v1", JSON.stringify(identity)); localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify(value)); sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(account)); sessionStorage.setItem("browser-manager-fixture-initialized", "true");
  }, { farmContextId, now, ownerId, value: profile });
}
async function propertyExpenseFixture(page: Page) {
  await managerFixture(page);
  await page.addInitScript(() => {
    localStorage.setItem("hearthland.assets.v1", JSON.stringify([{ id: "asset:browser-tractor", homesteadId: "local", assetTypeId: "utility-tractor", name: "Browser fixture tractor", source: { owner: "property", recordId: null } }]));
    localStorage.setItem("hearthland.expenses.v1", JSON.stringify([{ id: "expense:browser-repair", homesteadId: "local", expenseDate: "2026-08-04", vendor: "Browser fixture cooperative", description: "Pump repair", subtotalCents: 12500, taxCents: 0, feesCents: 0, discountsCents: 0, totalCents: 12500, currency: "USD", paymentMethod: "", paymentAccount: "", receiptId: null, allocations: [{ id: "allocation:browser-repair", assetId: "asset:browser-tractor", relatedAssetIds: [], maintenancePlanId: null, maintenanceHistoryId: null, taskId: null, completionId: null, receiptLineItemId: null, vendorId: null, vendorReference: "Browser fixture cooperative", costClassification: "service-labor", linkHistory: [], propertyLocation: "", project: "", operationalCategoryId: "repair", accountingCategoryId: "", amountCents: 12500, businessUsePercent: 100 }], reviewClassification: "repair", notes: "", confirmed: true, createdAt: "2026-08-04T00:00:00.000Z", updatedAt: "2026-08-04T00:00:00.000Z" }]));
  });
}
async function overflow(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>("*")].map((element) => ({ tag: element.tagName, className: element.className, right: Math.ceil(element.getBoundingClientRect().right), width: window.innerWidth })).filter((item) => item.right > item.width + 1).slice(0, 12));
}
function consoleAudit(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test.describe("critical production browser journeys", () => {
  test("shell routes remain contained across the required viewport matrix", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page);
    for (const viewport of viewports) {
      await page.setViewportSize(viewport); await page.goto("/#overview");
      await expect(page.getByRole("heading", { name: /Welcome to Browser QA Homestead/ })).toBeVisible();
      expect(await overflow(page)).toEqual([]);
      await page.goto("/#tasks"); await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();
      expect(await overflow(page)).toEqual([]);
      await page.goBack(); await expect(page.getByRole("heading", { name: /Welcome to Browser QA Homestead/ })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("primary navigation keeps hash, active state, keyboard activation, and route focus synchronized", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 1366, height: 768 }); await page.goto("/#overview");
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    for (const [label, route] of [["Tasks", "tasks"], ["Calendar", "calendar"], ["Livestock", "livestock"], ["Garden", "garden"], ["Property", "property"], ["Weather", "weather-history"]] as const) {
      const link = navigation.getByRole("link", { name: new RegExp(`^${label}`) });
      await link.focus(); await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`#${route}$`));
      await expect(link).toHaveAttribute("aria-current", "page");
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
    }
    await page.goBack(); await expect(page).toHaveURL(/#property$/); await page.goForward(); await expect(page).toHaveURL(/#weather-history$/);
    expect(errors).toEqual([]);
  });
  test("Overview Create distinguishes task and calendar event before mutation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview");
    const trigger = page.getByRole("button", { name: "Create task or event" }); await expect(trigger).toBeVisible(); await trigger.click();
    const dialog = page.getByRole("dialog"); await expect(dialog).toContainText("What do you want to create?");
    await expect(dialog.getByRole("button", { name: /Task/ })).toBeVisible(); await expect(dialog.getByRole("button", { name: /Calendar event/ })).toBeVisible();
    await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("Overview Create opens both Task and Calendar Event paths without mutation on cancel", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview");
    const trigger = page.getByRole("button", { name: "Create task or event" }); await trigger.click();
    let dialog = page.getByRole("dialog"); await dialog.getByRole("button", { name: "Task" }).click();
    await expect(dialog).toContainText("What needs doing?"); const taskName = dialog.getByRole("textbox", { name: "Task name" }); await taskName.fill("Browser-only task"); await dialog.getByRole("button", { name: "Back" }).click();
    await expect(dialog).toContainText("What do you want to create?"); await dialog.getByRole("button", { name: "Calendar event" }).click();
    await expect(dialog).toContainText("What is scheduled?"); const eventTitle = dialog.getByRole("textbox", { name: "Event title" }); await eventTitle.fill("Browser-only event"); await dialog.getByRole("button", { name: "Close quick create" }).click();
    await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Calendar direct event creation enters, cancels, and restores focus", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 768, height: 1024 }); await page.goto("/#calendar");
    const trigger = page.getByRole("button", { name: "Create event" }); await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Add to calendar" }); await expect(dialog).toBeVisible();
    const title = dialog.getByRole("textbox", { name: "Title" }); await title.fill("Browser-only calendar event"); await expect(title).toHaveValue("Browser-only calendar event");
    await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Calendar Event Plan creates one scheduled event and visibility-bounded preparation work", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Event Plan authority uses the production fixture.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#calendar");
    const walkthrough = page.getByRole("dialog", { name: /Create the right/ }); await walkthrough.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Plan event work" }).click();
    const dialog = page.getByRole("dialog", { name: "Plan an event and its work" }); await dialog.getByRole("textbox", { name: "Title" }).fill("Browser festival");
    await dialog.getByLabel("First preparation Task").fill("Set up signs"); await dialog.getByLabel("Days before / after event").fill("0"); await dialog.getByLabel("Repeat this Event Plan").selectOption("annual");
    await dialog.getByRole("button", { name: "Save event" }).click(); await expect(dialog).toHaveCount(0);
    const eventItem = page.getByRole("button", { name: /Browser festival/ }).first(); await expect(eventItem).toBeVisible(); await expect(page.getByRole("button", { name: /Set up signs/ })).toBeVisible(); await eventItem.click();
    const detail = page.getByRole("dialog", { name: "Browser festival" }); await expect(detail).toContainText("Reusable Event Plan"); await expect(detail).toContainText("template version 1"); await detail.getByRole("button", { name: "Use this plan again" }).click(); await expect(detail).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Browser festival/ })).toHaveCount(2); expect(errors).toEqual([]);
  });
  test("Calendar week-start setting persists and reorders only the displayed week", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Settings persistence uses the production authority fixture.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#setup/profile");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const weekStart = page.getByLabel("First day of Calendar week"); await expect(weekStart).toHaveValue("monday"); await weekStart.selectOption("sunday");
    const save = page.getByRole("button", { name: "Save settings" }); await save.click(); await expect(page.locator(".setup-save span").filter({ hasText: "Settings saved to the shared authority." })).toHaveCount(1);
    await page.goto("/#calendar"); const firstDay = page.locator(".week-board .calendar-day").first(); await expect(firstDay).toContainText("Sun");
    await page.reload(); const persisted = await page.evaluate(async () => (await (await fetch("/api/data/records?owner=settings&limit=500")).json()).items); const calendarPreferenceRecords = persisted.filter((record: { id: string }) => record.id.includes("hearthland.settings.v1")); expect(calendarPreferenceRecords).toHaveLength(1); expect(calendarPreferenceRecords).toEqual(expect.arrayContaining([expect.objectContaining({ payload: expect.objectContaining({ capabilities: expect.objectContaining({ "capability.calendar-week-start": expect.objectContaining({ value: "sunday" }) }) }) })])); await expect(page.locator(".week-board .calendar-day").first()).toContainText("Sun"); await page.goto("/#setup/profile"); await expect(page.getByLabel("First day of Calendar week")).toHaveValue("sunday"); expect(errors).toEqual([]);
  });

  test("Calendar creates, opens, and closes a standalone event with focus restoration", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 768, height: 1024 }); await page.goto("/#calendar");
    const walkthrough = page.getByRole("dialog", { name: /Create the right/ }); await walkthrough.getByRole("button", { name: "Skip" }).click(); const trigger = page.getByRole("button", { name: "Create event" }); await trigger.click();
    const form = page.getByRole("dialog", { name: /Add to calendar/ }); await form.getByRole("textbox", { name: "Title" }).fill("Browser lifecycle event"); await form.getByRole("button", { name: "Save event" }).click(); await expect(form).toHaveCount(0);
    const item = page.getByRole("button", { name: /Browser lifecycle event/ }); await expect(item).toBeVisible(); await item.click(); const detail = page.getByRole("dialog", { name: "Browser lifecycle event" }); await expect(detail).toContainText("Calendar event"); await detail.getByRole("button", { name: "Close event details" }).click(); await expect(detail).toHaveCount(0); await expect(item).toBeFocused(); expect(errors).toEqual([]);
  });  test("Tasks direct creation defaults to Today and cancels with focus restoration", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 768, height: 1024 }); await page.goto("/#tasks");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(walkthrough).toBeVisible(); await walkthrough.getByRole("button", { name: "Skip" }).click(); await expect(walkthrough).toHaveCount(0);
    const trigger = page.getByRole("button", { name: "Create task" }); await expect(trigger).toBeVisible(); await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Plan the work" }); await expect(dialog.getByLabel("Due date")).toHaveValue(new Date().toISOString().slice(0, 10));
    const title = dialog.getByRole("textbox", { name: "Title" }); await title.fill("Browser-only task"); await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Tasks create, open, complete, and preserve an auditable lifecycle", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 768, height: 1024 }); await page.goto("/#tasks");
    const walkthrough = page.getByRole("dialog", { name: /Create the right/ }); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const trigger = page.getByRole("button", { name: "Create task" }); await trigger.click(); const form = page.getByRole("dialog", { name: /Plan the work/ }); await form.getByRole("textbox", { name: "Title" }).fill("Browser lifecycle task"); await form.getByRole("button", { name: "Save task" }).click(); await expect(form).toHaveCount(0);
    const open = page.getByRole("button", { name: /Browser lifecycle task/ }); await expect(open).toBeVisible(); await open.click(); const details = page.getByRole("dialog", { name: "Browser lifecycle task" }); await expect(details).toContainText("Manual task"); await details.getByRole("button", { name: "Close task details" }).click(); await expect(open).toBeFocused();
    const complete = page.getByRole("button", { name: "Complete task" }); await complete.click(); const completedDetails = page.getByRole("dialog", { name: "Browser lifecycle task" }); await expect(completedDetails).toContainText("Completed by"); await completedDetails.getByRole("button", { name: "Close task details" }).click(); await expect(open).toHaveCount(0); await page.getByRole("button", { name: "completed" }).click(); await expect(page.getByRole("button", { name: /Browser lifecycle task/ })).toBeVisible(); await expect(page.getByRole("button", { name: "Reopen task" })).toBeVisible(); expect(errors).toEqual([]);
  });
  test("Tasks distinguish saved-empty work from a filtered zero-result view on phone", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#tasks");
    const walkthrough = page.getByRole("dialog", { name: /Create the right/ }); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const empty = page.locator('[data-state="empty"]'); await expect(empty).toContainText("No active tasks yet");
    await page.locator(".task-filterbar select").first().selectOption({ index: 1 });
    const filtered = page.locator('[data-state="filtered"]'); await expect(filtered).toContainText("No tasks match these filters");
    await filtered.getByRole("button", { name: "Clear filters" }).click();
    await expect(empty).toContainText("No active tasks yet"); expect(await overflow(page)).toEqual([]); expect(errors).toEqual([]);
  });
  test("Notifications mark overdue work read and close after route activation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#tasks");
    const walkthrough = page.getByRole("dialog", { name: /Create the right/ }); await walkthrough.getByRole("button", { name: "Skip" }).click(); await page.getByRole("button", { name: "Create task" }).click();
    const form = page.getByRole("dialog", { name: /Plan the work/ }); await form.getByRole("textbox", { name: "Title" }).fill("Browser overdue notification"); await form.getByLabel("Due date").fill(new Date(Date.now() - 86400000).toISOString().slice(0, 10)); await form.getByRole("button", { name: "Save task" }).click();
    await page.goto("/#overview"); const trigger = page.getByRole("button", { name: "Notifications" }); await expect(trigger).toContainText("1"); await trigger.click(); const panel = page.getByRole("region", { name: "Notifications and service health" }); const notification = panel.getByRole("link", { name: /Browser overdue notification/ }); await expect(notification).toBeVisible(); await notification.click(); await expect(page).toHaveURL(/#tasks$/); await expect(panel).toHaveCount(0); await expect(trigger).not.toContainText("1"); expect(errors).toEqual([]);
  });  test("Property Add asset dialog is interactive and restores focus on cancel", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 1024, height: 768 }); await page.goto("/#property");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(walkthrough).toBeVisible(); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const trigger = page.locator("button[aria-label=\"Add asset\"]"); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Add a farm asset" }); await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox", { name: "Category" }).selectOption({ index: 0 }); await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Property expense links save through the synthetic authority and restore focus", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await propertyExpenseFixture(page); await page.setViewportSize({ width: 1024, height: 768 }); await page.goto("/#property");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(walkthrough).toBeVisible(); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const trigger = page.getByRole("button", { name: "Links" }); await expect(trigger).toBeVisible(); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Edit expense links" }); await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Primary asset" })).toHaveValue("asset:browser-tractor"); await dialog.getByRole("textbox", { name: "Reason" }).fill("Browser fixture correction"); await dialog.getByRole("button", { name: "Save links" }).click();
    await expect(dialog).toHaveCount(0); await expect(page.getByRole("status")).toContainText("Expense links updated with correction history."); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Property asset workspace opens its linked Tasks route and preserves the selected asset", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await propertyExpenseFixture(page); await page.setViewportSize({ width: 1024, height: 768 }); await page.goto("/#property");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const asset = page.getByRole("button", { name: /Browser fixture tractor/ }); await expect(asset).toBeVisible(); await asset.click();
    const detail = page.locator(".asset-detail"); await expect(detail).toContainText("Browser fixture tractor"); const tasks = detail.getByRole("link", { name: /Tasks Open Tasks/ }); await expect(tasks).toBeVisible(); await tasks.click();
    await expect(page).toHaveURL(/#tasks$/); await page.goBack(); await expect(page).toHaveURL(/#property$/); await expect(detail).toContainText("Browser fixture tractor"); expect(await overflow(page)).toEqual([]); expect(errors).toEqual([]);
  });
  test("Accounts dialog supports manager setup and cancellation with focus restoration", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 1024, height: 768 }); await page.goto("/#setup/users");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(walkthrough).toBeVisible(); await walkthrough.getByRole("button", { name: "Skip" }).click();
    const trigger = page.getByRole("button", { name: "Add account" }); await expect(trigger).toBeVisible(); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Add a person" }); await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Parent" }).click(); await expect(dialog).toContainText("Manages family, work, and most setup areas."); await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Livestock fast individual intake keeps optional provenance progressive and supports save-another", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#livestock/settings");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(walkthrough).toBeVisible(); await walkthrough.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Choose species" }).click(); const cattle = page.getByRole("checkbox", { name: "Cattle" }); await cattle.check(); await page.getByRole("button", { name: "Save settings" }).click(); await expect(page.getByText("Settings saved to the shared authority.")).toBeVisible();
    await page.goto("/#livestock"); const trigger = page.locator("button[aria-label=\"Add individual livestock record\"]"); await expect(trigger).toBeEnabled(); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Add one animal" }); await expect(dialog).toBeVisible();
    await dialog.getByLabel("Name or working label Required").fill("Browser heifer"); await dialog.locator("details summary").click(); await dialog.getByLabel("Breed record type").selectOption("other"); await dialog.getByLabel("Local breed description").fill("Local heritage cross"); await dialog.getByLabel("Birth date precision").selectOption("estimated"); await dialog.getByLabel("Estimated birth date").fill("2025-03-15");
    await dialog.getByRole("button", { name: "Add identifier" }).click(); await dialog.getByLabel("Identifier 1 value").fill("C-104"); await dialog.getByRole("button", { name: "Save and add another" }).click(); await expect(dialog).toBeVisible(); await expect(dialog.getByLabel("Name or working label Required")).toHaveValue("");
    await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); await expect(page.getByRole("button", { name: /Browser heifer/ })).toBeVisible(); expect(errors).toEqual([]);
  });
  test("Livestock bulk acquisition records one truthful group and previews tags without creating individuals", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#livestock/settings");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await walkthrough.getByRole("button", { name: "Skip" }).click(); await page.getByRole("button", { name: "Choose species" }).click(); await page.getByRole("checkbox", { name: "Sheep" }).check(); await page.getByRole("button", { name: "Save settings" }).click();
    await page.goto("/#livestock"); await page.getByRole("button", { name: "Add livestock group" }).click(); const dialog = page.getByRole("dialog", { name: "Add a herd, flock, or cohort" }); await dialog.getByRole("textbox", { name: "Group name" }).fill("Browser forty sheep"); await dialog.getByRole("spinbutton", { name: "Opening count" }).fill("40"); await dialog.getByRole("textbox", { name: "Source snapshot" }).fill("Browser county auction");
    await dialog.locator("details summary").last().click(); await dialog.getByRole("checkbox", { name: "Record a known tag range" }).check(); await dialog.getByLabel("Bulk tag prefix").fill("S-"); await dialog.getByLabel("Bulk tag range start").fill("100"); await dialog.getByLabel("Bulk tag range end").fill("139"); await expect(dialog).toContainText("40 identifiers will be previewed"); await dialog.getByRole("button", { name: "Save group" }).click(); await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Browser forty sheep" })).toBeVisible(); await expect(page.locator(".group-row", { hasText: "Browser forty sheep" })).toContainText("identification follow-up"); expect(errors).toEqual([]);
  });  test("Search and notifications retain their distinct keyboard dismissal behavior", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview");
    const search = page.getByRole("textbox", { name: "Search" }); await search.fill("garden");
    const results = page.getByRole("region", { name: "Search results" }); const garden = results.getByRole("link", { name: "Garden" }); await expect(results).toBeVisible(); await expect(garden).toBeVisible(); await garden.click(); await expect(page).toHaveURL(/#garden$/); await expect(results).toHaveCount(0);
    await page.goto("/#overview"); await search.fill("garden"); await expect(results).toBeVisible(); const whatsNew = page.getByRole("button", { name: /Open What/ }); await whatsNew.click(); const walkthrough = page.getByRole("dialog"); await expect(walkthrough).toBeVisible(); await expect(results).toHaveCount(1); await page.keyboard.press("Escape"); await expect(walkthrough).toHaveCount(0); await expect(results).toBeVisible();
    await search.press("Escape"); await expect(results).toHaveCount(0); await expect(search).toHaveValue("");
    await search.fill("no-browser-match"); await expect(page.getByRole("status")).toContainText("No available destinations match"); await search.press("Escape"); await expect(results).toHaveCount(0);
    const notifications = page.getByRole("button", { name: "Notifications" }); await notifications.click();
    const panel = page.getByRole("region", { name: "Notifications and service health" }); await expect(panel).toBeVisible();
    await page.keyboard.press("Escape"); await expect(panel).toHaveCount(0); expect(await overflow(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
  test("phone shell remains operable at 200% page scale and 125/150 display metrics", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview"); const cdp = await page.context().newCDPSession(page);
    for (const factor of [1.25, 1.5]) { await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: factor, mobile: false }); await expect(page.evaluate(() => devicePixelRatio)).resolves.toBeCloseTo(factor); expect(await overflow(page)).toEqual([]); }
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 }); await expect(page.evaluate(() => visualViewport?.scale ?? 1)).resolves.toBeGreaterThanOrEqual(1.9); await expect(page.locator(".app-shell-header")).toBeVisible(); await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 }); await cdp.send("Emulation.setDeviceMetricsOverride", { width: 195, height: 422, deviceScaleFactor: 1, mobile: false }); await expect(page.evaluate(() => innerWidth)).resolves.toBe(195); expect(await overflow(page)).toEqual([]); const create = page.getByRole("button", { name: "Create task or event" }); await expect(create).toBeVisible(); await create.click(); const dialog = page.getByRole("dialog"); await expect(dialog).toContainText("What do you want to create?"); await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(create).toBeFocused(); await cdp.send("Emulation.clearDeviceMetricsOverride"); expect(errors).toEqual([]);
  });
  test("retains the final #325 primary-route visual UAT pack", async ({ page }, testInfo) => {
    test.skip(!["production", "demo"].includes(testInfo.project.name), "Primary-route visual pack covers production and browser-local demo; hosted demo has its dedicated composition gate.");
    await visualFixture(page);
    const routes = ["overview", "setup/profile", "tasks", "calendar", "livestock", "garden", "property", "weather-history"];
    const viewports = [{ name: "phone", width: 390, height: 844 }, { name: "tablet", width: 768, height: 1024 }, { name: "desktop", width: 1366, height: 768 }];
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      for (const route of routes) {
        await page.goto(`/#${route}`);
        await expect(page).toHaveScreenshot(`uat-${testInfo.project.name}-${viewport.name}-${route.replace("/", "-")}.png`, { fullPage: true, maxDiffPixels: 100 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
      }
    }
  });  test("retains the bounded #297 visual acceptance set", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Visual baselines are production-preview evidence.");
    await visualFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview");
    await expect(page).toHaveScreenshot("phone-shell.png"); await page.getByRole("button", { name: "Create task or event" }).click(); await expect(page).toHaveScreenshot("phone-create-chooser.png"); await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Open What/ }).click(); await expect(page).toHaveScreenshot("phone-walkthrough.png"); await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.goto("/#garden/settings/areas"); await expect(page).toHaveScreenshot("tablet-garden-settings.png");
    await page.setViewportSize({ width: 1366, height: 768 }); await page.goto("/#setup/profile"); await expect(page).toHaveScreenshot("desktop-onboarding-form.png");
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#livestock"); await expect(page).toHaveScreenshot("phone-livestock-setup-incomplete.png");
  });
  test("Homestead Setup keeps mobile sections keyboard-reachable and route-synchronized", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#setup/profile");
    const navigation = page.getByRole("navigation", { name: "Homestead setup sections" }); const weather = navigation.getByRole("link", { name: "Weather" }); await weather.focus(); await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#setup\/weather$/); await expect(weather).toHaveAttribute("aria-current", "page"); await expect(page.getByRole("heading", { name: "Weather & units" })).toBeVisible(); expect(await overflow(page)).toEqual([]);
    const updates = navigation.getByRole("link", { name: "Updates & support" }); await updates.click(); await expect(page).toHaveURL(/#setup\/updates$/); await expect(updates).toHaveAttribute("aria-current", "page"); expect(errors).toEqual([]);
  });  test("Homestead onboarding saves the minimum profile and survives reload on phone", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#setup/profile");
    const name = page.getByRole("textbox", { name: "Homestead name" }); const postal = page.getByRole("textbox", { name: "ZIP / postal code" }); await name.fill("Browser setup homestead"); await postal.fill("78624"); const save = page.getByRole("button", { name: "Save setup" }); await save.scrollIntoViewIfNeeded(); await save.click(); await expect(page.getByText("Homestead setup saved locally and shared with enabled modules.")).toBeVisible();
    await page.reload(); await expect(page.getByRole("textbox", { name: "Homestead name" })).toHaveValue("Browser setup homestead"); await expect(page.getByRole("textbox", { name: "ZIP / postal code" })).toHaveValue("78624"); expect(await overflow(page)).toEqual([]); expect(errors).toEqual([]);
  });  test("mobile navigation leaves the final Overview content reachable above its fixed bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 320, height: 800 }); await page.goto("/#overview");
    const finalContent = page.locator(".privacy-note"); const mobileNavigation = page.getByRole("navigation", { name: "Mobile navigation" });
    await finalContent.scrollIntoViewIfNeeded(); await expect(finalContent).toBeVisible(); await expect(mobileNavigation).toBeVisible();
    const finalBox = await finalContent.boundingBox(); const navigationBox = await mobileNavigation.boundingBox();
    expect(finalBox).not.toBeNull(); expect(navigationBox).not.toBeNull(); expect(finalBox!.y + finalBox!.height).toBeLessThanOrEqual(navigationBox!.y);
    expect(await overflow(page)).toEqual([]); expect(errors).toEqual([]);
  });
  test("Garden Settings preserves deep links and keyboard tab navigation on phone", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#garden/settings/areas");
    const tabs = page.getByRole("tablist", { name: "Garden settings sections" }); const areas = tabs.getByRole("tab", { name: "Growing areas" });
    await expect(areas).toHaveAttribute("aria-selected", "true"); await areas.focus(); await page.keyboard.press("ArrowRight");
    const methods = tabs.getByRole("tab", { name: "Methods & environments" }); await expect(methods).toHaveAttribute("aria-selected", "true"); await expect(methods).toBeFocused(); await expect(page).toHaveURL(/#garden\/settings\/methods$/);
    await page.reload(); await expect(methods).toHaveAttribute("aria-selected", "true"); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy(); expect(errors).toEqual([]);
  });
  test("Garden growing-area setup opens, explains fields, and cancels without creating a record", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#garden");
    const trigger = page.getByRole("button", { name: "Add growing area" }); await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Add a growing area" }); await expect(dialog).toBeVisible();
    const help = dialog.getByRole("button", { name: "Help for Growing category" }); await help.click();
    await expect(dialog.getByRole("note")).toContainText("Categories group similar growing setups");
    await page.keyboard.press("Escape"); await expect(dialog.getByRole("note")).toHaveCount(0); await expect(help).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    expect(errors).toEqual([]);
  });
  test("What’s New records completion and explains unavailable anchors after navigation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.goto("/#overview");
    const trigger = page.getByRole("button", { name: "Open What’s New" }); await trigger.click();
    const dialog = page.getByRole("dialog"); await dialog.getByRole("button", { name: "Next" }).click();
    await expect(dialog.getByRole("status")).toContainText("This control is not available in the current view");
    await dialog.getByRole("button", { name: "Next" }).click(); await dialog.getByRole("button", { name: "Next" }).click();
    await dialog.getByRole("button", { name: "Done" }).click(); await expect(dialog).toHaveCount(0);
    await page.reload(); await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test("What’s New replays locally with keyboard controls and returns focus", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.goto("/#overview");
    const trigger = page.getByRole("button", { name: "Open What’s New" }); await trigger.click();
    const dialog = page.getByRole("dialog"); await expect(dialog).toContainText("Create the right record");
    await dialog.getByRole("button", { name: "Next" }).click(); await expect(dialog).toContainText("Tasks are for work");
    await dialog.getByRole("button", { name: "Back" }).click(); await expect(dialog).toContainText("Create the right record");
    await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    expect(errors).toEqual([]);
  });
  test("What’s New remains keyboard-operable with reduced motion", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.emulateMedia({ reducedMotion: "reduce" }); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview");
    await expect(page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).resolves.toBeTruthy(); const trigger = page.getByRole("button", { name: /Open What/ }); await trigger.click();
    const dialog = page.getByRole("dialog"); await expect(dialog).toBeVisible(); await dialog.getByRole("button", { name: "Next" }).press("Enter"); await expect(dialog).toContainText("Tasks are for work"); await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
});

