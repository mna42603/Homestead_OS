// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { SETTINGS_STORAGE_KEY, initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { canCreateForCapability, navigationEligibility } from "./navigationEligibility";

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

const owner = { id: "owner-1", username: "owner", display_name: "Owner", role: "owner" as const, birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" as const }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };

describe("Settings epic acceptance gate", () => {
  it("preserves cross-module records through disable and reenable cycles", () => {
    const records = {
      "hearthland.garden.records.v1": JSON.stringify({ schemaVersion: 2, plans: [{ id: "plan-1", status: "completed" }] }),
      "homestead.livestock.animals.full": JSON.stringify([{ id: "animal-1", name: "Dolly", history: [{ id: "health-1" }] }]),
      "hearthland.assets.v1": JSON.stringify([{ id: "asset-1", lifecycleStatus: "retired" }]),
      "hearthland.homeschool.learners.v1": JSON.stringify([{ id: "learner-1", archived: true }]),
      "hearthland.tasks.v2": JSON.stringify([{ id: "task-1", done: true, archived: false }]),
      "hearthland.calendar.events.v2": JSON.stringify([{ id: "event-1", archived: false }]),
    };
    Object.entries(records).forEach(([key, value]) => localStorage.setItem(key, value));
    initializeSettingsAuthority(localStorage);

    updateSettingsConfiguration({ modules: { "module.garden": false, "module.livestock": false, "module.property": false, "module.homeschool": false } }, localStorage, owner);
    expect(canCreateForCapability("capability.growing-areas", owner, localStorage)).toBe(false);
    expect(canCreateForCapability("capability.livestock-records", owner, localStorage)).toBe(false);
    expect(canCreateForCapability("capability.property-assets", owner, localStorage)).toBe(false);
    Object.entries(records).forEach(([key, value]) => expect(localStorage.getItem(key)).toBe(value));

    updateSettingsConfiguration({ modules: { "module.garden": true, "module.livestock": true, "module.property": true, "module.homeschool": true } }, localStorage, owner);
    expect(canCreateForCapability("capability.growing-areas", owner, localStorage)).toBe(true);
    Object.entries(records).forEach(([key, value]) => expect(localStorage.getItem(key)).toBe(value));
  });

  it("is idempotent across migration, reload, viewport, and repeated configuration", () => {
    localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify({ interests: ["garden", "livestock"] }));
    const first = initializeSettingsAuthority(localStorage);
    const firstBytes = localStorage.getItem(SETTINGS_STORAGE_KEY);
    const firstNavigation = navigationEligibility(owner, localStorage, "desktop");
    expect(initializeSettingsAuthority(localStorage)).toEqual(first);
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBe(firstBytes);

    updateSettingsConfiguration({ modules: { "module.garden": true } }, localStorage, owner);
    updateSettingsConfiguration({ modules: { "module.garden": true } }, localStorage, owner);
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBe(firstBytes);
    for (const client of ["responsive", "mobile", "native"] as const) {
      expect(navigationEligibility(owner, localStorage, client)).toEqual(firstNavigation);
    }
  });
});
