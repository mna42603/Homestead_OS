import { expect, test, type Page } from "@playwright/test";

const profile = { name: "Browser QA Homestead", postalCode: "78624", interests: ["garden", "livestock", "property"], practices: { animals: [], garden: [], property: [] } };
const viewports = [
  { name: "desktop", width: 1280, height: 800, largeText: false },
  { name: "desktop-200", width: 1280, height: 800, largeText: true },
  { name: "phone", width: 390, height: 844, largeText: false },
  { name: "phone-200", width: 390, height: 844, largeText: true },
] as const;

const aerialSvg = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="1400" height="900" fill="#6b8f4e"/><rect x="180" y="140" width="420" height="260" fill="#c4a35a"/><circle cx="700" cy="450" r="48" fill="#2f5f86"/></svg>`);
const aerialUrl = `data:image/svg+xml,${aerialSvg}`;
const syntheticBounds = { west: -95.7, south: 33.02, east: -95.5, north: 33.22 };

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
    const body = route.request().postDataJSON() as { runId: string; items: Array<{ records: Array<Record<string, unknown>> }> };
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
  await page.addInitScript(({ farmContextId, now, ownerId, value, aerialUrl, syntheticBounds }) => {
    if (sessionStorage.getItem("browser-manager-fixture-initialized")) return;
    localStorage.clear(); sessionStorage.clear();
    const registry = { schemaVersion: 1, productMode: "single-farm-v1", installation: { id: "installation:browser-qa", label: "Browser fixture", createdAt: now }, households: [{ id: "household:browser-qa", installationId: "installation:browser-qa", name: "Browser household", status: "active", createdAt: now }], farms: [{ id: farmContextId, householdId: "household:browser-qa", name: "Browser farm", status: "active", createdAt: now, archivedAt: null }], properties: [{ id: "property:browser-qa", farmContextId, name: "Browser property", status: "active", createdAt: now, archivedAt: null }], memberships: [{ id: "membership:browser-qa", participantId: ownerId, farmContextId, roles: ["owner"], status: "active", createdAt: now, archivedAt: null }], activeFarmContextId: farmContextId, migratedLegacyAliases: ["local"], updatedAt: now };
    const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
    const identity = { schemaVersion: 1, farmContextId, accounts: { [ownerId]: { id: ownerId, status: "active", createdAt: now, updatedAt: now, username: account.username, role: account.role, permissions: account.permissions, displayName: account.display_name } }, participants: { [ownerId]: { id: ownerId, accountId: ownerId, farmContextId, displayName: account.display_name, color: account.color, type: "owner", status: "active", updatedAt: now, inactiveLabel: account.display_name } }, profiles: {}, migratedLegacyKeys: ["hearthland.participants.cache.v1", "hearthland.auth.account.v1"], updatedAt: now };
    localStorage.setItem("hearthland.context.registry.v1", JSON.stringify(registry));
    localStorage.setItem("hearthland.identity.v1", JSON.stringify(identity));
    localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify(value));
    localStorage.setItem("homestead.walkthrough.v1", JSON.stringify({ version: 1, completedReleaseIds: ["2026-08-create-and-feedback"], progress: null }));
    localStorage.setItem("hearthland.land.baseline.v1", JSON.stringify({ version: 1, center: { latitude: 33.12, longitude: -95.6, accuracyMeters: null, label: "Farm" }, bounds: syntheticBounds, widthMiles: 1, imageUrl: aerialUrl, createdAt: now, view: { scale: 1, offsetX: 0, offsetY: 0 } }));
    localStorage.setItem("hearthland.land.features.v1", JSON.stringify([{ schemaVersion: 1, id: "location:browser-marker", farmContextId, householdId: null, kind: "coop", type: "coop", subtype: "", name: "Browser coop", description: "", active: true, geometryKind: "point", geometry: { type: "Point", coordinates: [-95.6, 33.12] }, accuracyMeters: null, parentId: null, aliases: [], history: [], access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: "", createdAt: now, updatedAt: now, archivedAt: null }]));
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(account));
    sessionStorage.setItem("browser-manager-fixture-initialized", "true");
  }, { farmContextId, now, ownerId, value: profile, aerialUrl, syntheticBounds });
}

async function overflow(page: Page) {
  return page.evaluate(() => {
    const pageOverflow = document.documentElement.scrollWidth - window.innerWidth;
    return pageOverflow > 1 ? [{ scrollWidth: document.documentElement.scrollWidth, width: window.innerWidth }] : [];
  });
}

async function applyViewport(page: Page, viewport: (typeof viewports)[number]) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.evaluate((largeText) => { document.documentElement.style.fontSize = largeText ? "32px" : ""; window.dispatchEvent(new Event("resize")); }, viewport.largeText);
}

async function skipWalkthrough(page: Page) {
  const walkthrough = page.getByRole("dialog", { name: "Create the right record" });
  if (await walkthrough.count()) await walkthrough.getByRole("button", { name: "Skip" }).click();
}

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test.describe("livestock entry modal and property map", () => {
  test("Purposes checkboxes stay inline and modal chrome never covers scrolled fields", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    test.skip(testInfo.project.name !== "production", "Uses an authenticated synthetic household.");
    await managerFixture(page);
    for (const viewport of viewports) {
      await applyViewport(page, viewport);
      await page.goto("/#livestock/settings/species");
      await page.reload();
      await applyViewport(page, viewport);
      await skipWalkthrough(page);
      await page.getByRole("checkbox", { name: "Chickens" }).check();
      await page.getByRole("button", { name: "Save settings" }).click();
      await page.goto("/#livestock/settings/tracking");
      for (const purpose of ["Meat", "Eggs", "Breeding"]) {
        const box = page.getByRole("checkbox", { name: purpose });
        if (!(await box.isChecked())) await box.check();
      }
      await page.getByRole("button", { name: "Save settings" }).click();
      await page.goto("/#livestock");
      await page.getByRole("button", { name: "Add individual livestock record" }).click();
      const dialog = page.getByRole("dialog", { name: "Add animal" });
      await expect(dialog).toBeVisible();
      await dialog.locator("details.livestock-editor-advanced summary").click();
      const purposes = dialog.locator(".livestock-purpose-choices");
      await expect(purposes).toBeVisible();
      for (const purpose of ["Meat", "Eggs", "Breeding"]) {
        const checkbox = purposes.getByRole("checkbox", { name: purpose });
        const label = purposes.locator("label", { hasText: purpose });
        const box = await checkbox.boundingBox();
        const row = await label.boundingBox();
        expect(box).toBeTruthy();
        expect(row).toBeTruthy();
        expect(box!.width).toBeGreaterThanOrEqual(20);
        expect(box!.width).toBeLessThanOrEqual(28);
        expect(box!.x + box!.width).toBeLessThanOrEqual(row!.x + row!.width);
        expect(box!.y + box!.height / 2).toBeGreaterThan(row!.y);
        expect(box!.y + box!.height / 2).toBeLessThan(row!.y + row!.height);
        const textLeft = await label.evaluate((node) => {
          const text = [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim());
          if (!text) return node.getBoundingClientRect().left;
          const range = document.createRange();
          range.selectNodeContents(text);
          return range.getBoundingClientRect().left;
        });
        expect(box!.x + box!.width).toBeLessThanOrEqual(textLeft + 1);
        expect(row!.height).toBeGreaterThanOrEqual(44);
      }
      await dialog.getByRole("button", { name: "Add identifier" }).click();
      const body = dialog.locator(".livestock-entry-body");
      await body.evaluate((node) => { node.scrollTop = node.scrollHeight; });
      const closeBox = await dialog.getByRole("button", { name: "Close animal editor" }).boundingBox();
      const footer = dialog.locator(".livestock-entry-footer");
      const footerBox = await footer.boundingBox();
      expect(closeBox).toBeTruthy();
      expect(footerBox).toBeTruthy();
      for (const name of ["Cancel", "Save and add another", "Save"]) await expect(footer.getByRole("button", { name, exact: true })).toBeVisible();
      const fields = dialog.locator(".livestock-entry-body label, .livestock-entry-body input, .livestock-entry-body select");
      const count = await fields.count();
      for (let index = 0; index < count; index += 1) {
        const field = fields.nth(index);
        if (!(await field.isVisible())) continue;
        const rect = await field.boundingBox();
        if (!rect || rect.height < 2) continue;
        const visibleTop = Math.max(rect.y, (await body.boundingBox())!.y);
        const visibleBottom = Math.min(rect.y + rect.height, (await body.boundingBox())!.y + (await body.boundingBox())!.height);
        if (visibleBottom - visibleTop < 2) continue;
        const visible = { x: rect.x, y: visibleTop, width: rect.width, height: visibleBottom - visibleTop };
        expect(overlaps(visible, closeBox!)).toBe(false);
        expect(overlaps(visible, footerBox!)).toBe(false);
      }
      expect(await overflow(page)).toEqual([]);
      await dialog.getByRole("button", { name: "Cancel" }).click();
    }
  });

  test("inline mobile map shows imagery, keeps compass clear, and supports deep zoom", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    test.skip(testInfo.project.name !== "production", "Uses an authenticated synthetic household.");
    await managerFixture(page);
    for (const viewport of viewports) {
      await applyViewport(page, viewport);
      await page.goto("/#setup/land");
      await page.reload();
      await applyViewport(page, viewport);
      await skipWalkthrough(page);
      const canvas = page.locator(".landmap-canvas");
      await canvas.scrollIntoViewIfNeeded();
      const image = canvas.locator("img[alt='North-up USGS aerial baseline of the homestead']");
      await expect(image).toBeVisible();
      const canvasBox = await canvas.boundingBox();
      const imageBox = await image.boundingBox();
      const frameBox = await page.locator(".landmap-frame").boundingBox();
      expect(canvasBox).toBeTruthy();
      expect(imageBox).toBeTruthy();
      expect(frameBox).toBeTruthy();
      expect(canvasBox!.width).toBeGreaterThan(200);
      expect(canvasBox!.height).toBeGreaterThan(200);
      expect(canvasBox!.x).toBeGreaterThanOrEqual(-1);
      expect(canvasBox!.x + canvasBox!.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(imageBox!.width).toBeGreaterThan(100);
      expect(imageBox!.height).toBeGreaterThan(100);
      expect(frameBox!.width + 4).toBeGreaterThanOrEqual(canvasBox!.width);
      expect(frameBox!.height + 4).toBeGreaterThanOrEqual(canvasBox!.height);
      expect(frameBox!.height / canvasBox!.height).toBeGreaterThan(0.92);
      const sample = await image.evaluate((node: HTMLImageElement) => ({ width: node.naturalWidth || node.width, height: node.naturalHeight || node.height }));
      expect(sample.width).toBeGreaterThan(0);
      expect(sample.height).toBeGreaterThan(0);

      const compass = page.locator(".north-indicator");
      const compassBox = await compass.boundingBox();
      expect(compassBox).toBeTruthy();
      for (const name of ["Move map", "Draw map feature", "Zoom out", "Zoom in", "Open full screen"]) {
        const buttonBox = await page.getByRole("button", { name }).boundingBox();
        expect(buttonBox).toBeTruthy();
        expect(buttonBox!.height).toBeGreaterThanOrEqual(44);
        expect(overlaps(compassBox!, buttonBox!)).toBe(false);
      }
      const saveView = await page.getByRole("button", { name: "Save view" }).boundingBox();
      expect(saveView).toBeTruthy();
      expect(saveView!.height).toBeGreaterThanOrEqual(44);
      expect(overlaps(compassBox!, saveView!)).toBe(false);
      expect(await overflow(page)).toEqual([]);

      const marker = page.locator(".landmap-layer svg circle").nth(1);
      await expect(marker).toBeVisible();
      const before = await marker.boundingBox();
      expect(before).toBeTruthy();
      const maxScale = Number(await canvas.getAttribute("data-map-max-scale"));
      expect(maxScale).toBeGreaterThanOrEqual(32);
      for (let step = 0; step < 24; step += 1) {
        const scale = Number(await canvas.getAttribute("data-map-scale"));
        if (scale >= maxScale - 0.01) break;
        await page.getByRole("button", { name: "Zoom in" }).click();
      }
      await expect.poll(async () => Number(await canvas.getAttribute("data-map-scale"))).toBeGreaterThanOrEqual(Math.min(32, maxScale));
      await canvas.hover();
      await page.mouse.wheel(0, -400);
      const after = await marker.boundingBox();
      expect(after).toBeTruthy();
      const expected = await page.evaluate(() => {
        const frame = document.querySelector(".landmap-frame")!.getBoundingClientRect();
        const canvasEl = document.querySelector(".landmap-canvas")!;
        const scale = Number(canvasEl.getAttribute("data-map-scale"));
        const x = 700, y = 450, width = 1400, height = 900;
        const screenX = (x - width / 2) * scale + width / 2;
        const screenY = (y - height / 2) * scale + height / 2;
        return { x: frame.left + screenX / width * frame.width, y: frame.top + screenY / height * frame.height };
      });
      expect(Math.abs((after!.x + after!.width / 2) - expected.x)).toBeLessThan(8);
      expect(Math.abs((after!.y + after!.height / 2) - expected.y)).toBeLessThan(8);
    }
  });
});
