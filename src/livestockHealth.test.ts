// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import {
  createLocalParticipant,
  initializeIdentityAuthority,
  linkParticipantAccount,
} from "./identityModel";
import { createMembership } from "./membershipModel";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { createLivestockGroup, currentGroupCount, loadCountAdjustments } from "./livestockGroups";
import {
  LivestockHealthPermissionError,
  loadLivestockHealth,
  medicationLifecycle,
  migrateLegacyLivestockHealth,
  recordLivestockHealth,
  withdrawalWindows,
  type MedicationCourse,
} from "./livestockHealth";
import { listTasks } from "./taskRepository";

const owner = {
  id: "account-owner", username: "owner", display_name: "Owner", role: "owner" as const,
  birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" as const },
  active: true, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z",
};
const veterinarian = {
  id: "account-vet", username: "vet", display_name: "Farm Vet", role: "employee" as const,
  birth_date: null, sex: null, color: "#456789", permissions: { livestock: "participate" as const },
  active: true, created_at: "2026-01-02T00:00:00.000Z", updated_at: "2026-01-02T00:00:00.000Z",
};
const worker = { ...veterinarian, id: "account-worker", username: "worker", display_name: "Worker" };
const animal: AnimalIdentity = {
  schemaVersion: 1, trackingMode: "individual", id: "animal-doe", name: "Dolly",
  speciesId: "goats", breedId: null, purposeIds: ["milk"], tag: "GT-1", age: "3 years",
  sex: "Female", location: "North barn", weight: "120 lb", status: "Healthy",
};
const medication: MedicationCourse = {
  name: "Example medication", dosage: "5 mL", route: "oral", frequency: "daily",
  startDate: "2026-07-18", endDate: "2026-07-20", lastDoseDate: "2026-07-20",
  withdrawalDays: { meat: 14, milk: 7, eggs: 0 },
};
const base = {
  operationId: "health-operation-1",
  kind: "medication" as const,
  target: { type: "animal" as const, ids: ["animal-doe"] as [string] },
  occurredAt: "2026-07-20T12:00:00.000Z",
  symptoms: "Reduced appetite",
  diagnosis: "Clinical diagnosis",
  details: "Treatment administered after examination.",
  medication,
  followUps: [{
    id: "follow-up-1", title: "Recheck Dolly", dueDate: "2026-07-23", time: "08:00",
    reminderMinutes: 60, assigneeIds: [], outputType: "actionable" as const,
  }],
  isolationLocation: "",
  veterinarian: "Farm Vet",
  mortality: null,
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  initializeContextAuthority(localStorage);
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
  initializeIdentityAuthority(localStorage);
  saveAnimalRecords([animal], localStorage);
});

describe("unified livestock health", () => {
  it("records an individual treatment once and generates one deterministic shared follow-up", () => {
    const first = recordLivestockHealth(base, owner, localStorage);
    const replayed = recordLivestockHealth({ ...base, details: "Ignored replay" }, owner, localStorage);

    expect(first).toMatchObject({ replayed: false, syncResults: [{ ok: true }] });
    expect(replayed).toMatchObject({ replayed: true, syncResults: [] });
    expect(loadLivestockHealth(owner, localStorage)).toHaveLength(1);
    expect(listTasks({}).filter((task) => task.sourceRecordId === first.record.id)).toHaveLength(1);
  });

  it("derives medication and product withdrawal lifecycle deterministically", () => {
    expect(withdrawalWindows(medication, "2026-07-25")).toEqual([
      { product: "meat", days: 14, clearAt: "2026-08-03", active: true },
      { product: "milk", days: 7, clearAt: "2026-07-27", active: true },
      { product: "eggs", days: 0, clearAt: "2026-07-20", active: false },
    ]);
    expect(medicationLifecycle(medication, "2026-07-20")).toBe("administering");
    expect(medicationLifecycle(medication, "2026-07-25")).toBe("withdrawal");
    expect(medicationLifecycle(medication, "2026-08-03")).toBe("cleared");
  });

  it("balances group mortality with the immutable count ledger and preserves history", () => {
    createLivestockGroup({
      name: "Doe herd", groupType: "herd",
      composition: [{ speciesId: "goats", breedId: null, count: 3 }],
      sexDistribution: { female: 3, male: 0, unknown: 0 },
      ageRange: { minimum: 2, maximum: 5, unit: "years" }, hatchRange: null,
      purposeIds: ["milk"], status: "active", source: "Opening inventory",
      location: "North", careRoutines: [],
    }, { operationId: "open-herd", groupId: "herd-does" }, localStorage);
    recordLivestockHealth({
      ...base,
      operationId: "mortality-1",
      kind: "mortality",
      target: { type: "group", ids: ["herd-does"] },
      details: "One loss documented.",
      medication: null,
      followUps: [],
      mortality: { quantity: 1, speciesId: "goats", breedId: null, cause: "Veterinary review pending" },
    }, owner, localStorage, { synchronize: false });
    saveAnimalRecords([], localStorage);

    expect(currentGroupCount("herd-does", loadCountAdjustments(localStorage))).toBe(2);
    expect(loadLivestockHealth(owner, localStorage)).toHaveLength(1);
  });

  it("allows scoped veterinarians and denies unrelated workers by default", () => {
    const participant = createLocalParticipant({ displayName: "Farm Vet", type: "employee" }, localStorage);
    linkParticipantAccount(participant.id, veterinarian, localStorage);
    createMembership({ participantId: participant.id, roles: ["veterinarian"], actorId: owner.id }, localStorage);
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(veterinarian));

    recordLivestockHealth({ ...base, operationId: "vet-treatment" }, veterinarian, localStorage, { synchronize: false });
    expect(loadLivestockHealth(veterinarian, localStorage)).toHaveLength(1);
    expect(() => loadLivestockHealth(worker, localStorage)).toThrow(LivestockHealthPermissionError);
  });

  it("migrates legacy free-text health history once without deleting its source", () => {
    const source = JSON.stringify([{ id: "legacy-1", animalId: animal.id, kind: "Health", date: "2025-05-01", detail: "Legacy clinical note" }]);
    localStorage.setItem("homestead.livestock.history.v1", source);

    expect(migrateLegacyLivestockHealth(owner, localStorage)).toEqual({ migrated: 1, sourcePreserved: true });
    expect(migrateLegacyLivestockHealth(owner, localStorage)).toEqual({ migrated: 0, sourcePreserved: true });
    expect(loadLivestockHealth(owner, localStorage)).toEqual([
      expect.objectContaining({ operationId: "legacy-health:legacy-1", details: "Legacy clinical note", privacy: "sensitive-health" }),
    ]);
    expect(localStorage.getItem("homestead.livestock.history.v1")).toBe(source);
  });
});
