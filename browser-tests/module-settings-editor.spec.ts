import { expect, test, type Page } from "@playwright/test";

const profile = { name: "Browser QA Homestead", postalCode: "78624", interests: ["garden", "livestock", "property"], practices: { animals: [], garden: [], property: [] } };
const viewports = [
  { name: "desktop", width: 1280, height: 800, largeText: false },
  { name: "desktop-200", width: 1280, height: 800, largeText: true },
  { name: "phone", width: 390, height: 844, largeText: false },
  { name: "phone-200", width: 390, height: 844, largeText: true },
] as const;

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
  });
  await page.route("**/api/data/records?*", route => {
    const owner = new URL(route.request().url()).searchParams.get("owner");
    route.fulfill({ json: { items: records.filter(record => !owner || record.owner === owner), nextCursor: null, limit: 500 } });
  });
  await page.addInitScript(({ farmContextId, now, ownerId, value }) => {
    if (sessionStorage.getItem("browser-manager-fixture-initialized")) return;
    localStorage.clear(); sessionStorage.clear();
    const registry = { schemaVersion: 1, productMode: "single-farm-v1", installation: { id: "installation:browser-qa", label: "Browser fixture", createdAt: now }, households: [{ id: "household:browser-qa", installationId: "installation:browser-qa", name: "Browser household", status: "active", createdAt: now }], farms: [{ id: farmContextId, householdId: "household:browser-qa", name: "Browser farm", status: "active", createdAt: now, archivedAt: null }], properties: [{ id: "property:browser-qa", farmContextId, name: "Browser property", status: "active", createdAt: now, archivedAt: null }], memberships: [{ id: "membership:browser-qa", participantId: ownerId, farmContextId, roles: ["owner"], status: "active", createdAt: now, archivedAt: null }], activeFarmContextId: farmContextId, migratedLegacyAliases: ["local"], updatedAt: now };
    const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
    const identity = { schemaVersion: 1, farmContextId, accounts: { [ownerId]: { id: ownerId, status: "active", createdAt: now, updatedAt: now, username: account.username, role: account.role, permissions: account.permissions, displayName: account.display_name } }, participants: { [ownerId]: { id: ownerId, accountId: ownerId, farmContextId, displayName: account.display_name, color: account.color, type: "owner", status: "active", updatedAt: now, inactiveLabel: account.display_name } }, profiles: {}, migratedLegacyKeys: ["hearthland.participants.cache.v1", "hearthland.auth.account.v1"], updatedAt: now };
    localStorage.setItem("hearthland.context.registry.v1", JSON.stringify(registry));
    localStorage.setItem("hearthland.identity.v1", JSON.stringify(identity));
    localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify(value));
    localStorage.setItem("homestead.walkthrough.v1", JSON.stringify({ version: 1, completedReleaseIds: ["2026-08-create-and-feedback"], progress: null }));
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(account));
    sessionStorage.setItem("browser-manager-fixture-initialized", "true");
  }, { farmContextId, now, ownerId, value: profile });
}

async function overflow(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>("*")].map((element) => ({ tag: element.tagName, className: element.className, right: Math.ceil(element.getBoundingClientRect().right), width: window.innerWidth })).filter((item) => item.right > item.width + 1).slice(0, 12));
}

async function applyViewport(page: Page, viewport: (typeof viewports)[number]) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.evaluate((largeText) => { document.documentElement.style.fontSize = largeText ? "32px" : ""; window.dispatchEvent(new Event("resize")); }, viewport.largeText);
}

async function stickyHeaderBottom(page: Page) {
  return page.evaluate(() => {
    let bottom = 0;
    for (const element of document.querySelectorAll<HTMLElement>(".demo-banner, .suite-rail, .app-shell-header, .topbar")) {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = element.getBoundingClientRect();
      if (rect.height <= 0 || rect.bottom <= 0) continue;
      if (rect.top > bottom + 24) continue;
      bottom = Math.max(bottom, rect.bottom);
    }
    return bottom;
  });
}

