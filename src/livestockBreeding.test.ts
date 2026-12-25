// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { allEvents } from "./eventRepository";
import { listTasks } from "./taskRepository";
import { loadAnimalRecords, saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { createAsset, type AssetInput } from "./assetStorage";
import {
  createLivestockGroup,
  currentGroupCount,
  loadCountAdjustments,
  loadLivestockGroups,
  reconcileLivestock,
} from "./livestockGroups";
import {
  calculateExpectedWindow,
  createBreedingRecord,
  createIncubationBatch,
  createOffspring,
  hatchRate,
  loadBreedingRecords,
  loadIncubationBatches,
  loadOffspringGenerations,
  recalculateBreedingWindow,
  updateIncubationBatch,
} from "./livestockBreeding";

const doe: AnimalIdentity = {
  schemaVersion: 1, trackingMode: "individual", id: "animal-doe", name: "Dolly",
  speciesId: "goats", breedId: null, purposeIds: ["milk"], tag: "", age: "3 years",
  sex: "Female", location: "North", weight: "120 lb", status: "Healthy",
};
const equipment = (id: string, name: string): AssetInput => ({ id, categoryId: "livestock-equipment", subtypeId: "livestock-equipment", assetTypeId: "livestock-equipment", name, description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  saveAnimalRecords([doe], localStorage);
  createAsset(equipment("asset-incubator", "Incubator"), localStorage);
  createAsset(equipment("asset-brooder", "Brooder"), localStorage);
  createLivestockGroup({
    name: "Layer breeders", groupType: "breeding-group",
    composition: [{ speciesId: "chickens", breedId: null, count: 12 }],
    sexDistribution: { female: 10, male: 2, unknown: 0 },
    ageRange: { minimum: 1, maximum: 2, unit: "years" }, hatchRange: null,
    purposeIds: ["eggs", "breeding"], status: "active", source: "Opening breeders",
    location: "Breeder coop", careRoutines: [],
  }, { operationId: "open-layer-breeders", groupId: "group-layer-breeders" }, localStorage);
});

describe("shared breeding, incubation, and offspring lifecycle", () => {
  it("rejects a parent of another species without creating records or calendar work", () => {
    const result = createBreedingRecord({
      operationId: "wrong-parent", lifecycle: "poultry-hatch", speciesId: "chickens",
      breedingGroupId: null, parentAnimalIds: [doe.id], parentGroupIds: [],
      exposureDate: "2026-09-15", serviceDate: "2026-09-15", durationDays: 21, toleranceDays: 1,
      actionableFollowUp: { enabled: true, title: "Prepare brooder", assigneeIds: [] }, status: "expecting",
    }, localStorage);
    expect(result).toEqual({ ok: false, error: "Parents must match the selected species." });
    expect(loadBreedingRecords(localStorage)).toHaveLength(0);
    expect(allEvents()).toHaveLength(0);
    expect(listTasks({})).toHaveLength(0);
  });

  it("uses one deterministic foundation for mammal birth and poultry hatch windows", () => {
    const mammal = createBreedingRecord({
      operationId: "breed-goat-1", lifecycle: "mammal-birth", speciesId: "goats",
      breedingGroupId: null, parentAnimalIds: [doe.id], parentGroupIds: [],
      exposureDate: "2026-01-01", serviceDate: "2026-01-02", durationDays: 150, toleranceDays: 3,
      actionableFollowUp: { enabled: true, title: "Prepare kidding area", assigneeIds: [] },
      status: "expecting",
    }, localStorage);
    const poultry = createBreedingRecord({
      operationId: "breed-chicken-1", lifecycle: "poultry-hatch", speciesId: "chickens",
      breedingGroupId: "group-layer-breeders", parentAnimalIds: [], parentGroupIds: ["group-layer-breeders"],
      exposureDate: "2026-03-01", serviceDate: "2026-03-01", durationDays: 21, toleranceDays: 1,
      actionableFollowUp: { enabled: true, title: "Prepare brooder", assigneeIds: [] },
      status: "expecting",
    }, localStorage);

    expect(mammal.ok && mammal.value.expectedWindow).toEqual(calculateExpectedWindow("2026-01-02", 150, 3));
    expect(poultry.ok && poultry.value.expectedWindow).toEqual(calculateExpectedWindow("2026-03-01", 21, 1));
    expect(loadBreedingRecords(localStorage)).toHaveLength(2);
    expect(allEvents().filter((event) => event.sourceRecordId?.startsWith("breeding:"))).toHaveLength(2);
    expect(listTasks({}).filter((task) => task.sourceRecordId?.startsWith("breeding:"))).toHaveLength(2);
  });

  it("recalculates stable expected-window stages without duplicate generated records", () => {
    const created = createBreedingRecord({
      operationId: "breed-recalc", lifecycle: "mammal-birth", speciesId: "goats",
      breedingGroupId: null, parentAnimalIds: [doe.id], parentGroupIds: [],
      exposureDate: "2026-02-01", serviceDate: "", durationDays: 150, toleranceDays: 2,
      actionableFollowUp: { enabled: true, title: "Birth preparation", assigneeIds: [] },
      status: "expecting",
    }, localStorage);
    if (!created.ok) throw new Error(created.error);

    const first = recalculateBreedingWindow(created.value.id, 151, 2, localStorage);
    const replay = recalculateBreedingWindow(created.value.id, 151, 2, localStorage);

    expect(first).toMatchObject({ ok: true, replayed: false });
    expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(allEvents().filter((event) => event.sourceRecordId === created.value.id)).toHaveLength(1);
    expect(listTasks({}).filter((task) => task.sourceRecordId === created.value.id)).toHaveLength(1);
  });

  it("tracks stable incubation stages, failures, hatch count, and rate idempotently", () => {
    const breeding = createBreedingRecord({
      operationId: "breed-incubation", lifecycle: "poultry-hatch", speciesId: "chickens",
      breedingGroupId: "group-layer-breeders", parentAnimalIds: [], parentGroupIds: ["group-layer-breeders"],
      exposureDate: "2026-04-01", serviceDate: "2026-04-01", durationDays: 21, toleranceDays: 0,
      actionableFollowUp: { enabled: false, title: "", assigneeIds: [] }, status: "expecting",
    }, localStorage, { synchronize: false });
    if (!breeding.ok) throw new Error(breeding.error);
    const created = createIncubationBatch({
      operationId: "batch-1", breedingRecordId: breeding.value.id, eggsSet: 10, setDate: "2026-04-01",
      lockdownDate: "", incubatorRef: "asset-incubator", brooderRef: "asset-brooder",
    }, localStorage);
    if (!created.ok) throw new Error(created.error);
    const candling = { operationId: "candle-1", type: "candling" as const, date: "2026-04-08", fertileEggs: 8, removedFailedEggs: 2, notes: "Two clears removed" };
    expect(updateIncubationBatch(created.value.id, candling, localStorage)).toMatchObject({ ok: true, replayed: false });
    expect(updateIncubationBatch(created.value.id, candling, localStorage)).toMatchObject({ ok: true, replayed: true });
    expect(updateIncubationBatch(created.value.id, { operationId: "lockdown-1", type: "lockdown", date: "2026-04-18" }, localStorage)).toMatchObject({ ok: true });
    const hatch = updateIncubationBatch(created.value.id, { operationId: "hatch-1", type: "hatch", date: "2026-04-22", hatchedCount: 7, complete: true }, localStorage);

    expect(hatch.ok && hatch.value).toMatchObject({
      id: "incubation:batch-1", eggsSet: 10, removedFailedEggs: 2, hatchedCount: 7,
      status: "complete", referenceIntegration: "shared-assets-v1", incubatorRef: "asset-incubator", brooderRef: "asset-brooder",
    });
    expect(hatch.ok && hatchRate(hatch.value)).toBe(0.7);
    expect(loadIncubationBatches(localStorage)).toHaveLength(1);
  });

  it("creates offspring as individuals or one cohort without double counting on replay", () => {
    const mammal = createBreedingRecord({
      operationId: "breed-offspring-mammal", lifecycle: "mammal-birth", speciesId: "goats",
      breedingGroupId: null, parentAnimalIds: [doe.id], parentGroupIds: [],
      exposureDate: "2026-01-01", serviceDate: "2026-01-01", durationDays: 150, toleranceDays: 0,
      actionableFollowUp: { enabled: false, title: "", assigneeIds: [] }, status: "complete",
    }, localStorage, { synchronize: false });
    const poultry = createBreedingRecord({
      operationId: "breed-offspring-poultry", lifecycle: "poultry-hatch", speciesId: "chickens",
      breedingGroupId: "group-layer-breeders", parentAnimalIds: [], parentGroupIds: ["group-layer-breeders"],
      exposureDate: "2026-05-01", serviceDate: "2026-05-01", durationDays: 21, toleranceDays: 0,
      actionableFollowUp: { enabled: false, title: "", assigneeIds: [] }, status: "complete",
    }, localStorage, { synchronize: false });
    if (!mammal.ok || !poultry.ok) throw new Error("Breeding setup failed.");
    const batch = createIncubationBatch({ operationId: "batch-offspring", breedingRecordId: poultry.value.id, eggsSet: 8, setDate: "2026-05-01", lockdownDate: "", incubatorRef: null, brooderRef: null }, localStorage);
    if (!batch.ok) throw new Error(batch.error);
    updateIncubationBatch(batch.value.id, { operationId: "hatch-offspring", type: "hatch", date: "2026-05-22", hatchedCount: 6, complete: true }, localStorage);

    const individuals = createOffspring({ operationId: "kids-1", breedingRecordId: mammal.value.id, mode: "individuals", count: 2, name: "Kid", speciesId: "goats", purposeIds: ["milk"] }, localStorage);
    const cohortInput = { operationId: "chicks-1", breedingRecordId: poultry.value.id, incubationBatchId: batch.value.id, mode: "cohort" as const, count: 6, name: "May hatch", speciesId: "chickens", purposeIds: ["eggs"] };
    const cohort = createOffspring(cohortInput, localStorage);
    const replay = createOffspring(cohortInput, localStorage);
    const duplicateHatch = createOffspring({ ...cohortInput, operationId: "chicks-duplicate", count: 1 }, localStorage);
    const animals = loadAnimalRecords(localStorage);
    const groups = loadLivestockGroups(localStorage);
    const adjustments = loadCountAdjustments(localStorage);

    expect(individuals).toMatchObject({ ok: true, replayed: false, value: { count: 2, animalIds: expect.any(Array) } });
    expect(cohort).toMatchObject({ ok: true, replayed: false, value: { count: 6, cohortId: "group:offspring:chicks-1" } });
    expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(duplicateHatch).toMatchObject({ ok: false, error: expect.stringContaining("remainder") });
    expect(animals.filter((item) => item.id.startsWith("animal:offspring:kids-1"))).toHaveLength(2);
    expect(currentGroupCount("group:offspring:chicks-1", adjustments)).toBe(6);
    expect(loadOffspringGenerations(localStorage)).toHaveLength(2);
    expect(reconcileLivestock(groups, adjustments, animals).invalidGroups).toEqual([]);
  });

  it("names the visible breeding fields in validation messages", () => {
    expect(() => calculateExpectedWindow("", 21, 1)).toThrow("Enter the exposure / service date.");
    expect(() => calculateExpectedWindow("2026-09-15", 0, 1)).toThrow("Enter the expected duration in days.");
    expect(() => calculateExpectedWindow("2026-09-15", 21, -1)).toThrow("Enter the window tolerance in days.");
  });
});
