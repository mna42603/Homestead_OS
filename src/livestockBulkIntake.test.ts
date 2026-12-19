import { beforeEach, describe, expect, it } from "vitest";
import { createIndividualAnimal } from "./livestockDomain";
import { createBulkAcquisition, previewBulkIdentifierRange } from "./livestockBulkIntake";
import { currentGroupCount, loadCountAdjustments, loadLivestockGroups } from "./livestockGroups";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem"> { private values = new Map<string, string>(); getItem(key: string) { return this.values.get(key) ?? null; } setItem(key: string, value: string) { this.values.set(key, value); } }
let storage: MemoryStorage;
const input = () => ({ operationId: "acquisition:forty-sheep", groupId: "group:fall-sheep", name: "Fall sheep intake", groupType: "flock" as const, speciesId: "sheep", breedId: null, quantity: 40, sexDistribution: { female: 32, male: 4, unknown: 4 }, ageRange: { minimum: 1, maximum: 3, unit: "years" as const }, purposeIds: ["fiber"], status: "quarantine" as const, location: "Quarantine pen", acquisition: { acquisitionDate: "2026-08-04", origin: "auction" as const, sourceSnapshot: "County sale barn", breedState: "mixed" as const, localBreedDescription: null, birthSummary: "Estimated 2023-2025", identificationStage: "group-managed" as const, tagRange: { prefix: "S-", start: 100, end: 139, suffix: "", padding: 3, color: "Blue", type: "farm-ear-tag" as const, issuingContext: "Hearthland", skippedNumbers: [] }, notes: "Inspect and tag over several sessions." } });

describe("bulk livestock acquisition", () => {
  beforeEach(() => { storage = new MemoryStorage(); });
  it("retains hatch dates and the first care reminder without duplicating acquisition", () => {
    const request = { ...input(), firstCare: { title: "Inspect arrivals", dueDate: "2026-08-05" }, hatchRange: { start: "2026-05-01", end: "2026-05-07" } };
    expect(createBulkAcquisition(request, storage)).toMatchObject({ ok: true, value: { hatchRange: request.hatchRange, careRoutines: [{ title: "Inspect arrivals", dueDate: "2026-08-05", enabled: true, outputType: "actionable" }] } });
    expect(createBulkAcquisition(request, storage)).toMatchObject({ ok: true, replayed: true });
    expect(loadLivestockGroups(storage)[0].careRoutines).toHaveLength(1);
  });
  it("rejects incomplete care and hatch dates before saving the acquisition", () => {
    expect(createBulkAcquisition({ ...input(), firstCare: { title: "Inspect", dueDate: "" } }, storage)).toMatchObject({ ok: false });
    expect(createBulkAcquisition({ ...input(), hatchRange: { start: "2026-05-01", end: "" } }, storage)).toMatchObject({ ok: false });
    expect(loadLivestockGroups(storage)).toHaveLength(0);
  });
  it("records a 40-animal acquisition once without inventing 40 individual rows", () => {
    const first = createBulkAcquisition(input(), storage), replay = createBulkAcquisition(input(), storage);
    expect(first).toMatchObject({ ok: true, replayed: false, value: { id: "group:fall-sheep", bulkAcquisition: { origin: "auction", identificationStage: "group-managed", sourceSnapshot: "County sale barn" } } });
    expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(loadLivestockGroups(storage)).toHaveLength(1);
    expect(currentGroupCount("group:fall-sheep", loadCountAdjustments(storage))).toBe(40);
  });
  it("previews structured tag ranges and flags active same-context conflicts without creating animals", () => {
    const animal = createIndividualAnimal({ id: "animal:existing", name: "Existing ewe", speciesId: "sheep", breedId: null, breedDetail: { kind: "unknown", description: null }, sex: "Unknown", birth: { precision: "unknown", exactDate: null, rangeStart: null, rangeEnd: null }, origin: { kind: "unknown", acquisitionDate: null, sourceSnapshot: "", birthReference: null, recordedAt: "2026-08-04T00:00:00.000Z" }, identifiers: [{ id: "tag:existing", type: "farm-ear-tag", value: "S-101", color: null, issuingContext: "Hearthland", state: "active", effectiveFrom: null, effectiveTo: null }] }, []); if (!animal.ok) throw new Error(animal.error);
    storage.setItem("homestead.livestock.animals.full", JSON.stringify([animal.value]));
    const preview = previewBulkIdentifierRange(input().acquisition.tagRange!, animal.value.identifiers);
    expect(preview).toMatchObject({ ok: true, conflicts: ["S-101"], unassignedCount: 40 });
    if (preview.ok) expect(preview.values).toEqual(expect.arrayContaining(["S-100", "S-101", "S-139"]));
    expect(createBulkAcquisition(input(), storage)).toMatchObject({ ok: false, error: expect.stringContaining("conflicts") });
  });
  it("rejects incomplete origins and malformed tag ranges before touching the ledger", () => {
    expect(createBulkAcquisition({ ...input(), acquisition: { ...input().acquisition, acquisitionDate: "", sourceSnapshot: "" } }, storage)).toMatchObject({ ok: false });
    expect(createBulkAcquisition({ ...input(), acquisition: { ...input().acquisition, tagRange: { ...input().acquisition.tagRange!, start: 140, end: 100 } } }, storage)).toMatchObject({ ok: false, error: expect.stringContaining("range") });
    expect(loadLivestockGroups(storage)).toHaveLength(0);
  });
});