async function expectEditorClearOfStickyHeader(page: Page) {
  const heading = page.locator(".module-settings-configuration h2");
  await expect(heading).toBeFocused();
  const headerBottom = await stickyHeaderBottom(page);
  const headingTop = await heading.evaluate((node) => node.getBoundingClientRect().top);
  expect(headingTop).toBeGreaterThanOrEqual(headerBottom);
  await expect(page.locator(".module-settings-configuration .eyebrow", { hasText: "Configuration" })).toBeVisible();
  const eyebrowTop = await page.locator(".module-settings-configuration .eyebrow").evaluate((node) => node.getBoundingClientRect().top);
  expect(eyebrowTop).toBeGreaterThanOrEqual(headerBottom);
  await expect(page.locator(".module-settings-tabs")).toBeVisible();
  const tabsTop = await page.locator(".module-settings-tabs").evaluate((node) => node.getBoundingClientRect().top);
  expect(tabsTop).toBeGreaterThanOrEqual(headerBottom);
  expect(await overflow(page)).toEqual([]);
}

async function expectEditorInView(page: Page, controlName: string, requireControl = true) {
  const editor = page.locator(".module-settings-configuration");
  await expect(editor).toBeVisible();
  await expect(editor).toBeInViewport();
  if (requireControl) await expect(page.getByRole("checkbox", { name: controlName })).toBeInViewport();
  else await expect(page.getByRole("checkbox", { name: controlName })).toBeVisible();
  await expect(page.locator(".settings-readiness-open").first()).toContainText("Configure ›");
  await expectEditorClearOfStickyHeader(page);
}

test.describe("module settings editor visibility", () => {
  test("Livestock settings deep link and overview rows keep the active editor in view", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    test.skip(testInfo.project.name !== "production", "Uses an authenticated synthetic household.");
    await managerFixture(page);
    for (const viewport of viewports) {
      await applyViewport(page, viewport);
      await page.goto("/#livestock");
      await page.getByRole("link", { name: "Open Livestock settings" }).click();
      await expect(page).toHaveURL(/#livestock\/settings\/species$/);
      await expect(page.locator(".module-settings-configuration")).toBeVisible();
      await expectEditorInView(page, "Cattle", !viewport.largeText);
      if (!viewport.largeText) await expect(page.getByRole("button", { name: "Save settings" })).toBeInViewport();
      await page.locator(".settings-readiness").scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: /Species & breeds/ }).click();
      await expectEditorInView(page, "Cattle", !viewport.largeText);
      await expect(page.locator("#livestock-settings-editor-heading")).toBeFocused();
      await page.getByRole("button", { name: /Tracking & groups/ }).click();
      await expect(page).toHaveURL(/#livestock\/settings\/tracking$/);
      await expect(page.getByRole("heading", { name: "Tracking & groups" })).toBeVisible();
      await expectEditorInView(page, "Milk", !viewport.largeText);
    }
  });

  test("Garden and Property settings deep links show the active editor and Configure cue", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    test.skip(testInfo.project.name !== "production", "Uses an authenticated synthetic household.");
    await managerFixture(page);
    for (const viewport of viewports) {
      await applyViewport(page, viewport);
      await page.goto("/#garden/settings/areas");
      await expectEditorInView(page, "Outdoor beds", !viewport.largeText);
      await page.locator(".settings-readiness").scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: /Growing areas/ }).click();
      await expectEditorInView(page, "Outdoor beds", !viewport.largeText);
      await page.getByRole("button", { name: /Methods & environments/ }).click();
      await expect(page).toHaveURL(/#garden\/settings\/methods$/);
      await expectEditorInView(page, "Row cover", !viewport.largeText);
      await page.goto("/#property/settings/locations");
      await expect(page.locator(".module-settings-configuration")).toBeInViewport();
      if (!viewport.largeText) await expect(page.getByRole("checkbox", { name: /Land map/ })).toBeInViewport();
      else await expect(page.getByRole("checkbox", { name: /Land map/ })).toBeVisible();
      await expect(page.locator(".settings-readiness-open").first()).toContainText("Configure ›");
      await expectEditorClearOfStickyHeader(page);
      await page.locator(".settings-readiness").scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: /Locations & land/ }).click();
      await expectEditorClearOfStickyHeader(page);
      await page.getByRole("button", { name: /Assets & categories/ }).click();
      await expect(page).toHaveURL(/#property\/settings\/assets$/);
      await expect(page.getByRole("heading", { name: "Assets & categories" })).toBeVisible();
      await expect(page.locator(".module-settings-configuration")).toBeInViewport();
      if (!viewport.largeText) await expect(page.getByRole("link", { name: "Open Property and Equipment" })).toBeInViewport();
      else await expect(page.getByRole("link", { name: "Open Property and Equipment" })).toBeVisible();
      await expectEditorClearOfStickyHeader(page);
    }
  });
});
