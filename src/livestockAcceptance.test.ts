// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { allEvents } from "./eventRepository";
import { enabledSpecies, inventoryLivestockMigration, loadAnimalRecords } from "./livestockDomain";
import { currentGroupCount, loadCountAdjustments, loadLivestockGroups } from "./livestockGroups";
import { migrateLegacyPoultryRecords } from "./livestockMigration";
import { canonicalNavigationRoute } from "./navigationEligibility";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { listTasks } from "./taskRepository";
import { activeSchedules, loadSchedule } from "./scheduling";

const legacyAnimalKey = "homestead.poultry.animals.v1", legacyFlockKey = "homestead.poultry.flocks.v1";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); initializeSettingsAuthority(localStorage); });

describe("unified Livestock and Poultry acceptance gate", () => {
  it("migrates animals and flocks once, preserves sources, and never duplicates shared outputs or histories", () => {
    const legacyAnimals = JSON.stringify([{ id: "bird-red", name: "Red", species: "Chicken", breed: "Rhode Island Red", purposeIds: ["eggs"], tag: "42", age: "1 year", sex: "Female", location: "Old coop", weight: "6 lb", status: "Healthy", poultry: { legBand: "42", layingStatus: "laying" }, careRoutines: [{ id: "bird-check", title: "Check Red", dueDate: "2099-08-01", outputType: "actionable", enabled: true }] }]);
    const legacyFlocks = JSON.stringify([{ id: "flock-layers", name: "Layer flock", species: "Chicken", count: 12, femaleCount: 11, maleCount: 1, purposeIds: ["eggs"], location: "Old coop", careRoutines: [{ id: "collect-eggs", title: "Collect eggs", dueDate: "2099-08-01", outputType: "informational", enabled: true }] }]);
    localStorage.setItem(legacyAnimalKey, legacyAnimals); localStorage.setItem(legacyFlockKey, legacyFlocks);
    localStorage.setItem("homestead.livestock.health.v1", JSON.stringify([{ id: "health-existing", operationId: "health-existing" }]));
    localStorage.setItem("homestead.livestock.production.v1", JSON.stringify([{ id: "production-existing", operationId: "production-existing" }]));

    const first = migrateLegacyPoultryRecords(localStorage);
    localStorage.setItem("homestead.chores.v1", "[]"); localStorage.setItem("hearthland.calendar.events.v1", "[]");
    const second = migrateLegacyPoultryRecords(localStorage);
    expect(first).toMatchObject({ migrationVersion: 1, migratedAnimals: 1, migratedGroups: 1, conflicts: [], sourcePreserved: true });
    expect(second).toMatchObject({ migratedAnimals: 0, migratedGroups: 0, replayed: 2, conflicts: [], sourcePreserved: true });
    expect(loadAnimalRecords(localStorage)).toHaveLength(1); expect(loadLivestockGroups(localStorage)).toHaveLength(1);
    expect(currentGroupCount("flock-layers", loadCountAdjustments(localStorage))).toBe(12);
    expect(listTasks({}).filter((item) => item.sourceRecordId === "bird-red" && !item.archived)).toHaveLength(1);
    expect(allEvents().filter((item) => item.sourceRecordId === "flock-layers" && !item.archived)).toHaveLength(1);
    expect(activeSchedules(loadSchedule()).filter((item) => item.sourceRecordId === "bird-red")).toHaveLength(1);
    expect(localStorage.getItem(legacyAnimalKey)).toBe(legacyAnimals); expect(localStorage.getItem(legacyFlockKey)).toBe(legacyFlocks);
    expect(JSON.parse(localStorage.getItem("homestead.livestock.health.v1")!)).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("homestead.livestock.production.v1")!)).toHaveLength(1);
    expect(inventoryLivestockMigration(localStorage).flatMap((item) => item.conflicts)).toEqual([]);
  });

  it("reports ambiguous species instead of guessing or changing legacy data", () => {
    const source = JSON.stringify([{ id: "bird-ambiguous", name: "Unknown layer", species: "Poultry", count: 4 }]);
    localStorage.setItem(legacyAnimalKey, source);
    const result = migrateLegacyPoultryRecords(localStorage);
    expect(result).toMatchObject({ migratedAnimals: 0, conflicts: [expect.objectContaining({ recordId: "bird-ambiguous", code: "ambiguous-poultry-species" })] });
    expect(loadAnimalRecords(localStorage)).toEqual([]); expect(localStorage.getItem(legacyAnimalKey)).toBe(source);
  });

  it("keeps poultry capability and species filters independent from historical readability", () => {
    localStorage.setItem(legacyAnimalKey, JSON.stringify([{ id: "bird-duck", name: "Ducky", species: "Duck" }]));
    migrateLegacyPoultryRecords(localStorage);
    updateSettingsConfiguration({ capabilities: { "capability.poultry-records": { enabled: false, value: false }, "capability.enabled-species": { enabled: true, value: ["goats"] } } }, localStorage);
    expect(enabledSpecies(localStorage).map((item) => item.id)).toEqual(["goats"]);
    expect(loadAnimalRecords(localStorage).find((item) => item.id === "bird-duck")?.speciesId).toBe("ducks");
    updateSettingsConfiguration({ capabilities: { "capability.poultry-records": { enabled: true, value: true }, "capability.enabled-species": { enabled: true, value: ["goats", "ducks"] } } }, localStorage);
    expect(enabledSpecies(localStorage).map((item) => item.id)).toEqual(["goats", "ducks"]);
  });

  it("redirects every former Poultry route to unified Livestock", () => {
    expect(["poultry", "poultry-dashboard", "flocks"].map(canonicalNavigationRoute)).toEqual(["livestock", "livestock", "livestock"]);
  });
});
