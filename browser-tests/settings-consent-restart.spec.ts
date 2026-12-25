import { expect, test, type Page } from "@playwright/test";

const farmContextId = "farm:browser-qa";
const now = "2026-08-04T00:00:00.000Z";
const ownerId = "browser-qa-owner";
const profile = { name: "Browser QA Homestead", postalCode: "78624", interests: ["garden", "livestock", "property"], practices: { animals: [], garden: [], property: [] } };
const viewports = [
  { name: "desktop", width: 1280, height: 800, largeText: false },
  { name: "desktop-200", width: 1280, height: 800, largeText: true },
  { name: "phone", width: 390, height: 844, largeText: false },
  { name: "phone-200", width: 390, height: 844, largeText: true },
] as const;

const savedSettings = {
  schemaVersion: 1,
  farmContextId,
  revision: 7,
  modules: {},
  capabilities: { "capability.calendar-week-start": { enabled: true, value: "sunday" } },
  readiness: {},
  migratedLegacyKeys: ["hearthland.homestead.profile.v1", "hearthland.weather.config.v1", "hearthland.land.map-settings.v1"],
  updatedAt: now,
};

async function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function applyViewport(page: Page, viewport: (typeof viewports)[number]) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.evaluate((largeText) => { document.documentElement.style.fontSize = largeText ? "32px" : ""; window.dispatchEvent(new Event("resize")); }, viewport.largeText);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: viewport.largeText ? 32 : 16, fixed: viewport.largeText ? 32 : 13 } });
}

async function seedSession(page: Page) {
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
    sessionStorage.setItem("hearthland.auth.token.v1", "browser-qa-token");
    sessionStorage.setItem("browser-manager-fixture-initialized", "true");
  }, { farmContextId, now, ownerId, value: profile });
}

async function mockFarmApi(page: Page, records: Array<Record<string, unknown>>, options: { down?: () => boolean } = {}) {
  const account = { id: ownerId, username: "browser-owner", display_name: "Browser QA Owner", role: "owner", birth_date: null, sex: null, color: "#557a5a", permissions: { "*": "manage" }, active: true, created_at: now, updated_at: now };
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    const read = route.request().method() === "GET";
    if (options.down?.() && url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, json: { error: "The local service is restarting." } });
    if (read && url.pathname === "/api/users") return route.fulfill({ json: [account] });
    if (read && url.pathname === "/api/auth/recovery-key") return route.fulfill({ json: { configured: false } });
    if (read && url.pathname === "/api/auth/bootstrap-status") return route.fulfill({ json: { needs_owner: false } });
    if (read && url.pathname === "/api/auth/me") return route.fulfill({ json: account });
    if (read && url.pathname === "/api/data/context") return route.fulfill({ json: { installationId: "installation:browser-qa", farmContextId } });
    if (url.pathname === "/api/data/migrations/browser") {
      const body = route.request().postDataJSON() as { runId: string; items: Array<{ records: Array<Record<string, unknown>> }> };
      body.items.flatMap(item => item.records).forEach((write) => { const record = { ...write, farmContextId, recordVersion: 1, status: write.status ?? "active", createdAt: now, updatedAt: now, deletedAt: null }; const index = records.findIndex(item => item.id === record.id); if (index >= 0) records[index] = record; else records.push(record); });
      return route.fulfill({ json: { runId: body.runId, imported: records.length, skipped: 0 } });
    }
    if (url.pathname === "/api/data/transactions") {
      const body = route.request().postDataJSON() as { operationId: string; writes: Array<Record<string, unknown>> };
      const saved = body.writes.map((write) => ({ ...write, farmContextId, recordVersion: Number(records.find(item => item.id === write.id)?.recordVersion ?? 0) + 1, status: write.status ?? "active", createdAt: now, updatedAt: now, deletedAt: null }));
      saved.forEach((record) => { const index = records.findIndex(item => item.id === record.id); if (index >= 0) records[index] = record; else records.push(record); });
      return route.fulfill({ json: { operationId: body.operationId, records: saved, replayed: false } });
    }
    if (read && url.pathname === "/api/data/records") {
      const owner = url.searchParams.get("owner");
      const recordType = url.searchParams.get("recordType");
      return route.fulfill({ json: { items: records.filter(record => (!owner || record.owner === owner) && (!recordType || record.recordType === recordType)), nextCursor: null, limit: 500 } });
    }
    if (read && ["/api/backup-destinations", "/api/backups", "/api/restores", "/api/backup-policies", "/api/remote-backup-destinations", "/api/documents"].includes(url.pathname)) return route.fulfill({ json: [] });
    if (read && url.pathname === "/api/backup-health") return route.fulfill({ json: { status: "ok", databaseIntegrity: "ok", foreignKeyViolations: 0, destinationsUnavailable: 0, destinationsLowSpace: 0, missedSchedules: 0, missingAttachments: 0, orphanAttachmentMetadata: 0, orphanAttachmentFiles: 0, incompleteWrites: 0, activeIncompleteRuns: 0, storage: {} } });
    if (read && url.pathname === "/api/entitlement") return route.fulfill({ json: { state: "invalid-recovery", coverageEndsAt: null, dataAccessGuarantee: "Local data, backup, export, restore, and recovery remain available." } });
    if (read && url.pathname === "/api/health") return route.fulfill({ json: { status: "ok" } });
    return route.fulfill({ status: 404, json: { error: "Missing browser API fixture" } });
  });
}

