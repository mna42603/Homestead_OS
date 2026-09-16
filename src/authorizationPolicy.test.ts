// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { activeFarmContextId } from "./contextModel";
import { checkPolicy, grantPolicy, initializePolicyAuthority, listPolicyGrants, policyPermissionFor, revokePolicy } from "./authorizationPolicy";

const owner = { id: "account-owner", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" }, active: true, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" };
const worker = { id: "account-worker", username: "worker", display_name: "Worker", role: "employee", permissions: {}, active: true };
afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("authorization policy authority", () => {
  it("reads installed limited permissions without queuing an unauthorized identity write", () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
    initializePolicyAuthority(localStorage);
    const before = localStorage.getItem("hearthland.authorization.v1");
    const limited = { ...worker, permissions: { tasks: "participate" } };
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(limited));
    const priorState = productionDataPlatform.state;
    productionDataPlatform.state = "authoritative";
    const write = vi.spyOn(productionDataPlatform, "writeDocument");
    try {
      expect(checkPolicy({ subjectId: worker.id, action: "participate", moduleId: "tasks" }).allowed).toBe(true);
      expect(checkPolicy({ subjectId: worker.id, action: "manage", moduleId: "setup" }).allowed).toBe(false);
      expect(write).not.toHaveBeenCalled();
      expect(localStorage.getItem("hearthland.authorization.v1")).toBe(before);
    } finally { write.mockRestore(); productionDataPlatform.state = priorState; }
  });
  it("migrates legacy account permissions and denies unknown subjects by default", () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
    const document = initializePolicyAuthority(localStorage);
    expect(document.grants).not.toEqual({});
    expect(policyPermissionFor(owner, "tasks", localStorage)).toBe("manage");
    expect(checkPolicy({ subjectId: worker.id, action: "view", moduleId: "tasks" }, localStorage).allowed).toBe(false);
  });

  it("supports scoped grants, audit history, and revocation", () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
    initializePolicyAuthority(localStorage);
    const grant = grantPolicy({ actorId: owner.id, subjectId: worker.id, level: "participate", scope: { farmContextId: activeFarmContextId(localStorage), moduleId: "garden", recordType: "growing-area" }, reason: "Assigned garden work" }, localStorage);
    expect(checkPolicy({ subjectId: worker.id, action: "create", moduleId: "garden", recordType: "growing-area" }, localStorage).allowed).toBe(true);
    expect(checkPolicy({ subjectId: worker.id, action: "create", moduleId: "property", recordType: "asset" }, localStorage).allowed).toBe(false);
    revokePolicy(grant.id, owner.id, "Access ended", localStorage);
    expect(checkPolicy({ subjectId: worker.id, action: "create", moduleId: "garden", recordType: "growing-area" }, localStorage).allowed).toBe(false);
    expect(initializePolicyAuthority(localStorage).audit).toHaveLength(3);
  });

  it("rejects policy mutations from non-managers", () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(worker));
    initializePolicyAuthority(localStorage);
    expect(() => grantPolicy({ actorId: worker.id, subjectId: worker.id, level: "view", scope: { moduleId: "tasks" }, reason: "nope" }, localStorage)).toThrow(/owner or adult/);
    expect(listPolicyGrants(localStorage)).toHaveLength(0);
  });
});
