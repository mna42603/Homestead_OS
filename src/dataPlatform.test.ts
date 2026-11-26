// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeBrowserMigration, planBrowserMigration, RETIRED_BROWSER_SOURCES_KEY, sha256 } from "./dataPlatform";

describe("SQLite data platform migration", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });

  it("plans deterministic, farm-scoped records before sending any writes", async () => {
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1", title: "Feed" }]));
    localStorage.setItem("hearthland.calendar.events.v1", JSON.stringify([{ id: "event-1", title: "Vet" }]));
    const first = await planBrowserMigration(localStorage, "farm:home");
    const second = await planBrowserMigration(localStorage, "farm:home");
    expect(first).toEqual(second);
    expect(first.state).toBe("ready");
    expect(first.items.map(item => item.authoritativeOwner)).toEqual(["calendar", "tasks"]);
    expect(first.items.flatMap(item => item.records).every(record => record.id.startsWith("farm%3Ahome:"))).toBe(true);
    expect(first.items.flatMap(item => item.records).every(record => record.expectedVersion === 0)).toBe(true);
  });

  it("uses a SHA-256 content fingerprint", async () => {
    expect(await sha256("homestead")).toMatch(/^[a-f0-9]{64}$/);
    expect(await sha256("homestead")).not.toBe(await sha256("Homestead"));
  });

  it("blocks the whole migration when an authoritative source is unreadable", async () => {
    localStorage.setItem("homestead.chores.v1", "{broken");
    localStorage.setItem("hearthland.calendar.events.v1", JSON.stringify([{ id: "event-1" }]));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan.state).toBe("blocked");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect(executeBrowserMigration(plan)).rejects.toThrow("blocked");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps notification read and snooze preferences local without blocking later startup", async () => {
    const key = "hearthland.notifications.v1";
    const initial = JSON.stringify({ "task-overdue:qa": { read: false, dismissedUntil: "2026-09-20T00:00:00Z" } });
    localStorage.setItem(key, initial);
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1", title: "Feed" }]));
    const first = await planBrowserMigration(localStorage, "farm:home");
    expect(first.state).toBe("ready");
    expect(first.items.map(item => item.authoritativeOwner)).toEqual(["tasks"]);
    expect(localStorage.getItem(key)).toBe(initial);
    localStorage.setItem(key, JSON.stringify({ "task-overdue:qa": { read: true, dismissedUntil: null } }));
    const second = await planBrowserMigration(localStorage, "farm:home");
    expect(second).toEqual(first);
  });

  it("retains browser provider consent and diagnostics without importing or retiring them", async () => {
    const records = {
      "hearthland.external-consent.v1": JSON.stringify({ open_meteo: { disclosureVersion: "weather.v1", consentedAt: "2026-09-19" } }),
      "hearthland.external-consent-history.v1": JSON.stringify([{ providerId: "open_meteo", action: "granted" }]),
      "hearthland.external-health.v1": JSON.stringify({ open_meteo: { status: "healthy" } }),
      "hearthland.external-rate-limit.v1": JSON.stringify({ open_meteo: [123] }),
    };
    for (const [key, value] of Object.entries(records)) localStorage.setItem(key, value);
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "browser-task", title: "Retain this work" }]));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan.state).toBe("ready");
    expect(plan.errors).toEqual([]);
    expect(plan.items.map(item => item.storageKey)).toEqual(["homestead.chores.v1"]);
    for (const [key, value] of Object.entries(records)) expect(localStorage.getItem(key)).toBe(value);
    expect(localStorage.getItem(RETIRED_BROWSER_SOURCES_KEY)).toBeNull();
    localStorage.setItem("hearthland.external-consent.v1", "{}");
    expect(await planBrowserMigration(localStorage, "farm:home")).toEqual(plan);
    localStorage.setItem("hearthland.external-unknown.v1", "{}");
    expect((await planBrowserMigration(localStorage, "farm:home")).state).toBe("blocked");
  });

  it("blocks unknown product keys rather than silently assigning authority", async () => {
    localStorage.setItem("hearthland.mystery.v1", JSON.stringify({ id: "unknown" }));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan.state).toBe("blocked");
    expect(plan.errors[0]).toContain("no authoritative owner");
  });

  it("assigns map settings to settings without a competing property owner", async () => {
    localStorage.setItem("hearthland.land.map-settings.v1", JSON.stringify({ provider: "usgs" }));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan.state).toBe("ready");
    expect(plan.items[0].authoritativeOwner).toBe("settings");
  });

  it("assigns policy, weather, livestock, and accounting sources to one owner each", async () => {
    localStorage.setItem("hearthland.authorization.v1", JSON.stringify({ id: "policy" }));
    localStorage.setItem("hearthland.weather.history.v1", JSON.stringify([{ id: "weather-1" }]));
    localStorage.setItem("homestead.livestock.animals.full", JSON.stringify([{ id: "animal-1" }]));
    localStorage.setItem("hearthland.poultry.animals.v1", JSON.stringify([{ id: "legacy-bird-1" }]));
    localStorage.setItem("hearthland.accounting-packages.v1", JSON.stringify([{ id: "package-1" }]));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan.state).toBe("ready");
    expect(Object.fromEntries(plan.items.map(item => [item.storageKey, item.authoritativeOwner]))).toEqual({
      "hearthland.accounting-packages.v1": "accounting",
      "hearthland.authorization.v1": "identity",
      "hearthland.weather.history.v1": "weather",
      "homestead.livestock.animals.full": "livestock",
      "hearthland.poultry.animals.v1": "livestock",
    });
  });

  it("migrates onboarding settings while excluding caches and migration markers", async () => {
    localStorage.setItem("homestead.onboarding.location.v1", JSON.stringify({ city: "Madison", state: "WI" }));
    localStorage.setItem("homestead.onboarding.progress.v1", JSON.stringify({ version: 1, completed: [true, false, false], currentStep: 1 }));
    localStorage.setItem("hearthland.weather.forecast.v1", JSON.stringify({ provider: "open_meteo", fetchedAt: "2026-01-01T00:00:00Z" }));
    localStorage.setItem("homestead.onboarding.migration.v1", "complete");
    localStorage.setItem("homestead.walkthrough.v1", JSON.stringify({ version: 1, completedReleaseIds: ["2026-08-create-and-feedback"] }));

    const plan = await planBrowserMigration(localStorage, "farm:home");

    expect(plan.state).toBe("ready");
    expect(Object.fromEntries(plan.items.map(item => [item.storageKey, item.authoritativeOwner]))).toEqual({
      "homestead.onboarding.location.v1": "settings",
      "homestead.onboarding.progress.v1": "settings",
    });
  });
  it("blocks primitive array entries before any import request", async () => {
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1" }, "broken"]));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan.state).toBe("blocked");
    expect(plan.errors[0]).toContain("non-record");
  });

  it("ignores browser caches and demo-only storage", async () => {
    localStorage.setItem("hearthland.weather.cache.v1", JSON.stringify({ stale: true }));
    localStorage.setItem("homestead.demo.preview.v1.dataset", JSON.stringify({ records: {} }));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    expect(plan).toMatchObject({ state: "ready", items: [], errors: [] });
  });

  it("skips unchanged retired sources and blocks changed retired bytes", async () => {
    const raw = JSON.stringify([{ id: "task-1" }]);
    localStorage.setItem("homestead.chores.v1", raw);
    const first = await planBrowserMigration(localStorage, "farm:home");
    localStorage.setItem(RETIRED_BROWSER_SOURCES_KEY, JSON.stringify({ "homestead.chores.v1": first.items[0].contentHash }));
    await expect(planBrowserMigration(localStorage, "farm:home")).resolves.toMatchObject({ state: "ready", items: [] });
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1", changed: true }]));
    await expect(planBrowserMigration(localStorage, "farm:home")).resolves.toMatchObject({ state: "blocked", items: [] });
  });

  it("sends one plan-level import request with the current session", async () => {
    sessionStorage.setItem("hearthland.auth.token.v1", "session-token");
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1" }]));
    const plan = await planBrowserMigration(localStorage, "farm:home");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ runId: plan.runId, imported: 1, skipped: 0 }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await expect(executeBrowserMigration(plan)).resolves.toMatchObject({ imported: 1, skipped: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/data/migrations/browser");
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe("Bearer session-token");
  });
});