test.describe("settings and consent restart protection", () => {
  test("migrates browser consent once and keeps an existing server revocation", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production");
    const records: Array<Record<string, unknown>> = [{
      id: `${encodeURIComponent(farmContextId)}:settings:${encodeURIComponent("hearthland.settings.v1")}:document-1`,
      farmContextId, owner: "settings", recordType: "settings-document", schemaVersion: 6, recordVersion: 3, status: "active",
      payload: savedSettings, sourceOwner: "settings", sourceRecordId: "document-1", sourceRoutineId: null, createdAt: now, updatedAt: now, deletedAt: null,
    }];
    await seedSession(page);
    await page.addInitScript(() => {
      localStorage.setItem("hearthland.external-consent.v1", JSON.stringify({
        usgs_imagery: { disclosureVersion: "map-climate.v1", actorId: "browser-qa-owner", farmContextId: "farm:browser-qa", consentedAt: "2026-08-04T00:00:00.000Z" },
      }));
    });
    await mockFarmApi(page, records);
    await page.goto("/#setup/external");
    await expect(page.getByRole("heading", { name: "External services & consent" })).toBeVisible();
    await expect.poll(() => records.some(record => record.id === `external-consent:usgs_imagery:${farmContextId}` && (record.payload as { approved?: boolean }).approved === true)).toBe(true);

    records.splice(0, records.length, {
      id: `external-consent:usgs_imagery:${farmContextId}`,
      farmContextId, owner: "settings", recordType: "external-provider-consent", schemaVersion: 6, recordVersion: 2, status: "active",
      payload: { providerId: "usgs_imagery", disclosureVersion: "map-climate.v1", approved: false },
      createdAt: now, updatedAt: now, deletedAt: null,
    });
    await page.addInitScript(() => {
      localStorage.setItem("hearthland.external-consent.v1", JSON.stringify({
        usgs_imagery: { disclosureVersion: "map-climate.v1", actorId: "browser-qa-owner", farmContextId: "farm:browser-qa", consentedAt: "2026-08-04T00:00:00.000Z" },
      }));
    });
    await page.reload();
    const imagery = page.locator(".external-provider").filter({ hasText: "USGS imagery" }).first();
    await expect(imagery).toContainText("disabled");
    expect(records.find(record => record.id === `external-consent:usgs_imagery:${farmContextId}`)?.payload).toEqual({ providerId: "usgs_imagery", disclosureVersion: "map-climate.v1", approved: false });
  });

  test("transient startup downtime shows reconnecting and restores saved settings", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production");
    const records: Array<Record<string, unknown>> = [{
      id: `${encodeURIComponent(farmContextId)}:settings:${encodeURIComponent("hearthland.settings.v1")}:document-1`,
      farmContextId, owner: "settings", recordType: "settings-document", schemaVersion: 6, recordVersion: 3, status: "active",
      payload: savedSettings, sourceOwner: "settings", sourceRecordId: "document-1", sourceRoutineId: null, createdAt: now, updatedAt: now, deletedAt: null,
    }, {
      id: `external-consent:usgs_imagery:${farmContextId}`,
      farmContextId, owner: "settings", recordType: "external-provider-consent", schemaVersion: 6, recordVersion: 1, status: "active",
      payload: { providerId: "usgs_imagery", disclosureVersion: "map-climate.v1", approved: true },
      createdAt: now, updatedAt: now, deletedAt: null,
    }];
    let down = true;
    await seedSession(page);
    await mockFarmApi(page, records, { down: () => down });
    await page.goto("/#setup/profile");
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(page.getByText("Browser-only compatibility mode")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("hearthland.settings.v1"))).toBeNull();
    down = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toHaveCount(0);
    await page.goto("/#setup/profile");
    await expect(page.getByLabel("First day of Calendar week")).toHaveValue("sunday");
    expect(records.find(record => record.recordType === "settings-document")?.payload).toEqual(savedSettings);
    await page.goto("/#setup/external");
    await expect(page.locator(".external-provider").filter({ hasText: "USGS imagery" }).first()).toContainText("approved");
  });

  test("reconnect and consent layouts stay within the viewport", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "production");
    const records: Array<Record<string, unknown>> = [];
    await seedSession(page);
    await page.route("**/api/**", async route => route.fulfill({ status: 503, json: { error: "The local service is restarting." } }));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    for (const viewport of viewports) {
      await applyViewport(page, viewport);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const retry = page.getByRole("button", { name: "Retry" });
      const box = await retry.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      const headingLines = await page.getByRole("heading", { name: "Reconnecting" }).evaluate((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        return range.getClientRects().length;
      });
      expect(headingLines).toBe(1);
      const contrast = await page.locator(".startup-reconnect .startup-card p").evaluate((paragraph) => {
        const parse = (value: string) => value.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [0, 0, 0];
        const luminance = (rgb: number[]) => {
          const channel = rgb.map((part) => {
            const value = part / 255;
            return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2];
        };
        const style = getComputedStyle(paragraph);
        const lighter = Math.max(luminance(parse(style.color)), luminance(parse(getComputedStyle(paragraph.parentElement!).backgroundColor)));
        const darker = Math.min(luminance(parse(style.color)), luminance(parse(getComputedStyle(paragraph.parentElement!).backgroundColor)));
        return (lighter + 0.05) / (darker + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }

    await page.unroute("**/api/**");
    await mockFarmApi(page, records);
    await page.getByRole("button", { name: "Retry" }).click();
    await page.goto("/#setup/external");
    await expect(page.getByRole("heading", { name: "External services & consent" })).toBeVisible();
    for (const viewport of viewports) {
      await applyViewport(page, viewport);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const approve = page.getByRole("button", { name: "Approve" }).first();
      const box = await approve.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});
