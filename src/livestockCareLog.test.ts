// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { logLivestockCare } from "./livestockCareLog";
import { LIVESTOCK_HISTORY_KEY, livestockStorage } from "./livestockStorage";

const animal: AnimalIdentity = { schemaVersion: 1, trackingMode: "individual", id: "animal-clover", name: "Clover", speciesId: "sheep", breedId: null, purposeIds: [], tag: "S-1", age: "2 years", sex: "Female", location: "East Paddock", weight: "128 lb", status: "Healthy", careRoutines: [] };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  saveAnimalRecords([animal]);
});

describe("livestock short care log", () => {
  it("records a checked visit as a general note with today's date default", () => {
    const result = logLivestockCare({ subject: { type: "animal", id: animal.id }, action: "Checked", note: "", date: "", weight: "", photoName: "", followUpTitle: "", followUpDate: "", locationId: "" });
    expect(result.ok).toBe(true);
    const history = JSON.parse(livestockStorage.getItem(LIVESTOCK_HISTORY_KEY) ?? "[]") as Array<{ kind: string; detail: string }>;
    expect(history[0]?.kind).toBe("Note");
    expect(history[0]?.detail).toBe("Checked");
  });

  it("records a weight on the animal and history", () => {
    const result = logLivestockCare({ subject: { type: "animal", id: animal.id }, action: "Weighed", note: "", date: "2026-12-20", weight: "132 lb", photoName: "", followUpTitle: "", followUpDate: "", locationId: "" });
    expect(result.ok).toBe(true);
    const history = JSON.parse(livestockStorage.getItem(LIVESTOCK_HISTORY_KEY) ?? "[]") as Array<{ kind: string; detail: string }>;
    expect(history[0]?.kind).toBe("Weight");
    expect(history[0]?.detail).toBe("132 lb");
  });
});
