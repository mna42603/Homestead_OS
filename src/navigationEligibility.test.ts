// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { navigationEligibility } from "./navigationEligibility";

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

const account = { id: "owner-1", username: "owner", display_name: "Owner", role: "owner" as const, birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" as const }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };
const restricted = { id: "worker-1", username: "worker", display_name: "Worker", role: "employee" as const, birth_date: null, sex: null, color: "#345678", permissions: {}, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };

describe("navigation eligibility", () => {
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
});
