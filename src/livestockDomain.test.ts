// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { breedCatalog, purposeCatalog, speciesCatalog } from "./livestockCatalog";
import {
  animalSpeciesLabel,
  enabledSpecies,
  inventoryLivestockMigration,
  loadAnimalRecords,
  saveAnimalRecords,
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
});
