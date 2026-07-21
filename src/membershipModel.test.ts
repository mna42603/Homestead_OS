// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createLocalParticipant, initializeIdentityAuthority } from "./identityModel";
import { createMembership, listMembershipParticipants, updateMembership } from "./membershipModel";

afterEach(() => localStorage.clear());

describe("membership lifecycle", () => {
  it("creates a local membership, prevents duplicates, and preserves it through deactivation/reactivation", () => {
    initializeIdentityAuthority(localStorage);
    const owner = createLocalParticipant({ displayName: "Owner", type: "owner" }, localStorage);
    const worker = createLocalParticipant({ displayName: "Worker", type: "volunteer" }, localStorage);
    const membership = createMembership({ participantId: worker.id, actorId: owner.id, roles: ["worker"], status: "active" }, localStorage);
    expect(() => createMembership({ participantId: worker.id, actorId: owner.id }, localStorage)).toThrow(/already has/);
    updateMembership(membership.id, { status: "inactive" }, owner.id, localStorage);
    updateMembership(membership.id, { status: "active" }, owner.id, localStorage);
    expect(listMembershipParticipants(localStorage).find((row) => row.membership.id === membership.id)?.membership.status).toBe("active");
  });

  it("requires an active owner or adult manager for membership changes", () => {
    initializeIdentityAuthority(localStorage);
    const owner = createLocalParticipant({ displayName: "Owner", type: "owner" }, localStorage);
    const worker = createLocalParticipant({ displayName: "Worker", type: "volunteer" }, localStorage);
    expect(() => createMembership({ participantId: worker.id, actorId: worker.id }, localStorage)).toThrow(/owner or adult/);
    expect(() => createMembership({ participantId: owner.id, actorId: owner.id }, localStorage)).not.toThrow();
  });
});
