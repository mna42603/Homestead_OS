// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { checkPolicy } from "./authorizationPolicy";
import { activeFarmContextId, initializeContextAuthority } from "./contextModel";
import { LEGACY_PARTICIPANTS_KEY, listIdentityParticipants } from "./identityModel";
import { listMemberships } from "./membershipModel";
import { getModuleState, initializeSettingsAuthority } from "./settingsRegistry";
import { ensureOnboardingIdentity, fullLocationAddress, loadLocationSetup, loadOnboardingProgress, migrateLegacyOnboardingConfiguration, LOCATION_KEY, ONBOARDING_PROGRESS_KEY, ONBOARDING_STEPS, saveLocationSetup, type LocationSetup, type OnboardingProgress } from "./onboardingFlow";

const progress: OnboardingProgress = { version: 1, completed: [false, false, false], currentStep: 0 };

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("onboarding progress", () => {
  it("resumes at the first incomplete step even after an interrupted stale route write", () => {
    localStorage.setItem(ONBOARDING_PROGRESS_KEY, JSON.stringify({ version: 1, completed: [true, false, false], currentStep: 2 }));
    expect(loadOnboardingProgress(localStorage)).toMatchObject({ completed: [true, false, false], currentStep: 1 });
  });
});

describe("onboarding location", () => {
  const location = (value: Partial<LocationSetup>): LocationSetup => ({ street: "", city: "", state: "", postalCode: "", acreageChoice: "unknown", acreage: null, ...value });

  it.each([
    ["skip", location({}), ""],
    ["ZIP only", location({ postalCode: "78624" }), ""],
    ["partial address", location({ city: "Fredericksburg", state: "TX", postalCode: "78624" }), ""],
    ["complete address without acreage", location({ street: "100 Cedar Lane", city: "Fredericksburg", state: "TX", postalCode: "78624" }), "100 Cedar Lane, Fredericksburg, TX 78624"],
    ["complete address with acreage", location({ street: "100 Cedar Lane", city: "Fredericksburg", state: "TX", postalCode: "78624", acreageChoice: "known", acreage: 12 }), "100 Cedar Lane, Fredericksburg, TX 78624"],
  ])("persists the %s path without creating map records", (_label, value, address) => {
    saveLocationSetup(value, localStorage);
    expect(loadLocationSetup(localStorage)).toEqual(value);
    expect(fullLocationAddress(value)).toBe(address);
    expect(localStorage.getItem(LOCATION_KEY)).not.toBeNull();
    expect(localStorage.getItem("hearthland.land.features.v1")).toBeNull();
  });
});
describe("three-step onboarding acceptance", () => {
  it("keeps the owner-only path to exactly the named three steps", () => {
    expect(ONBOARDING_STEPS).toEqual(["Farm, logo, and users", "Location and acreage", "Module selection"]);
  });

  it("migrates legacy profile location and modules once without creating detailed module records", () => {
initializeContextAuthority(localStorage);
    localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify({ version: 2, farmContextId: activeFarmContextId(localStorage), name: "Cedar Ridge", address: "100 Cedar Lane, Fredericksburg, TX 78624", postalCode: "78624", propertyAcres: 12, interests: ["garden", "property"], practices: { animals: [], garden: [], property: [] } }));
    initializeSettingsAuthority(localStorage);
    expect(migrateLegacyOnboardingConfiguration(localStorage).migrated).toBe(true);
    expect(migrateLegacyOnboardingConfiguration(localStorage)).toEqual({ migrated: false, conflicts: [] });
    expect(loadLocationSetup(localStorage)).toMatchObject({ street: "100 Cedar Lane", city: "Fredericksburg", state: "TX", postalCode: "78624", acreage: 12 });
    expect(getModuleState("module.garden", localStorage).enabled).toBe(true);
    expect(getModuleState("module.property", localStorage).enabled).toBe(true);
    expect(localStorage.getItem("hearthland.land.features.v1")).toBeNull();
  });
});
describe("onboarding identity authority", () => {
  it("creates account-free participants and deny-by-default memberships exactly once across replay", () => {
    initializeContextAuthority(localStorage);
    const input = { ownerName: "Avery Owner", quickAdds: [{ displayName: "Drew Dependent", category: "dependent" as const }, { displayName: "Wren Worker", category: "worker" as const }], progress };
    const first = ensureOnboardingIdentity(input, localStorage);
    const replay = ensureOnboardingIdentity({ ...input, progress: first.progress }, localStorage);

    expect(replay.owner.id).toBe(first.owner.id);
    expect(listIdentityParticipants(localStorage)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.owner.id, accountId: null, type: "owner" }),
      expect.objectContaining({ accountId: null, displayName: "Drew Dependent", type: "dependent" }),
      expect.objectContaining({ accountId: null, displayName: "Wren Worker", type: "volunteer" }),
    ]));
    expect(listIdentityParticipants(localStorage)).toHaveLength(3);
    expect(listMemberships(localStorage)).toEqual(expect.arrayContaining([
      expect.objectContaining({ participantId: first.owner.id, roles: ["owner"], status: "active" }),
    ]));
    expect(listMemberships(localStorage)).toHaveLength(3);
    expect(checkPolicy({ subjectId: replay.progress.quickAddParticipantIds!["worker:wren worker"], action: "view", moduleId: "tasks" }, localStorage)).toMatchObject({ allowed: false, reason: "denied-by-default" });
  });

  it("reuses a migrated owner participant and creates only its missing membership", () => {
    initializeContextAuthority(localStorage);
    localStorage.setItem(LEGACY_PARTICIPANTS_KEY, JSON.stringify([{ id: "owner-legacy", accountId: null, displayName: "Avery Owner", color: "#345678", type: "owner", active: true, updatedAt: "2026-01-01T00:00:00.000Z", inactiveLabel: "Avery Owner" }]));

    const first = ensureOnboardingIdentity({ ownerName: "Avery Owner", quickAdds: [], progress }, localStorage);
    const replay = ensureOnboardingIdentity({ ownerName: "Avery Owner", quickAdds: [], progress: first.progress }, localStorage);

    expect(first.owner.id).toBe("owner-legacy");
    expect(replay.owner.id).toBe("owner-legacy");
    expect(listIdentityParticipants(localStorage)).toHaveLength(1);
    expect(listMemberships(localStorage)).toEqual([expect.objectContaining({ participantId: "owner-legacy", roles: ["owner"] })]);
  });
});