// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { grantPolicy } from "./authorizationPolicy";
import { createLocalParticipant } from "./identityModel";
import { canAccessHomeschool, createLearnerProfile, initializeHomeschoolProfiles, loadHomeschoolProfiles, saveHouseholdEducationProfile, setLearnerProfileState, updateLearnerProfile, visibleHomeschoolProfiles } from "./homeschoolProfiles";

const ownerAccount = { id: "account-owner", username: "owner", display_name: "Owner", role: "owner", permissions: { "*": "manage" }, active: true };
afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("Homeschool profile authority", () => {
  it("keeps versioned local loading idempotent and preserves stable participant-linked IDs", () => {
    const first = initializeHomeschoolProfiles(localStorage), saved = localStorage.getItem("hearthland.homeschool.profiles.v1");
    const second = initializeHomeschoolProfiles(localStorage);
    expect(second).toEqual(first);
    expect(localStorage.getItem("hearthland.homeschool.profiles.v1")).toBe(saved);
    const owner = createLocalParticipant({ displayName: "Casey Owner", type: "owner" }, localStorage);
    const learner = createLocalParticipant({ displayName: "Robin Learner", type: "dependent" }, localStorage);
    const household = saveHouseholdEducationProfile({ actor: { id: owner.id }, goals: "Read every day", preferences: "Short focused lessons" }, localStorage);
    const profile = createLearnerProfile({ actor: { id: owner.id }, participantId: learner.id, gradeReference: "5", subjectLevels: { Math: "developing" }, interests: ["Birds", "Birds"], accommodations: "Quiet workspace", independence: "Check in after each lesson", scheduleConstraints: "Mornings" }, localStorage);
    expect(household.id).toMatch(/^education-profile:/);
    expect(profile.participantId).toBe(learner.id);
    expect(profile.interests).toEqual(["Birds"]);
    expect(loadHomeschoolProfiles(localStorage).learners[profile.id].participantId).toBe(learner.id);
  });

  it("lets adults manage, restricts learners to their own view, and records sensitive changes", () => {
    const owner = createLocalParticipant({ displayName: "Casey Owner", type: "owner" }, localStorage);
    const learner = createLocalParticipant({ displayName: "Robin Learner", type: "dependent" }, localStorage);
    const other = createLocalParticipant({ displayName: "Avery Learner", type: "dependent" }, localStorage);
    const profile = createLearnerProfile({ actor: { id: owner.id }, participantId: learner.id }, localStorage);
    createLearnerProfile({ actor: { id: owner.id }, participantId: other.id }, localStorage);
    expect(visibleHomeschoolProfiles({ id: learner.id }, localStorage).learners.map(item => item.id)).toEqual([profile.id]);
    expect(canAccessHomeschool({ id: learner.id }, "update", profile, localStorage)).toBe(false);
    expect(() => updateLearnerProfile({ actor: { id: learner.id }, learnerProfileId: profile.id, interests: ["Writing"] }, localStorage)).toThrow(/permissions/);
    updateLearnerProfile({ actor: { id: owner.id }, learnerProfileId: profile.id, interests: ["Writing"] }, localStorage);
    setLearnerProfileState({ actor: { id: owner.id }, learnerProfileId: profile.id, state: "graduated" }, localStorage);
    const stored = loadHomeschoolProfiles(localStorage);
    expect(stored.learners[profile.id].state).toBe("graduated");
    expect(stored.audit.map(entry => entry.action)).toContain("learner-state-updated");
  });

  it("requires a scoped policy grant for an authorized helper", () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(ownerAccount));
    const owner = createLocalParticipant({ displayName: "Casey Owner", type: "owner" }, localStorage);
    const learner = createLocalParticipant({ displayName: "Robin Learner", type: "dependent" }, localStorage);
    const profile = createLearnerProfile({ actor: { id: owner.id }, participantId: learner.id }, localStorage);
    expect(canAccessHomeschool({ id: "helper-account", role: "authorized-helper" }, "view", profile, localStorage)).toBe(false);
    grantPolicy({ actorId: ownerAccount.id, subjectId: "helper-account", level: "view", scope: { moduleId: "homeschool", recordType: "learner-profile", recordId: profile.id }, reason: "Education helper access" }, localStorage);
    expect(canAccessHomeschool({ id: "helper-account", role: "authorized-helper" }, "view", profile, localStorage)).toBe(true);
    expect(canAccessHomeschool({ id: "helper-account", role: "authorized-helper" }, "update", profile, localStorage)).toBe(false);
  });
});