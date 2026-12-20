import { expect, test, type Page } from "@playwright/test";

const profile = { name: "Browser QA Homestead", postalCode: "78624", interests: ["garden", "livestock", "property"], practices: { animals: [], garden: [], property: [] } };

async function managerFixture(page: Page) {
  const farmContextId = "farm:browser-qa", now = "2026-08-04T00:00:00.000Z", ownerId = "browser-qa-owner";
  const records: Array<Record<string, unknown>> = [];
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
    if (read && /^\/api\/tasks\/[^/]+\/work$/.test(url.pathname)) return route.fulfill({ json: { assetSnapshot: null, locationSnapshot: null, readingRequirement: null } });
    if (read && url.pathname === "/kitchen/api/suite/status") return route.fulfill({ status: 503, json: { error: "Kitchen status unavailable in this fixture." } });
    throw new Error(`Missing browser API fixture: ${route.request().method()} ${url.pathname}`);
  });
  await page.route("**/api/data/context", route => route.fulfill({ json: { installationId: "installation:browser-qa", farmContextId } }));
  const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
  await page.route("**/api/users", route => route.fulfill({ json: [account] }));
  await page.route("**/api/auth/bootstrap-status", route => route.fulfill({ json: { needs_owner: false } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: account }));
  await page.route("**/api/data/migrations/browser", async route => {
    const body = route.request().postDataJSON() as { runId: string; items: Array<{ records: Array<Record<string, unknown>> }> };
    body.items.flatMap(item => item.records).forEach((write) => { const record = { ...write, farmContextId, recordVersion: 1, status: write.status ?? "active", createdAt: now, updatedAt: now, deletedAt: null }; const index = records.findIndex(item => item.id === record.id); if (index >= 0) records[index] = record; else records.push(record); });
    await route.fulfill({ json: { runId: body.runId, imported: records.length, skipped: 0 } });
  });
  await page.route("**/api/data/transactions", async route => {
    const body = route.request().postDataJSON() as { operationId: string; writes: Array<Record<string, unknown>> };
    const saved = body.writes.map((write) => ({ ...write, farmContextId, recordVersion: (records.find(item => item.id === write.id)?.recordVersion as number | undefined ?? 0) + 1, status: write.status ?? "active", createdAt: now, updatedAt: now, deletedAt: null }));
    saved.forEach((record) => { const index = records.findIndex(item => item.id === record.id); if (index >= 0) records[index] = record; else records.push(record); });
    await route.fulfill({ json: { operationId: body.operationId, records: saved, replayed: false } });
  });
  await page.route("**/api/tasks/complete", async route => {
    const body = route.request().postDataJSON() as { operationId: string; taskId: string };
    const record = records.find(item => item.owner === "tasks" && ((item.payload as { id?: string } | undefined)?.id === body.taskId || item.sourceRecordId === body.taskId));
    if (!record) return route.fulfill({ status: 404, json: { error: "Task was not found." } });
    const payload = record.payload as Record<string, unknown>;
    const saved = { ...record, recordVersion: (record.recordVersion as number) + 1, updatedAt: now, payload: { ...payload, done: true, status: "completed", completedAt: now, completedById: ownerId, completionHistory: [{ id: `completion:${body.taskId}`, taskId: body.taskId, occurrenceId: payload.occurrenceId ?? body.taskId, seriesId: payload.seriesId ?? null, completedAt: now, completedById: ownerId, previousState: "open", resultingState: "completed", source: "tasks", notes: "", actualDurationMinutes: null, verificationState: "not_required", assetSnapshot: null, locationSnapshot: null, locationResolutionSource: "none", audit: { createdAt: now } }] } };
    const index = records.findIndex(item => item.id === record.id); records[index] = saved;
    await route.fulfill({ json: { operationId: body.operationId, records: [saved], replayed: false } });
  });
  await page.route("**/api/data/records?*", route => {
    const url = new URL(route.request().url());
    const owner = url.searchParams.get("owner");
    const recordType = url.searchParams.get("recordType");
    const workView = url.searchParams.get("workView");
    const items = records.filter(record => (!owner || record.owner === owner) && (!recordType || record.recordType === recordType));
    route.fulfill({ json: { items, nextCursor: null, limit: 500, ...(workView ? { coverage: "filtered" } : {}) } });
  });
  await page.route("**/api/data/records/*?*", route => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.slice("/api/data/records/".length));
    const record = records.find(item => item.id === id);
    return record ? route.fulfill({ json: record }) : route.fulfill({ status: 404, json: { error: "Record was not found." } });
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

