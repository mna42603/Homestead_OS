// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
const authority = vi.hoisted(() => {
  const documents = new Map<string, object>();
  return { documents, runtime: {
    state: "authoritative",
    readDocument: (_owner: string, key: string) => documents.get(key) ?? null,
    writeDocument: (_owner: string, key: string, _type: string, value: object) => { documents.set(key, structuredClone(value)); return true; },
    readSourceCollection: () => [],
    writeSourceCollection: vi.fn(() => true),
  } };
});
vi.mock("./dataPlatformRuntime", () => ({ productionDataPlatform: authority.runtime }));
import { loadLivestockHealth } from "./livestockHealth";
import { livestockProductionPermission, productionPurposeEnabled } from "./livestockProduction";
import { livestockStorage } from "./livestockStorage";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";

const owner = { id: "qa-owner", username: "qa", display_name: "QA Owner", role: "owner" as const, active: true, permissions: { "*": "manage" as const }, birth_date: null, sex: null, color: "#345678", created_at: "2026-09-15", updated_at: "2026-09-15" };
afterEach(() => { authority.documents.clear(); localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); });

it("does not fork livestock records into browser storage when installed authority rejects a write", () => {
  authority.runtime.writeSourceCollection.mockImplementationOnce(() => { throw new Error("Installed storage is blocked"); });
  expect(() => livestockStorage.setItem("homestead.livestock.groups.v1", "[]")).toThrow("Installed storage is blocked");
  expect(localStorage.getItem("homestead.livestock.groups.v1")).toBeNull();
});

it("health and production permission checks use installed policy without creating a competing browser policy", () => {
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
  expect(loadLivestockHealth(owner)).toEqual([]);
  expect(livestockProductionPermission(owner, "manage", livestockStorage)).toBe(true);
  expect(authority.documents.has("hearthland.authorization.v1")).toBe(true);
  expect(localStorage.getItem("hearthland.authorization.v1")).toBeNull();
  expect(localStorage.getItem("hearthland.identity.v1")).toBeNull();
});

it("production recording sees purposes enabled in installed settings", () => {
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
  initializeSettingsAuthority();
  updateSettingsConfiguration({ capabilities: { "capability.production-purposes": { enabled: true, value: ["eggs", "meat"] } } });
  expect(productionPurposeEnabled("eggs", livestockStorage)).toBe(true);
  expect(localStorage.getItem("hearthland.settings.v1")).toBeNull();
});
