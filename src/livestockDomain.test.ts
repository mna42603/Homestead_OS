// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { breedCatalog, purposeCatalog, speciesCatalog } from "./livestockCatalog";
import {
  animalDisplayStatus,
  animalSpeciesLabel,
  archiveAnimalRecord,
  enabledSpecies,
  inspectAnimalDependencies,
  inventoryLivestockMigration,
  visibleAnimalDependencies,
  livestockAnimalCanManage,
  loadAnimalRecords,
  removeAnimalRecord,
  restoreAnimalRecord,
  saveAnimalRecords,
  setAnimalLifecycleStatus,
  updateIndividualAnimal,
  type AnimalIdentity,
} from "./livestockDomain";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("livestock catalog and identity foundation", () => {
  it("provides unique stable species, breed, and purpose IDs with valid links", () => {
    expect(new Set(speciesCatalog.map((item) => item.id)).size).toBe(speciesCatalog.length);
    expect(new Set(breedCatalog.map((item) => item.id)).size).toBe(breedCatalog.length);
    expect(new Set(purposeCatalog.map((item) => item.id)).size).toBe(purposeCatalog.length);
    expect(breedCatalog.every((breed) => speciesCatalog.some((species) => species.id === breed.speciesId))).toBe(true);
    expect(speciesCatalog.filter((item) => item.poultry).map((item) => item.id)).toEqual(
      expect.arrayContaining(["chickens", "ducks", "turkeys", "geese", "quail"]),
    );
  });

  it("uses settings to drive available species without hiding historical records", () => {
    initializeSettingsAuthority(localStorage);
    updateSettingsConfiguration({
      capabilities: { "capability.enabled-species": { enabled: true, value: ["goats"] } },
    }, localStorage);
    const historical: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:sheep", name: "Dolly", speciesId: "sheep",
      breedId: "sheep-katahdin", purposeIds: ["fiber"], tag: "", age: "3 years",
      sex: "Female", location: "North", weight: "120 lb", status: "Healthy",
    };
    saveAnimalRecords([historical], localStorage);
    expect(enabledSpecies(localStorage).map((item) => item.id)).toEqual(["goats"]);
    expect(loadAnimalRecords(localStorage)).toEqual([historical]);
    expect(animalSpeciesLabel(loadAnimalRecords(localStorage)[0])).toBe("Sheep");
  });

  it("inventories ambiguous poultry and duplicate IDs without changing source data", () => {
    const canonical = JSON.stringify([
      { id: "animal:one", name: "Layer", species: "Poultry", breed: "Mixed" },
      { id: "animal:sheep", name: "Dolly", species: "Sheep", breed: "Katahdin" },
    ]);
    localStorage.setItem("homestead.livestock.animals.full", canonical);
    localStorage.setItem("homestead.poultry.animals.v1", JSON.stringify([
      { id: "animal:sheep", name: "Duplicate", species: "Chicken" },
    ]));
    const inventory = inventoryLivestockMigration(localStorage);
    expect(inventory.flatMap((item) => item.conflicts).map((item) => item.code)).toEqual(
      expect.arrayContaining(["ambiguous-poultry-species", "duplicate-animal-id"]),
    );
    const records = loadAnimalRecords(localStorage);
    expect(records).toHaveLength(2);
    expect(records.find((item) => item.id === "animal:one")).toMatchObject({
      speciesId: null,
      legacySpeciesLabel: "Poultry",
    });
    expect(localStorage.getItem("homestead.livestock.animals.full")).toBe(canonical);
    expect(localStorage.getItem("homestead.poultry.animals.v1")).not.toBeNull();
  });

  it("keeps poultry fields optional on the shared animal identity", () => {
    const chicken: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:hen", name: "Red", speciesId: "chickens",
      breedId: "chickens-rhode-island-red", purposeIds: ["eggs"], tag: "42",
      age: "1 year", sex: "Female", location: "Coop", weight: "6 lb",
      status: "Healthy", poultry: { legBand: "42", layingStatus: "laying" },
    };
    const goat: AnimalIdentity = {
      ...chicken, id: "animal:goat", name: "June", speciesId: "goats",
      breedId: "goats-nigerian-dwarf",
    };
    delete goat.poultry;
    saveAnimalRecords([chicken, goat], localStorage);
    expect(loadAnimalRecords(localStorage)).toEqual([chicken, goat]);
  });

  it("renames an animal, changes status, archives, restores, and removes unused records", () => {
    const hen: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:clover", name: "Clover", speciesId: "chickens",
      breedId: null, purposeIds: [], tag: "C-1", age: "1 year", sex: "Female", location: "Coop", weight: "6 lb", status: "Healthy",
    };
    saveAnimalRecords([hen], localStorage);
    const renamed = updateIndividualAnimal("animal:clover", { name: "Clover Mae", speciesId: "chickens", sex: "Female", tag: "C-9", notes: "Calm hen", status: "Watch", lifecycleStatus: "active", location: "North coop" }, loadAnimalRecords(localStorage), null, localStorage);
    expect(renamed).toMatchObject({ ok: true, value: { id: "animal:clover", name: "Clover Mae", tag: "C-9", status: "Watch", intakeNotes: "Calm hen", location: "North coop", weight: "6 lb" } });
    expect(setAnimalLifecycleStatus("animal:clover", "sold", loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: true, value: { lifecycleStatus: "sold" } });
    expect(animalDisplayStatus(loadAnimalRecords(localStorage)[0])).toBe("Sold");
    expect(archiveAnimalRecord("animal:clover", loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: true, value: { lifecycleStatus: "archived" } });
    expect(restoreAnimalRecord("animal:clover", loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: true, value: { lifecycleStatus: "active", archivedAt: null } });
    expect(removeAnimalRecord("animal:clover", false, loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: false });
    expect(removeAnimalRecord("animal:clover", true, loadAnimalRecords(localStorage), null, localStorage)).toEqual({ ok: true, removedId: "animal:clover" });
    expect(loadAnimalRecords(localStorage)).toEqual([]);
  });

  it("blocks permanent removal when dependent history exists and denies restricted viewers", () => {
    const hen: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:dependent", name: "Pip", speciesId: "chickens",
      breedId: null, purposeIds: [], tag: "", age: "1 year", sex: "Female", location: "Coop", weight: "5 lb", status: "Healthy",
    };
    saveAnimalRecords([hen], localStorage);
    localStorage.setItem("homestead.livestock.history.v1", JSON.stringify([{ id: "hist-1", animalId: "animal:dependent", kind: "Note", date: "2026-12-01", detail: "Checked water" }]));
    expect(inspectAnimalDependencies("animal:dependent", localStorage)).toEqual([expect.objectContaining({ kind: "History", label: "Checked water" })]);
    expect(removeAnimalRecord("animal:dependent", true, loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: false, error: expect.stringContaining("Archive") });
    const viewer = { id: "employee:1", username: "worker", display_name: "Worker", role: "employee" as const, birth_date: null, sex: null, color: "#345678", permissions: { livestock: "view" as const }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };
    expect(livestockAnimalCanManage(viewer)).toBe(false);
    expect(updateIndividualAnimal("animal:dependent", { name: "Nope", speciesId: "chickens", sex: "Female", tag: "" }, loadAnimalRecords(localStorage), viewer, localStorage)).toMatchObject({ ok: false, error: expect.stringContaining("permission") });
    expect(archiveAnimalRecord("animal:dependent", loadAnimalRecords(localStorage), viewer, localStorage)).toMatchObject({ ok: false });
    expect(loadAnimalRecords(localStorage)[0]?.name).toBe("Pip");
  });

  it("detects authoritative linked tasks and calendar events when localStorage is stale", () => {
    initializeContextAuthority(localStorage);
    const hen: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:authoritative", name: "Moss", speciesId: "chickens",
      breedId: null, purposeIds: [], tag: "", age: "1 year", sex: "Female", location: "Coop", weight: "5 lb", status: "Healthy",
    };
    saveAnimalRecords([hen], localStorage);
    localStorage.removeItem("homestead.chores.v1");
    localStorage.removeItem("hearthland.calendar.events.v1");
    const farmContextId = JSON.parse(localStorage.getItem("hearthland.context.registry.v1") || "{}").activeFarmContextId;
    const readCollection = vi.spyOn(productionDataPlatform, "readCollection").mockImplementation((owner) => owner === "tasks" ? [{ id: "task-authoritative", title: "Check Moss", done: false, source: "livestock", sourceRecordId: "animal:authoritative", farmContextId }] : null);
    const readSource = vi.spyOn(productionDataPlatform, "readSourceCollection").mockImplementation((owner) => owner === "calendar" ? [{ id: "event-authoritative", title: "Moss checkup", source: "livestock", sourceRecordId: "animal:authoritative", farmContextId }] : null);
    try {
      expect(inspectAnimalDependencies("animal:authoritative", localStorage)).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "Task", label: "Check Moss" }),
        expect.objectContaining({ kind: "Calendar", label: "Moss checkup" }),
      ]));
      expect(removeAnimalRecord("animal:authoritative", true, loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: false, error: expect.stringContaining("Archive") });
    } finally {
      readCollection.mockRestore();
      readSource.mockRestore();
    }
  });

  it("blocks permanent removal when an offspring generation still references the animal", () => {
    const hen: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:offspring", name: "Pip", speciesId: "chickens",
      breedId: null, purposeIds: [], tag: "", age: "1 year", sex: "Female", location: "Coop", weight: "5 lb", status: "Healthy",
    };
    saveAnimalRecords([hen], localStorage);
    localStorage.setItem("homestead.livestock.offspring.v1", JSON.stringify([{ id: "generation-1", animalIds: ["animal:offspring"] }]));
    expect(inspectAnimalDependencies("animal:offspring", localStorage)).toEqual([expect.objectContaining({ kind: "Offspring", label: "Offspring generation" })]);
    expect(removeAnimalRecord("animal:offspring", true, loadAnimalRecords(localStorage), null, localStorage)).toMatchObject({ ok: false });
  });

  it("blocks permanent removal when linked livestock documents are present", () => {
    const hen: AnimalIdentity = {
      schemaVersion: 1, trackingMode: "individual", id: "animal:documented", name: "Pip", speciesId: "chickens",
      breedId: null, purposeIds: [], tag: "", age: "1 year", sex: "Female", location: "Coop", weight: "5 lb", status: "Healthy",
    };
    saveAnimalRecords([hen], localStorage);
    const documents = [{ id: "document:photo", fileName: "synthetic-hen.png" }];
    expect(inspectAnimalDependencies("animal:documented", localStorage, documents)).toEqual([expect.objectContaining({ kind: "Document", label: "synthetic-hen.png" })]);
    expect(removeAnimalRecord("animal:documented", true, loadAnimalRecords(localStorage), null, localStorage, documents)).toMatchObject({ ok: false });
  });

  it("hides health kinds from managers without livestock health permission", () => {
    const dependencies = [{ kind: "Health", id: "health-1", label: "medication" }, { kind: "Task", id: "task-1", label: "Check water" }];
    expect(visibleAnimalDependencies(dependencies, false)).toEqual([
      { kind: "Task", id: "task-1", label: "Check water" },
      { kind: "Health records", id: "health-records", label: "Health records" },
    ]);
    expect(visibleAnimalDependencies(dependencies, true)[0]).toMatchObject({ kind: "Health", label: "medication" });
  });
});
