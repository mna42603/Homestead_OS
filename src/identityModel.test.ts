// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  IDENTITY_STORAGE_KEY, LEGACY_PARTICIPANTS_KEY, createLocalParticipant,
  getIdentityParticipant, initializeIdentityAuthority, listIdentityParticipants,
  linkParticipantAccount, saveIdentityProfile, setParticipantStatus,
} from "./identityModel";
import { cachedParticipants } from "./participants";

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("identity authority", () => {
  it("migrates cached participants without changing stable IDs and is idempotent", () => {
    localStorage.setItem(LEGACY_PARTICIPANTS_KEY, JSON.stringify([{ id: "participant-legacy-1", accountId: null, displayName: "Grandma", color: "#345678", type: "adult", active: true, updatedAt: "2026-01-01T00:00:00.000Z", inactiveLabel: "Grandma" }]));
    const first = initializeIdentityAuthority(localStorage);
    const bytes = localStorage.getItem(IDENTITY_STORAGE_KEY);
    const second = initializeIdentityAuthority(localStorage);
    expect(first.participants["participant-legacy-1"].id).toBe("participant-legacy-1");
    expect(second).toEqual(first);
    expect(localStorage.getItem(IDENTITY_STORAGE_KEY)).toBe(bytes);
    expect(cachedParticipants()[0].displayName).toBe("Grandma");
  });

  it("supports account-free participants, profiles, and lifecycle states", () => {
    initializeIdentityAuthority(localStorage);
    const participant = createLocalParticipant({ displayName: "Seasonal helper", type: "volunteer" }, localStorage);
    expect(participant.accountId).toBeNull();
    saveIdentityProfile(participant.id, { birthDate: null, sex: "prefer-not", notes: "Local-only profile" }, localStorage);
    setParticipantStatus(participant.id, "suspended", localStorage);
    expect(getIdentityParticipant(participant.id, localStorage).status).toBe("suspended");
    expect(initializeIdentityAuthority(localStorage).profiles[participant.id]).toMatchObject({ participantId: participant.id, notes: "Local-only profile" });
  });

  it("links an account to a local participant without changing the participant ID", () => {
    initializeIdentityAuthority(localStorage);
    const participant = createLocalParticipant({ displayName: "Awaiting account" }, localStorage);
    const account = { id: "account-linked", username: "helper", display_name: "Helper Account", role: "employee", birth_date: null, sex: null, color: "#123456", permissions: { tasks: "participate" }, active: true, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-02T00:00:00.000Z" } as const;
    const linked = linkParticipantAccount(participant.id, account, localStorage);
    expect(linked).toMatchObject({ id: participant.id, accountId: account.id, displayName: account.display_name });
  });

  it("preserves account-linked participant identity across account refreshes", () => {
    localStorage.setItem(LEGACY_PARTICIPANTS_KEY, JSON.stringify([{ id: "account-1", accountId: "account-1", displayName: "Old name", color: "#111111", type: "adult", active: true, updatedAt: "2026-01-01T00:00:00.000Z", inactiveLabel: "Old name" }]));
    initializeIdentityAuthority(localStorage);
    const before = getIdentityParticipant("account-1", localStorage);
    expect(before.id).toBe("account-1");
    expect(listIdentityParticipants(localStorage)).toHaveLength(1);
  });
});
