// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { canCreateForCapability, canonicalNavigationRoute, navigationEligibility, navigationEligibilityForRoute, type NavigationClient } from "./navigationEligibility";

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

const account = { id: "owner-1", username: "owner", display_name: "Owner", role: "owner" as const, birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" as const }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };
const restricted = { id: "worker-1", username: "worker", display_name: "Worker", role: "employee" as const, birth_date: null, sex: null, color: "#345678", permissions: {}, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };

describe("navigation eligibility", () => {
  it("keeps self-service accounts reachable without granting setup access", () => {
    initializeSettingsAuthority(localStorage);
    expect(navigationEligibilityForRoute("setup/users", restricted, localStorage)?.allowed).toBe(true);
    for (const route of ["setup/profile", "setup/backup", "setup/network"]) {
      expect(navigationEligibilityForRoute(route, restricted, localStorage)).toMatchObject({ allowed: false, reason: "unauthorized" });
    }
  });
  it("uses one registry decision for enabled modules and permissions", () => {
    initializeSettingsAuthority(localStorage);
    expect(navigationEligibility(account, localStorage).find((item) => item.moduleId === "module.garden")?.allowed).toBe(true);
    expect(navigationEligibility(restricted, localStorage).find((item) => item.moduleId === "module.garden")?.allowed).toBe(false);
  });

  it("removes disabled modules and retains an explanatory reason", () => {
    initializeSettingsAuthority(localStorage);
    updateSettingsConfiguration({ modules: { "module.garden": false } }, localStorage);
    const garden = navigationEligibility(account, localStorage).find((item) => item.moduleId === "module.garden")!;
    expect(garden.allowed).toBe(false);
    expect(garden.reason).toBe("disabled");
  });

  it("uses the same registry for desktop, responsive, mobile, and native clients", () => {
    initializeSettingsAuthority(localStorage);
    const clients: NavigationClient[] = ["desktop", "responsive", "mobile", "native"];
    const snapshots = clients.map((client) => navigationEligibility(account, localStorage, client).map(({ moduleId, route, allowed, reason }) => ({ moduleId, route, allowed, reason })));
    expect(snapshots.every((snapshot) => JSON.stringify(snapshot) === JSON.stringify(snapshots[0]))).toBe(true);
    expect(snapshots[0].map((item) => item.moduleId)).toEqual(expect.arrayContaining(["module.shell", "module.setup", "module.tasks", "module.calendar", "module.livestock", "module.garden", "module.property", "module.weather"]));
  });

  it("resolves deep-link aliases without colliding with placeholder modules", () => {
    initializeSettingsAuthority(localStorage);
    updateSettingsConfiguration({ modules: { "module.business": true }, capabilities: { "capability.business-records": { enabled: true, value: true } } }, localStorage);
    expect(navigationEligibilityForRoute("property", account, localStorage)?.moduleId).toBe("module.property");
    expect(["garden/settings", "livestock/settings", "property/settings", "garden/settings/methods", "livestock/settings/species"].map(canonicalNavigationRoute)).toEqual(["garden/settings", "livestock/settings", "property/settings", "garden/settings/methods", "livestock/settings/species"]);
    expect(["animal-profile", "sales-ad"].map(canonicalNavigationRoute)).toEqual(["animal-profile", "sales-ad"]);
    expect(navigationEligibilityForRoute("animal-profile", account, localStorage)?.moduleId).toBe("module.livestock");
    expect(navigationEligibilityForRoute("garden/settings", account, localStorage)?.moduleId).toBe("module.garden");
    expect(navigationEligibilityForRoute("garden/settings/methods", account, localStorage)?.moduleId).toBe("module.garden");
    expect(navigationEligibilityForRoute("sales-ad", account, localStorage)?.moduleId).toBe("module.livestock");
    expect(["poultry", "poultry-dashboard", "flocks"].map(canonicalNavigationRoute)).toEqual(["livestock", "livestock", "livestock"]);
    expect(["setup/land", "setup/weather", "setup/users", "setup/backup", "setup/network"].map(canonicalNavigationRoute)).toEqual(["setup/land", "setup/weather", "setup/users", "setup/backup", "setup/network"]);
    expect(canonicalNavigationRoute("setup/not-a-section")).toBe("setup/profile");
    expect(canonicalNavigationRoute("garden/settings/not-a-section")).toBe("garden/settings");
    expect(navigationEligibilityForRoute("setup/backup", account, localStorage)?.moduleId).toBe("module.setup");
    expect(navigationEligibilityForRoute("poultry", account, localStorage)?.moduleId).toBe("module.livestock");
    expect(navigationEligibilityForRoute("weather-history", account, localStorage)?.moduleId).toBe("module.weather");
    expect(navigationEligibility(account, localStorage).find((item) => item.moduleId === "module.business")).toMatchObject({ allowed: false, reason: "unsupported" });
  });

  it("exposes the real Homeschool route only when its opt-in module and capability are enabled", () => {
    initializeSettingsAuthority(localStorage);
    expect(navigationEligibility(account, localStorage).find((item) => item.moduleId === "module.homeschool")).toMatchObject({ allowed: false, reason: "disabled" });
    updateSettingsConfiguration({ modules: { "module.homeschool": true }, capabilities: { "capability.homeschool-planning": { enabled: true, value: true } } }, localStorage);
    expect(navigationEligibilityForRoute("homeschool", account, localStorage)).toMatchObject({ allowed: true, route: "homeschool" });
  });

  it("combines module, capability, and participant checks for navigation and creation", () => {
    initializeSettingsAuthority(localStorage);
    updateSettingsConfiguration({ capabilities: { "capability.growing-areas": { enabled: false, value: true } } }, localStorage);
    expect(navigationEligibility(account, localStorage).find((item) => item.moduleId === "module.garden")).toMatchObject({ allowed: false, reason: "disabled" });
    expect(canCreateForCapability("capability.growing-areas", account, localStorage)).toBe(false);
    expect(navigationEligibilityForRoute("setup/profile", restricted, localStorage)).toMatchObject({ allowed: false, reason: "unauthorized" });
    expect(navigationEligibilityForRoute("garden/settings", account, localStorage)).toMatchObject({ allowed: false, reason: "disabled" });
  });
});