function consoleAudit(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() === 404 && response.url().includes("/api/")) errors.push(`404 ${response.url()}`); });
  return errors;
}

test.describe("audit regressions 381-384", () => {
  test("completed task details hide Delete occurrence and keep history actions", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Production fixture covers task occurrence actions.");
    const errors = consoleAudit(page);
    await managerFixture(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/#tasks");
    await page.getByRole("button", { name: "Create task" }).click();
    const form = page.getByRole("dialog", { name: /Plan the work/ });
    await form.getByRole("textbox", { name: "Title" }).fill("Audit completed occurrence");
    await form.getByRole("button", { name: "Save task" }).click();
    await expect(form).toHaveCount(0);
    await page.getByRole("button", { name: /Audit completed occurrence/ }).click();
    const details = page.getByRole("dialog", { name: "Audit completed occurrence" });
    await details.getByRole("button", { name: "Complete work" }).click();
    await expect(details).toContainText("Completed by");
    await details.getByRole("button", { name: "Close task details" }).click();
    await page.getByRole("button", { name: "completed", exact: true }).click();
    await page.getByRole("button", { name: /Audit completed occurrence/ }).click();
    const completed = page.getByRole("dialog", { name: "Audit completed occurrence" });
    await expect(completed.getByRole("button", { name: "Delete occurrence" })).toHaveCount(0);
    await expect(completed.getByRole("button", { name: "Reopen" })).toBeVisible();
    await expect(completed.getByRole("button", { name: "Append correction" })).toBeVisible();
    expect(errors.filter(item => !item.includes("favicon"))).toEqual([]);
  });

  test("task dialog error alerts keep readable contrast and scale with text size", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Production fixture covers task dialog alerts.");
    await managerFixture(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/#tasks");
    await page.getByRole("button", { name: "Create task" }).click();
    const form = page.getByRole("dialog", { name: /Plan the work/ });
    await form.getByRole("textbox", { name: "Title" }).fill("Audit dialog error");
    await form.getByRole("button", { name: "Save task" }).click();
    await expect(form).toHaveCount(0);
    await page.route("**/api/data/transactions", route => route.fulfill({ status: 500, json: { error: "Could not archive this occurrence." } }));
    await page.getByRole("button", { name: /Audit dialog error/ }).click();
    const details = page.getByRole("dialog", { name: "Audit dialog error" });
    page.once("dialog", dialog => dialog.accept());
    await details.getByRole("button", { name: "Delete occurrence" }).click();
    const alert = details.getByRole("alert");
    await expect(alert).toBeVisible();
    const style = await alert.evaluate((node) => {
      const computed = getComputedStyle(node);
      return { color: computed.color, background: computed.backgroundColor, fontSize: computed.fontSize };
    });
    expect(style.color).toBe("rgb(155, 62, 44)");
    expect(style.background).toBe("rgb(249, 231, 226)");
    expect(Number.parseFloat(style.fontSize)).toBeGreaterThanOrEqual(14);
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
    const scaled = await alert.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
    expect(scaled).toBeGreaterThanOrEqual(28);
    await page.reload();
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
    await page.route("**/api/data/transactions", route => route.fulfill({ status: 500, json: { error: "Could not save this task." } }));
    await page.getByRole("button", { name: "Edit" }).click();
    const edit = page.getByRole("dialog", { name: /Update the work/ });
    await edit.getByRole("button", { name: "Save task" }).click();
    const formAlert = edit.getByRole("alert");
    await expect(formAlert).toBeVisible();
    const formStyle = await formAlert.evaluate((node) => {
      const computed = getComputedStyle(node);
      return { color: computed.color, fontSize: Number.parseFloat(computed.fontSize) };
    });
    expect(formStyle.color).toBe("rgb(155, 62, 44)");
    expect(formStyle.fontSize).toBeGreaterThanOrEqual(28);
  });

  test("first pasted global search after reload finds a saved task", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Production fixture covers authoritative search.");
    await managerFixture(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/#tasks");
    await page.getByRole("button", { name: "Create task" }).click();
    const form = page.getByRole("dialog", { name: /Plan the work/ });
    await form.getByRole("textbox", { name: "Title" }).fill("Srch alpha");
    await form.getByRole("button", { name: "Save task" }).click();
    await expect(form).toHaveCount(0);
    await page.reload();
    const search = page.getByRole("textbox", { name: "Search" });
    await search.fill("Srch");
    await expect(page.getByRole("region", { name: "Search results" }).getByRole("link", { name: /Srch alpha/ })).toBeVisible();
  });

  test("suite rail does not cover drawer close or sticky header controls", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Production fixture covers suite rail layout.");
    await managerFixture(page);
    await page.route("**/suite-config.json", route => route.fulfill({ json: { enabled: true, homeHref: "/", kitchenHref: "/kitchen/", apps: [{ id: "haven-view", label: "Haven View", href: "/haven-view/" }] } }));
    for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/#overview");
      await expect(page.locator("nav.suite-rail")).toBeVisible();
      const railBox = await page.locator("nav.suite-rail").boundingBox();
      expect(railBox).toBeTruthy();
      if (viewport.width === 390) {
        await page.getByRole("button", { name: "More farm tools" }).click();
        const close = page.getByRole("button", { name: "Close navigation" });
        await expect(close).toBeVisible();
        await expect.poll(async () => close.evaluate((button) => {
          const rect = button.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return hit instanceof Element && !hit.closest("nav.suite-rail");
        })).toBe(true);
        await close.click();
        await expect(page.locator(".sidebar.open")).toHaveCount(0);
      }
      await page.goto("/#tasks");
      await page.evaluate(() => window.scrollTo(0, 400));
      for (const name of ["Notifications", "Open What’s New"]) {
        const control = page.getByRole("button", { name });
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        expect(box!.y).toBeGreaterThanOrEqual((await page.locator("nav.suite-rail").boundingBox())!.height - 1);
        await expect.poll(async () => control.evaluate((button) => {
          const rect = button.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return hit instanceof Element && !hit.closest("nav.suite-rail");
        })).toBe(true);
      }
      const avatar = page.getByRole("link", { name: "My account" });
      await expect.poll(async () => avatar.evaluate((link) => {
        const rect = link.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit instanceof Element && !hit.closest("nav.suite-rail");
      })).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#overview");
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; window.dispatchEvent(new Event("resize")); });
    await expect(page.locator("nav.suite-rail")).toHaveAttribute("data-large-text", "true");
    const measured = await page.locator("nav.suite-rail").evaluate((rail) => Math.ceil(rail.getBoundingClientRect().height));
    await expect.poll(async () => page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--suite-rail-h")))).toBe(measured);
  });

  test("setup pages look up missing Census consent without a 404", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production", "Production fixture covers host consent lookup.");
    const missingGets: string[] = [];
    await managerFixture(page);
    page.on("request", (request) => {
      if (request.method() === "GET" && request.url().includes("/api/data/records/external-consent")) missingGets.push(request.url());
    });
    const errors = consoleAudit(page);
    for (const route of ["setup/profile", "setup/land", "setup/external"]) {
      await page.goto(`/#${route}`);
      await expect(page.locator("body")).toBeVisible();
    }
    expect(missingGets).toEqual([]);
    expect(errors.filter(item => item.includes("external-consent") || item.includes("404"))).toEqual([]);
  });
});
