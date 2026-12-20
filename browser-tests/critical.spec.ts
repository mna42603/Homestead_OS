import { expect, test, type Page } from "@playwright/test";

const profile = { name: "Browser QA Homestead", postalCode: "78624", interests: ["garden", "livestock", "property"], practices: { animals: [], garden: [], property: [] } };
const viewports = [
  { name: "phone-320", width: 320, height: 800 }, { name: "phone-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 }, { name: "tablet-landscape", width: 1024, height: 768 },
  { name: "desktop-1366", width: 1366, height: 768 }, { name: "desktop-1440", width: 1440, height: 900 }, { name: "desktop-1920", width: 1920, height: 1080 },
];

// These frontend journeys use deterministic API fixtures; they never require
// or write to the household's running service. Unknown API calls are failures.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    const read = route.request().method() === "GET";
    if (read && url.pathname === "/api/users") return route.fulfill({ json: [] });
    if (read && url.pathname === "/api/auth/recovery-key") return route.fulfill({ json: { configured: false } });
    if (read && url.pathname === "/api/auth/bootstrap-status") return route.fulfill({ json: { needs_owner: true } });
    if (read && url.pathname === "/api/auth/me") return route.fulfill({ status: 401, json: { error: "Sign in required." } });
    if (read && ["/api/backup-destinations", "/api/backups", "/api/restores", "/api/backup-policies", "/api/remote-backup-destinations"].includes(url.pathname)) return route.fulfill({ json: [] });
    if (read && url.pathname === "/api/backup-health") return route.fulfill({ json: { status: "ok", databaseIntegrity: "ok", foreignKeyViolations: 0, destinationsUnavailable: 0, destinationsLowSpace: 0, missedSchedules: 0, missingAttachments: 0, orphanAttachmentMetadata: 0, orphanAttachmentFiles: 0, incompleteWrites: 0, activeIncompleteRuns: 0, storage: {} } });
    if (read && url.pathname === "/api/documents") return route.fulfill({ json: [] });
    if (read && url.pathname === "/api/entitlement") return route.fulfill({ json: { state: "invalid-recovery", coverageEndsAt: null, dataAccessGuarantee: "Local data, backup, export, restore, and recovery remain available." } });
    throw new Error(`Missing browser API fixture: ${route.request().method()} ${url.pathname}`);
  });
});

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
async function managerFixture(page: Page, withGardenArea = false) {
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
  await page.addInitScript(({ farmContextId, now, ownerId, value, withGardenArea }) => {
    if (sessionStorage.getItem("browser-manager-fixture-initialized")) return;
    localStorage.clear(); sessionStorage.clear();
    const registry = { schemaVersion: 1, productMode: "single-farm-v1", installation: { id: "installation:browser-qa", label: "Browser fixture", createdAt: now }, households: [{ id: "household:browser-qa", installationId: "installation:browser-qa", name: "Browser household", status: "active", createdAt: now }], farms: [{ id: farmContextId, householdId: "household:browser-qa", name: "Browser farm", status: "active", createdAt: now, archivedAt: null }], properties: [{ id: "property:browser-qa", farmContextId, name: "Browser property", status: "active", createdAt: now, archivedAt: null }], memberships: [{ id: "membership:browser-qa", participantId: ownerId, farmContextId, roles: ["owner"], status: "active", createdAt: now, archivedAt: null }], activeFarmContextId: farmContextId, migratedLegacyAliases: ["local"], updatedAt: now };
    const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
    const identity = { schemaVersion: 1, farmContextId, accounts: { [ownerId]: { id: ownerId, status: "active", createdAt: now, updatedAt: now, username: account.username, role: account.role, permissions: account.permissions, displayName: account.display_name } }, participants: { [ownerId]: { id: ownerId, accountId: ownerId, farmContextId, displayName: account.display_name, color: account.color, type: "owner", status: "active", updatedAt: now, inactiveLabel: account.display_name } }, profiles: {}, migratedLegacyKeys: ["hearthland.participants.cache.v1", "hearthland.auth.account.v1"], updatedAt: now };
    localStorage.setItem("hearthland.context.registry.v1", JSON.stringify(registry)); localStorage.setItem("hearthland.identity.v1", JSON.stringify(identity)); localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify(value)); sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(account)); sessionStorage.setItem("browser-manager-fixture-initialized", "true");
    if (withGardenArea) localStorage.setItem("hearthland.garden.growing-areas.v2", JSON.stringify({ schemaVersion: 3, catalogVersion: "2026.07.19.4", migratedAt: now, catalogOverrides: [], areas: [{ id: "area:plant-trial", homesteadId: farmContextId, name: "Plant trial bed", description: "Synthetic browser fixture", typeId: "in-ground-garden", configurationSchemaVersion: 3, status: "active", shape: "rectangle", dimensions: { length: { value: 20, unit: "ft" }, width: { value: 4, unit: "ft" } }, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, location: null, attributes: { sunlightHours: 8, soilPh: 6.5 }, tags: [], userOverrides: {}, createdAt: now, updatedAt: now, archivedAt: null, source: { kind: "user", sourceId: null } }] }));
  }, { farmContextId, now, ownerId, value: profile, withGardenArea });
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
  test("overnight homeschool records use saved learner names and cover progress, attendance, and evidence options", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production"); test.setTimeout(120_000);
    await managerFixture(page);
    await page.addInitScript(() => { const key = "hearthland.homestead.profile.v1", value = JSON.parse(localStorage.getItem(key)!); value.interests = [...new Set([...value.interests, "homeschooling"])]; localStorage.setItem(key, JSON.stringify(value)); });
    await page.goto("/#homeschool"); await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByLabel("Family goals").fill("Synthetic daily reading"); await page.getByRole("button", { name: "Save household profile" }).click();
    await page.getByRole("button", { name: "Add learner", exact: true }).click();
    await page.getByRole("combobox", { name: "Participant", exact: true }).selectOption({ label: "Browser QA Owner" });
    await page.getByRole("button", { name: "Create learner profile" }).click();
    const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: "Progress, evidence, and records", exact: true }) }).last();
    const today = await page.evaluate(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; });
    const models = ["completion", "time", "mastery", "grade", "competency", "narrative", "project"], confidence = ["not-rated", "emerging", "developing", "secure"];
    for (const [index, model] of models.entries()) {
      await panel.getByRole("button", { name: "Progress", exact: true }).click();
      await expect(panel.getByRole("combobox", { name: "Learner", exact: true }).locator("option")).toHaveText("Browser QA Owner");
      await panel.getByRole("combobox", { name: "Progress model", exact: true }).selectOption(model); await panel.getByRole("combobox", { name: "Confidence", exact: true }).selectOption(confidence[index % confidence.length]);
      await expect(panel.getByLabel("Date", { exact: true })).toHaveValue(today);
      await panel.getByLabel("Value", { exact: true }).fill(`Synthetic ${model}`); await panel.getByRole("button", { name: "Save", exact: true }).click();
    }
    for (const status of ["present", "field-learning", "excused", "absent"]) {
      await panel.getByRole("button", { name: "Attendance", exact: true }).click(); await panel.getByRole("combobox", { name: "Status", exact: true }).selectOption(status); await panel.getByRole("button", { name: "Save", exact: true }).click();
    }
    for (const kind of ["work-sample", "photo", "file", "link", "note"]) {
      await panel.getByRole("button", { name: "Evidence", exact: true }).click(); await panel.getByRole("combobox", { name: "Kind", exact: true }).selectOption(kind);
      await panel.getByLabel("Label", { exact: true }).fill(`Synthetic ${kind}`); await panel.getByLabel("Local reference or link").fill("synthetic:local-evidence"); await panel.getByRole("button", { name: "Save", exact: true }).click();
    }
    await page.reload(); await expect(page.getByLabel("Family goals")).toHaveValue("Synthetic daily reading");
    await expect(panel).toContainText("7 progress records"); await expect(panel).toContainText("4 attendance"); await expect(panel).toContainText("5 evidence items");
    const downloads: string[] = []; page.on("download", download => downloads.push(download.suggestedFilename()));
    await page.getByRole("button", { name: "Export records", exact: true }).click();
    await expect.poll(() => downloads.length).toBe(2);
    expect(downloads.some(name => name.endsWith(".json"))).toBe(true); expect(downloads.some(name => name.endsWith(".md"))).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 }); expect(await overflow(page)).toEqual([]);
  });
  test("overnight inventory exercises every quantity type, unit, and stock action", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production"); test.setTimeout(120_000);
    await managerFixture(page, true); await page.goto("/#inventory");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    const transactions: any[] = [];
    page.on("request", request => { if (request.method() === "POST" && new URL(request.url()).pathname === "/api/data/transactions") transactions.push(...(request.postDataJSON().writes ?? []).filter((write: any) => write.recordType === "inventory-transaction").map((write: any) => write.payload)); });
    await page.getByRole("button", { name: "Add location", exact: true }).click();
    await page.getByLabel("Storage location name").fill("Synthetic store"); await page.getByRole("button", { name: "Save location" }).click();
    const types = [
      { id: "count", canonical: "count", units: ["count", "dozen"] },
      { id: "mass", canonical: "g", units: ["g", "kg", "oz", "lb"] },
      { id: "volume", canonical: "liter", units: ["ml", "liter", "qt", "gal"] },
      { id: "length", canonical: "ft", units: ["in", "ft", "m"] },
    ];
    for (const type of types) {
      await page.getByRole("button", { name: "Add item", exact: true }).click();
      await page.getByLabel("Item name", { exact: true }).fill(`Synthetic ${type.id}`);
      await page.getByRole("combobox", { name: "Quantity type", exact: true }).selectOption(type.id);
      await page.getByRole("button", { name: "Save item", exact: true }).click();
      await expect(page.getByLabel("Inventory items")).toContainText(`Synthetic ${type.id}`);
    }
    for (const type of types) for (const unit of type.units) {
      await page.getByRole("button", { name: "Record stock", exact: true }).click();
      const form = page.locator(".inventory-transaction-form");
      await form.getByRole("combobox", { name: "Item", exact: true }).selectOption({ label: `Synthetic ${type.id}` });
      await expect(form.getByRole("combobox", { name: "Unit", exact: true })).toHaveValue(type.canonical);
      expect(await form.getByRole("combobox", { name: "Unit", exact: true }).locator("option").evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))).toEqual(type.units);
      await form.getByRole("combobox", { name: "Unit", exact: true }).selectOption(unit);
      await form.getByLabel("Amount", { exact: true }).fill("100");
      await form.getByRole("button", { name: "Record transaction" }).click(); await expect(form).toHaveCount(0);
    }
    const actions = ["opening-balance", "purchase", "production", "transfer-out", "transfer-in", "consumption", "waste", "count-adjustment", "disposal"];
    for (const action of actions) {
      await page.getByRole("button", { name: "Record stock", exact: true }).click();
      const form = page.locator(".inventory-transaction-form");
      await form.getByRole("combobox", { name: "Item", exact: true }).selectOption({ label: "Synthetic count" });
      await form.getByRole("combobox", { name: "Action", exact: true }).selectOption(action);
      if (action === "count-adjustment") { await form.getByLabel("Observed stock", { exact: true }).fill("1"); await form.getByLabel("Reason for count").fill("Synthetic count review"); }
      else await form.getByLabel("Amount", { exact: true }).fill("1");
      await form.getByRole("button", { name: "Record transaction" }).click(); await expect(form).toHaveCount(0);
    }
    expect(new Set(transactions.map(transaction => transaction.kind))).toEqual(new Set(actions));
    expect(transactions.filter(transaction => ["transfer-out", "consumption", "waste", "disposal", "count-adjustment"].includes(transaction.kind)).every(transaction => transaction.direction === "decrease")).toBe(true);
    await page.reload(); await expect(page.getByLabel("Inventory items").locator("article")).toHaveCount(4);
    await page.setViewportSize({ width: 390, height: 844 }); await page.getByRole("button", { name: "Record stock", exact: true }).click(); expect(await overflow(page)).toEqual([]);
  });
  test("overnight minimum growing area saves without invented measurements and survives reload", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production");
    const errors = consoleAudit(page); await managerFixture(page);
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#garden");
    const gardenWalkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(gardenWalkthrough).toBeVisible(); await gardenWalkthrough.getByRole("button", { name: "Skip" }).click();
    await page.getByText("Beds, seasons & planning").click();
    await page.getByRole("button", { name: "Add growing area", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add a growing area" });
    await dialog.getByRole("button", { name: "Outdoor ground", exact: true }).click();
    await dialog.getByRole("button", { name: "In-ground garden", exact: true }).click();
    await dialog.locator('input[required]').fill("Synthetic first garden");
    await expect(dialog.getByRole("checkbox", { name: /Add measurements and growing conditions later/ })).toBeChecked();
    await dialog.getByRole("button", { name: "Save growing area", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await page.getByText("Beds, seasons & planning").click();
    await expect(page.getByRole("button", { name: /Synthetic first garden/ }).first()).toBeVisible();
    expect(await overflow(page)).toEqual([]); expect(errors).toEqual([]);
  });

  test("overnight manual expense reuses the entered total and saves without OCR", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production");
    const errors = consoleAudit(page); await managerFixture(page); await page.goto("/#property");
    const expenseWalkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(expenseWalkthrough).toBeVisible(); await expenseWalkthrough.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Log expense", exact: true }).click();
    const form = page.locator(".receipt-panel");
    await form.getByLabel("Vendor", { exact: true }).fill("Synthetic farm supply");
    await form.getByLabel("Total", { exact: true }).fill("12.34");
    await form.getByText("More details").click();
    await expect(form.locator(".allocation-editor").getByLabel("Amount", { exact: true })).toHaveValue("12.34");
    await expect(form.getByRole("checkbox", { name: /I checked the expense details/ })).toHaveCount(0);
    await form.getByRole("button", { name: "Save", exact: true }).scrollIntoViewIfNeeded();
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Synthetic farm supply").first()).toBeVisible();
    await page.reload(); await expect(page.getByText("Synthetic farm supply").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
  test("public plant collections search cover crops, calculate frost dates, and reuse sourced plants", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Uses authoritative farm fixture.");
    test.setTimeout(90_000);
    const errors = consoleAudit(page);
    await managerFixture(page, true);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/#garden");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByText("Beds, seasons & planning").click();
    await page.getByRole("button", { name: "Plant library", exact: true }).click();
    await expect(page.getByRole("button", { name: "All plants & cover crops", exact: true })).toHaveAttribute("aria-pressed", "true");
    const catalog = page.getByRole("region", { name: "Public plant reference catalog" });
    await expect(catalog.getByRole("heading", { name: "18,112 matching records" })).toBeVisible({ timeout: 30_000 });
    await catalog.getByRole("combobox", { name: "Plant group", exact: true }).selectOption("cover-crop");
    await catalog.getByRole("combobox", { name: "Reference source", exact: true }).selectOption("openplantdb");
    await expect(catalog.getByRole("heading", { name: "343 matching records" })).toBeVisible();
    await catalog.getByRole("searchbox", { name: "Search plants", exact: true }).fill("winter rye");
    await catalog.locator(".plant-planting-list button").filter({ has: page.getByText("Winter Rye (Cereal Rye)", { exact: true }) }).click();
    const detail = catalog.getByRole("region", { name: "Selected public plant" });
    await detail.getByLabel("First fall frost", { exact: true }).fill("2026-10-20");
    await detail.getByLabel("Sowing date", { exact: true }).fill("2026-09-10");
    await expect(detail).toContainText("2026-09-08 → 2026-11-03");
    await expect(detail).toContainText("2026-09-15 → 2026-09-20");
    await expect(detail).toContainText("A growth milestone is not a termination recommendation");
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo({ top: 0, behavior: "instant" }); });
    await page.screenshot({ path: testInfo.outputPath("public-cover-crop-tablet.png"), fullPage: true, animations: "disabled" });
    await detail.getByRole("button", { name: "Use this plant", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Winter Rye (Cereal Rye)", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Record a planting", exact: true }).click();
    await page.getByLabel("Planting date", { exact: true }).fill("2026-09-10");
    await page.getByRole("button", { name: "Save planting", exact: true }).click();
    await page.getByLabel("Supplier or source name").fill("Cover crop cooperative");
    await page.getByRole("button", { name: "Save planting source", exact: true }).click();
    await page.getByRole("button", { name: "All plants & cover crops", exact: true }).click();
    await catalog.getByRole("combobox", { name: "Collection", exact: true }).selectOption("taxonomy");
    await expect(catalog.getByRole("heading", { name: "48,994 matching records" })).toBeVisible({ timeout: 30_000 });
    await catalog.getByRole("searchbox", { name: "Search plants", exact: true }).fill("Abutilon americanum");
    await catalog.locator(".plant-planting-list button").first().click();
    await expect(detail).toContainText("No germination, growth, harvest, or frost timing is supplied");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    expect(await overflow(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("public-taxonomy-phone.png"), fullPage: true, animations: "disabled" });
    await page.reload();
    await page.getByText("Beds, seasons & planning").click();
    await page.getByRole("button", { name: "Plant library", exact: true }).click();
    await page.getByRole("button", { name: /My plantings/ }).click();
    await expect(page.locator(".plant-planting-list")).toContainText("Winter Rye (Cereal Rye)");
    await expect(page.locator(".plant-planting-list")).toContainText("Cover crop cooperative");
    expect(errors).toEqual([]);
  });
  test("plant library retains custom plants, source revisions, and harvest comparisons after reload", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Authoritative data fixture; demo catalog parity is checked separately.");
    test.setTimeout(90_000);
    const errors = consoleAudit(page);
    await managerFixture(page, true);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/#garden");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByText("Beds, seasons & planning").click();
    await page.getByRole("button", { name: "Plant library", exact: true }).click();
    const library = page.locator(".plant-library");
    await library.getByRole("button", { name: "Plants 19", exact: true }).click();
    await expect(library.getByRole("heading", { name: "Tomato", exact: true })).toBeVisible();
    await expect.poll(() => library.locator(".plant-hero img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("plant-library-tablet.png"), fullPage: true });
    await library.getByRole("button", { name: "Add your own plant" }).click();
    await library.getByLabel("Plant name", { exact: true }).fill("Family winter squash");
    await library.getByLabel("Variety or cultivar").fill("Grandma's seed");
    await library.getByRole("textbox", { name: "Growing notes", exact: true }).fill("Saved from the healthiest 2025 plants.");
    await library.getByRole("button", { name: "Save plant", exact: true }).click();
    await library.getByRole("button", { name: "Edit plant", exact: true }).click();
    await library.getByRole("textbox", { name: "Growing notes", exact: true }).fill("Saved from 2025; allow room for vines.");
    await library.getByRole("button", { name: "Save plant", exact: true }).click();
    await expect(library.getByText("Your plant · revision 2", { exact: true })).toBeVisible();
    await library.getByRole("button", { name: "Record a planting", exact: true }).click();
    await library.getByLabel("Planting date", { exact: true }).fill("2026-05-10");
    await library.getByLabel("Number planted", { exact: true }).fill("4");
    await library.getByRole("button", { name: "Save planting", exact: true }).click();
    await library.getByLabel("Supplier or source name").fill("Family seed reserve");
    await library.getByLabel("Seed or plant lot").fill("2025-SQUASH-A");
    await library.getByRole("button", { name: "Save planting source", exact: true }).click();
    await library.getByLabel("Result date", { exact: true }).fill("2026-08-25");
    await library.getByLabel("Harvest amount").fill("12");
    await library.getByRole("button", { name: "Save result", exact: true }).click();
    await library.getByLabel("Known supplier").selectOption("");
    await library.getByLabel("Supplier or source name").fill("Neighbor's saved seed");
    await library.getByLabel("Reason for this revision").fill("Corrected packet label for remaining observations");
    await library.getByRole("button", { name: "Save new source revision" }).click();
    await library.getByRole("button", { name: "Compare suppliers", exact: true }).click();
    const original = library.locator(".plant-comparison-card").filter({ has: page.getByRole("heading", { name: "Family seed reserve", exact: true }) });
    await expect(original).toContainText("12 kg");
    await expect(original).toContainText("3 kg");
    for (const width of [1024, 768, 390]) {
      await page.setViewportSize({ width, height: width === 768 ? 1024 : 844 });
      expect(await overflow(page)).toEqual([]);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath(`plant-comparison-${width}.png`), fullPage: true, animations: "disabled" });
    }
    await page.reload();
    await page.getByText("Beds, seasons & planning").click();
    await page.getByRole("button", { name: "Plant library", exact: true }).click();
    await library.getByRole("button", { name: /My plantings/ }).click();
    await library.locator(".plant-planting-list button").filter({ hasText: "Family winter squash" }).click();
    await expect(library.getByRole("heading", { name: "Source revision 2" })).toBeVisible();
    await expect(library.locator(".plant-history")).toContainText("12 kg");
    await expect(library.locator(".plant-history")).toContainText("Source v1");
    expect(await overflow(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath("planting-source-phone.png"), fullPage: true, animations: "disabled" });
    expect(errors).toEqual([]);
  });
  test("bundled plant profiles are available offline in demo compositions", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    test.skip(testInfo.project.name === "production", "Production covered by the complete planting journey.");
    if (testInfo.project.name === "hosted-demo") await page.route("**/__demo/access/session", route => route.fulfill({ json: { state: "authenticated", testerAccessId: "plant-fixture", alias: "Plant-tester", sessionExpiresAt: "2099-01-01T00:00:00Z", accessRoundId: "plant-round", checkedAt: "2026-09-09T00:00:00Z" } }));
    await page.goto("/#garden");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByRole("button", { name: /I understand/ }).click();
    await page.getByText("Beds, seasons & planning").click();
    await page.getByRole("button", { name: "Plant library", exact: true }).click();
    await page.getByRole("button", { name: "Plants 19", exact: true }).click();
    await expect(page.locator(".plant-card")).toHaveCount(19);
    await expect.poll(() => page.locator(".plant-hero img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.getByRole("button", { name: "All plants & cover crops", exact: true }).click();
    const catalog = page.getByRole("region", { name: "Public plant reference catalog" });
    await expect(catalog.getByRole("heading", { name: "18,112 matching records" })).toBeVisible({ timeout: 30_000 });
    await catalog.getByRole("combobox", { name: "Collection", exact: true }).selectOption("taxonomy");
    await expect(catalog.getByRole("heading", { name: "48,994 matching records" })).toBeVisible({ timeout: 30_000 });
    await page.context().setOffline(true);
    await catalog.getByRole("combobox", { name: "Collection", exact: true }).selectOption("growing");
    await catalog.getByRole("searchbox", { name: "Search plants", exact: true }).fill("winter rye");
    await expect(catalog.locator(".plant-planting-list button").first()).toBeVisible();
    await page.getByRole("button", { name: /Add your own plant/ }).click();
    await page.getByLabel("Plant name", { exact: true }).fill("Demo saved pumpkin");
    await page.getByRole("button", { name: "Save plant", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Demo saved pumpkin", exact: true })).toBeVisible();
    await page.context().setOffline(false);
  });
  test("weather scenes animate conditions and respect reduced motion", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Synthetic weather fixtures only.");
    await managerFixture(page);
    await page.setViewportSize({width:1024,height:768});
    await page.goto('/#setup/weather');
    await page.getByRole('button',{name:'Skip',exact:true}).click();
    await page.route('**/api/data/records/external-consent*', route => route.fulfill({status:404,json:{error:'Not found'}}));
    await page.goto('/#setup/external');
    const provider = page.locator('.external-provider').filter({hasText:'National Weather Service ·'}).first();
    await provider.getByRole('checkbox').check();
    await provider.getByRole('button',{name:'Approve',exact:true}).click();
    await page.goto('/#setup/weather');
    await page.locator('.weather-settings-page input[type="checkbox"]').first().focus();
    await page.keyboard.press('Space');
    await page.getByRole('button',{name:'Save settings',exact:true}).click();
    await expect(page.getByText('Settings saved locally.',{exact:true})).toBeVisible();
    for (const [code,condition] of [[0,'sunny'],[2,'partly-cloudy'],[3,'cloudy'],[61,'rain'],[75,'snow'],[95,'storm'],[45,'fog']] as const) {
      await page.evaluate(weatherCode => localStorage.setItem('hearthland.weather.forecast.v1',JSON.stringify({provider:'nws',temperature:72,unit:'°F',high:78,low:58,weatherCode,fetchedAt:new Date().toISOString(),stale:false})),code);
      await page.goto('/#calendar');
      await page.getByRole('button',{name:'Tablet view',exact:true}).click();
      await expect(page.locator('.weather-scene')).toHaveAttribute('data-condition',condition);
      expect(await page.locator('.weather-scene').evaluate(root => [...root.querySelectorAll('*')].some(el => getComputedStyle(el).animationName !== 'none'))).toBeTruthy();
      await page.locator('.animated-weather').screenshot({path:testInfo.outputPath(`weather-${condition}.png`)});
      await page.emulateMedia({reducedMotion:'reduce'});
      expect(await page.locator('.weather-scene').evaluate(root => [...root.querySelectorAll('*')].every(el => getComputedStyle(el).animationName === 'none'))).toBeTruthy();
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.getByRole('button',{name:'Exit tablet view',exact:true}).click();
    }
  });
  test("household display shows real events and chores and supports day and remote navigation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Uses synthetic authenticated data.");
    test.setTimeout(90_000);
    await managerFixture(page);
    await page.clock.install({ time: new Date("2026-09-08T15:00:00Z") });
    await page.setViewportSize({width:1024,height:768});
    await page.goto("/#calendar");
    await page.getByRole("button", {name:"Skip",exact:true}).click();
    await page.getByRole("button", {name:"Plan event work",exact:true}).click();
    let dialog = page.getByRole("dialog", {name:"Plan an event and its work"});
    await dialog.getByRole("textbox", {name:"Title"}).fill("Harvest supper");
    await dialog.getByLabel("First preparation Task").fill("Pick herbs for supper");
    await dialog.getByLabel("Days before / after event").fill("0");
    await dialog.getByRole("button", {name:"Save event",exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", {name:"Create event",exact:true}).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", {name:"Title"}).fill("A walk through the garden");
    await dialog.getByRole("button", {name:"Save event",exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", {name:"Tablet view",exact:true}).click();
    await expect(page.locator(".display-agenda")).toContainText("Harvest supper");
    await expect(page.locator(".display-chores")).toContainText("Pick herbs for supper");
    await page.getByRole("button", {name:"Today",exact:true}).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", {name:"Next",exact:true})).toBeFocused();
    for (const viewport of [{width:1024,height:768},{width:768,height:1024},{width:1920,height:1080},{width:390,height:844},{width:900,height:540}]) {
      await page.setViewportSize(viewport);
      expect(await overflow(page)).toEqual([]);
      expect(await page.locator('.second-screen').evaluate(el => Math.abs(el.getBoundingClientRect().height - window.innerHeight))).toBeLessThanOrEqual(1);
      expect(await page.locator('.display-clock').evaluate(el => el.getBoundingClientRect().top)).toBeLessThan(80);
      const scrollingPanels = await page.locator('.second-screen').evaluate(root => [root,...root.querySelectorAll('.display-home,.display-planner,.display-agenda,.display-chores,.animated-weather,.animated-weather-copy')].filter(el => el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1).map(el => ({name:el.className,height:el.clientHeight,content:el.scrollHeight})));
      expect(scrollingPanels).toEqual([]);
      await page.screenshot({path:testInfo.outputPath(`household-display-${viewport.width}.png`),fullPage:true});
    }
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Next events',exact:true}).click();
    await expect(page.locator('.display-agenda')).toContainText('A walk through the garden');
    await page.getByRole('button',{name:'Chores · 1',exact:true}).click();
    await expect(page.locator('.display-chore')).toBeVisible();
    await page.getByRole('button',{name:'Calendar · 2',exact:true}).click();
    await page.getByRole("button", {name:"Wednesday, September 9",exact:true}).click();
    await expect(page.locator(".display-agenda")).not.toContainText("Harvest supper");
    await page.getByRole("button", {name:"Create event",exact:true}).click();
    await expect(page.getByRole("dialog").locator('input[type="date"]').first()).toHaveValue("2026-09-09");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", {name:"Create event",exact:true})).toBeFocused();
  });
  test("tablet calendar and module settings remain usable in both tablet orientations", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    test.skip(testInfo.project.name !== "production", "Uses an authenticated synthetic household.");
    await managerFixture(page);
    for (const viewport of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/#calendar");
      const skipIntro = page.getByRole("button", { name: "Skip", exact: true });
      if (viewport.width === 1024) await skipIntro.click();
      await page.getByRole("button", { name: "Tablet view", exact: true }).click();
      await expect(page.locator(".calendar-tablet")).toBeVisible();
      await expect(page.getByRole("button", { name: "Everyone", exact: true })).toHaveAttribute("aria-pressed", "true");
      const calendar = page.locator(".calendar-tablet");
      await expect(calendar.getByRole("button", { name: "Next", exact: true })).toHaveCSS("min-height", "56px");
      await calendar.getByRole("button", { name: "Next", exact: true }).click();
      await calendar.getByRole("button", { name: "Today", exact: true }).click();
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`tablet-calendar-${viewport.width}.png`), fullPage: true });
      await page.getByRole("button", { name: "Exit tablet view", exact: true }).click();
      await expect(page.locator(".calendar-tablet")).toHaveCount(0);
      for (const scope of ["livestock", "garden", "property"]) {
        await page.goto(`/#${scope}/settings`);
        await page.locator(".settings-readiness-open").first().click();
        const tabs = page.getByRole("tab");
        for (let index = 0; index < await tabs.count(); index++) {
          await tabs.nth(index).click();
          await expect(page.getByRole("tabpanel")).toBeVisible();
          expect(await overflow(page)).toEqual([]);
          const small = await page.locator(".module-settings-page").evaluate(root => Array.from(root.querySelectorAll("button,select")).filter(e => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44).map(e => e.textContent));
          expect(small).toEqual([]);
        }
        await page.screenshot({ path: testInfo.outputPath(`settings-${scope}-${viewport.width}.png`), fullPage: true });
      }
    }
  });
  test("all setup tabs keep labels, forms, and actions aligned", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    if (testInfo.project.name === "hosted-demo") await page.route("**/__demo/access/session", route => route.fulfill({ json: { state: "authenticated", testerAccessId: "layout-fixture", alias: "Layout-tester", sessionExpiresAt: "2099-01-01T00:00:00Z", accessRoundId: "layout-round", checkedAt: "2026-09-07T00:00:00Z" } }));
    await fixture(page);
    const routes = ["profile", "land", "weather", "external", "users", "backup", "network", "updates"];
    for (const viewport of viewports.filter(value => [320, 390, 768, 1366].includes(value.width))) {
      await page.setViewportSize(viewport);
      for (const route of routes) {
        await page.goto(`/#setup/${route}`);
        const selected = page.locator(`.setup-tabs a[href="#setup/${route}"]`);
        await expect(selected).toHaveAttribute("aria-current", "page");
        await expect(page.locator(".setup-tab-content")).toBeVisible();
        const skip = page.getByRole("button", { name: "Skip", exact: true });
        if (await skip.isVisible()) await skip.click();
        const acknowledge = page.getByRole("button", { name: /I understand/ });
        if (await acknowledge.isVisible()) await acknowledge.click();
        const issues = await page.evaluate(() => {
          const root = document.querySelector(".setup-workspace")!;
          const visible = (element: Element) => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0;
          return {
            hiddenLabels: [...root.querySelectorAll(".setup-tabs a span")].filter(element => !visible(element)).length,
            overflow: [...root.querySelectorAll("input, select, textarea, button, .setup-tabs a, section, article")].filter(visible).filter(element => element.getBoundingClientRect().right > window.innerWidth + 1).map(element => element.tagName + "." + element.className).slice(0, 8),
            smallActions: [...root.querySelectorAll("button, .setup-tabs a")].filter(visible).filter(element => element.getBoundingClientRect().height < 43).map(element => element.textContent?.trim()).slice(0, 8),
          };
        });
        expect(issues, `${route} at ${viewport.width}px`).toEqual({ hiddenLabels: 0, overflow: [], smallActions: [] });
        if ([390, 1366].includes(viewport.width)) await page.screenshot({ path: testInfo.outputPath(`setup-${route}-${viewport.width}.png`), fullPage: true });
      }
    }
  });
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

  test("setup opens External services without granting provider consent", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Provider consent belongs to the installed application.");
    await fixture(page); await page.goto("/#setup/profile");
    await page.getByRole("navigation", { name: "Homestead setup sections" }).getByRole("link", { name: "External services" }).click();
    await expect(page).toHaveURL(/#setup\/external$/);
    await expect(page.getByRole("heading", { name: "External services & consent" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve", exact: true }).first()).toBeDisabled();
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
    const today = await page.evaluate(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; });
    const dialog = page.getByRole("dialog", { name: "Plan the work" }); await expect(dialog.getByLabel("Due date")).toHaveValue(today);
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
    const trigger = page.locator("button[aria-label=\"Add item\"]"); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Add item" }); await expect(dialog).toBeVisible();
    await dialog.getByText("More details").click(); await dialog.getByRole("combobox", { name: "Category" }).selectOption({ index: 0 }); await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
  });
  test("Property expense links save through the synthetic authority and restore focus", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await propertyExpenseFixture(page); await page.setViewportSize({ width: 1024, height: 768 }); await page.goto("/#property");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(walkthrough).toBeVisible(); await walkthrough.getByRole("button", { name: "Skip" }).click();
    await page.getByText("Year-end & reports").click();
    const trigger = page.getByRole("button", { name: "Links" }); await expect(trigger).toBeVisible(); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Edit expense links" }); await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Primary asset" })).toHaveValue("asset:browser-tractor"); await dialog.getByRole("textbox", { name: "Reason" }).fill("Browser fixture correction"); await dialog.getByRole("button", { name: "Save links" }).click();
    await expect(dialog).toHaveCount(0); await expect(page.getByText("Expense links updated with correction history.")).toBeVisible(); await expect(trigger).toBeFocused(); expect(errors).toEqual([]);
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
    await page.goto("/#livestock"); const trigger = page.locator("button[aria-label=\"Add individual livestock record\"]"); await expect(trigger).toBeEnabled(); await trigger.click(); const dialog = page.getByRole("dialog", { name: "Add animal" }); await expect(dialog).toBeVisible();
    await dialog.getByLabel("Name or working label Required").fill("Browser heifer"); await dialog.locator("details summary").click(); await dialog.getByLabel("Breed record type").selectOption("other"); await dialog.getByLabel("Local breed description").fill("Local heritage cross"); await dialog.getByLabel("Birth date precision").selectOption("estimated"); await dialog.getByLabel("Estimated birth date").fill("2025-03-15");
    await dialog.getByRole("button", { name: "Add identifier" }).click(); await dialog.getByLabel("Identifier 1 value").fill("C-104"); await dialog.getByRole("button", { name: "Save and add another" }).click(); await expect(dialog).toBeVisible(); await expect(dialog.getByLabel("Name or working label Required")).toHaveValue("");
    await dialog.getByRole("button", { name: "Cancel" }).click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); await expect(page.getByRole("button", { name: /Browser heifer/ })).toBeVisible(); expect(errors).toEqual([]);
  });
  test("Livestock bulk acquisition records one truthful group and previews tags without creating individuals", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#livestock/settings");
    const walkthrough = page.getByRole("dialog", { name: "Create the right record" }); await walkthrough.getByRole("button", { name: "Skip" }).click(); await page.getByRole("button", { name: "Choose species" }).click(); await page.getByRole("checkbox", { name: "Sheep" }).check(); await page.getByRole("button", { name: "Save settings" }).click();
    await page.goto("/#livestock"); await page.getByText("More for animals").click(); await page.getByRole("button", { name: "Add livestock group" }).click(); const dialog = page.getByRole("dialog", { name: "Add a herd, flock, or cohort" }); await dialog.getByRole("textbox", { name: "Group name" }).fill("Browser forty sheep"); await dialog.getByRole("spinbutton", { name: "Opening count" }).fill("40"); await dialog.getByRole("textbox", { name: "Source snapshot" }).fill("Browser county auction");
    await dialog.locator("details summary").last().click(); await dialog.getByRole("checkbox", { name: "Record a known tag range" }).check(); await dialog.getByLabel("Bulk tag prefix").fill("S-"); await dialog.getByLabel("Bulk tag range start").fill("100"); await dialog.getByLabel("Bulk tag range end").fill("139"); await expect(dialog).toContainText("40 identifiers will be previewed"); await dialog.getByRole("button", { name: "Save group" }).click(); await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open Browser forty sheep group record" })).toBeVisible(); await page.getByText("More for animals").click(); await expect(page.locator("article.group-row", { hasText: "Browser forty sheep" })).toContainText("identification follow-up"); expect(errors).toEqual([]);
  });  test("Search and notifications retain their distinct keyboard dismissal behavior", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Critical route fixture is production-only; demo behavior is covered separately.");
    const errors = consoleAudit(page); await fixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#overview");
    const search = page.getByRole("textbox", { name: "Search" }); await search.fill("garden");
    const results = page.getByRole("region", { name: "Search results" }); const garden = results.getByRole("link", { name: "Garden" }); await expect(results).toBeVisible(); await expect(garden).toBeVisible(); await garden.click(); await expect(page).toHaveURL(/#garden$/); await expect(results).toHaveCount(0);
    await page.goto("/#overview"); await search.fill("garden"); await expect(results).toBeVisible(); const whatsNew = page.getByRole("button", { name: /Open What/ }); await whatsNew.click(); const walkthrough = page.getByRole("dialog"); await expect(walkthrough).toBeVisible(); await expect(results).toHaveCount(1); await page.keyboard.press("Escape"); await expect(walkthrough).toHaveCount(0); await expect(results).toBeVisible();
    await search.press("Escape"); await expect(results).toHaveCount(0); await expect(search).toHaveValue("");
    await search.fill("no-browser-match"); await expect(results.getByRole("status")).toContainText("No available destinations match"); await search.press("Escape"); await expect(results).toHaveCount(0);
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
    test.setTimeout(120_000); // 24 full-page captures and route transitions per composition.
    test.skip(!["production", "demo"].includes(testInfo.project.name), "Primary-route visual pack covers production and browser-local demo; hosted demo has its dedicated composition gate.");
    await visualFixture(page);
    const routes = ["overview", "setup/profile", "tasks", "calendar", "livestock", "garden", "property", "weather-history"];
    const viewports = [{ name: "phone", width: 390, height: 844 }, { name: "tablet", width: 768, height: 1024 }, { name: "desktop", width: 1366, height: 768 }];
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      for (const route of routes) {
        await page.goto(`/#${route}`);
        if (testInfo.project.name === "demo") {
          const walkthrough = page.getByRole("button", { name: "Skip", exact: true });
          if (await walkthrough.isVisible()) await walkthrough.click();
          const acknowledge = page.getByRole("button", { name: /I understand/ });
          if (await acknowledge.isVisible()) await acknowledge.click();
        }
        await expect(page.getByRole("dialog")).toHaveCount(0);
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
    const errors = consoleAudit(page); await managerFixture(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/#garden");
    const setupWalkthrough = page.getByRole("dialog", { name: "Create the right record" }); await expect(setupWalkthrough).toBeVisible(); await setupWalkthrough.getByRole("button", { name: "Skip" }).click();
    await page.getByText("Beds, seasons & planning").click();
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
