// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { getCapabilityState, getSetupReadiness, initializeSettingsAuthority, SETTINGS_STORAGE_KEY, updateSetupReadiness } from "./settingsRegistry";
import { loadSettingsWorkflow, saveSettingsWorkflow, validateSettingsWorkflow } from "./settingsWorkflow";
import { SettingsAuthorizationError } from "./settingsAuthorization";

afterEach(() => localStorage.clear());

describe("settings configuration workflow", () => {
  it("persists module, species, environment, and preference choices through the authority", () => {
    initializeSettingsAuthority(localStorage);
    const draft = loadSettingsWorkflow(localStorage);
    draft.modules["module.business"] = true;
    draft.capabilities["capability.enabled-species"].value = ["chickens", "goats"];
    draft.capabilities["capability.growing-environments"].value = ["outdoor-beds", "greenhouse"];
    draft.capabilities["capability.operational-preferences"].value = ["household-visible-work", "seasonal-planning"];
    saveSettingsWorkflow(draft, localStorage);
    const reloaded = loadSettingsWorkflow(localStorage);
    expect(reloaded.modules["module.business"]).toBe(true);
    expect(reloaded.capabilities["capability.enabled-species"].value).toEqual(["chickens", "goats"]);
    expect(reloaded.capabilities["capability.growing-environments"].value).toEqual(["outdoor-beds", "greenhouse"]);
    expect(getCapabilityState("capability.operational-preferences", localStorage).value).toEqual(["household-visible-work", "seasonal-planning"]);
  });

  it("returns structured warnings while preserving records when optional workflows are disabled", () => {
    initializeSettingsAuthority(localStorage);
    const draft = loadSettingsWorkflow(localStorage);
    draft.modules["module.livestock"] = false;
    const issues = validateSettingsWorkflow(draft);
    expect(issues.some((item) => item.severity === "warning" && item.path.includes("livestock"))).toBe(true);
    expect(() => saveSettingsWorkflow(draft, localStorage)).not.toThrow();
  });

  it("blocks invalid frost order and incompatible heating", () => {
    initializeSettingsAuthority(localStorage);
    const draft = loadSettingsWorkflow(localStorage);
    draft.capabilities["capability.last-spring-frost"].value = "2026-05-01";
    draft.capabilities["capability.first-fall-frost"].value = "2026-04-01";
    draft.capabilities["capability.garden-heating"] = { enabled: true, value: true };
    expect(validateSettingsWorkflow(draft).filter((item) => item.severity === "error").map((item) => item.path)).toEqual(expect.arrayContaining(["capabilities.first-fall-frost", "capabilities.garden-heating"]));
    expect(() => saveSettingsWorkflow(draft, localStorage)).toThrow(/must occur after/);
  });

  it("rejects settings changes from a participant without manage permission", () => {
    const draft = loadSettingsWorkflow(localStorage);
    const restricted = { id: "worker-1", username: "worker", display_name: "Worker", role: "employee" as const, birth_date: null, sex: null, color: "#345678", permissions: { setup: "view" as const }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };
    draft.modules["module.garden"] = false;
    expect(() => saveSettingsWorkflow(draft, localStorage, restricted)).toThrow(SettingsAuthorizationError);
    expect(loadSettingsWorkflow(localStorage).modules["module.garden"]).toBe(true);
  });
  it("migrates older settings documents without readiness and persists deferment through the shared authority", () => {
    const current = initializeSettingsAuthority(localStorage);
    const legacy = { ...current } as Record<string, unknown>;
    delete legacy.readiness;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(legacy));
    expect(initializeSettingsAuthority(localStorage).readiness).toEqual({});
    updateSetupReadiness("module-settings:garden:configuration", "deferred");
    expect(getSetupReadiness("module-settings:garden:configuration")).toMatchObject({ status: "deferred" });
    expect(initializeSettingsAuthority(localStorage).readiness["module-settings:garden:configuration"]?.status).toBe("deferred");
  });
});
