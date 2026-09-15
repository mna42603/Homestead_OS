// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import growingJson from "../config/agriculture/public-plant-catalog.json?raw";
import taxonomyJson from "../config/agriculture/usda-plant-taxonomy.json?raw";
import { activeFarmContextId } from "./contextModel";
import { loadGardenRecords, saveCustomPlant } from "./gardenRecords";
import { publicPlantManifest, publicPlantTiming, usePublicPlant, type PublicPlant } from "./publicPlantData";

afterEach(() => localStorage.clear());
const tomato: PublicPlant = { id: "reference-plant:tomato-test", sourceId: "openplantdb", sourceRecordId: "tomato", name: "Tomato", scientificName: "Solanum lycopersicum", category: "vegetable", germinationDays: [5, 10], maturityDays: [60, 85], maturityBasis: "transplant", plantingAnchor: "last_frost", plantingOffsetWeeks: [-8, -6], propagation: "indoor-start", frostTolerance: "tender", sourceReferences: ["Fixture"] };
const dates = { lastFrost: "2026-04-15", firstFrost: "2026-10-20", sowingDate: "2026-03-01", transplantDate: "2026-05-01" };

describe("public plant reference dates", () => {
  it("separates indoor starting, germination, and transplant-based maturity", () => {
    expect(publicPlantTiming(tomato, dates)).toMatchObject({ plantingAction: "Start seeds indoors", planting: { start: "2026-02-18", end: "2026-03-04" }, germination: { start: "2026-03-06", end: "2026-03-11" }, maturity: { start: "2026-06-30", end: "2026-07-25" } });
  });
  it("anchors fall sowing on first frost without using hardiness-zone averages", () => {
    const rye = { ...tomato, category: "cover-crop", plantingAnchor: "first_frost", plantingOffsetWeeks: [-6, 2] as [number, number], maturityBasis: "seed" as const, propagation: "direct" };
    expect(publicPlantTiming(rye, dates)).toMatchObject({ planting: { start: "2026-09-08", end: "2026-11-03" }, maturity: { start: "2026-04-30", end: "2026-05-25" } });
    expect(publicPlantTiming(rye, { ...dates, firstFrost: "" }).planting).toBeNull();
  });
  it("does not equate a vague spring/fall anchor with a frost date or guess an unknown maturity basis", () => {
    const value = publicPlantTiming({ ...tomato, plantingAnchor: "spring", maturityBasis: "unknown" }, dates);
    expect(value.planting).toBeNull(); expect(value.maturity).toBeNull();
    expect(value.missingPlanting).toContain("No explicit frost offset");
    expect(value.missingMaturity).toContain("does not specify");
  });
  it("rejects impossible dates and missing seed/transplant anchors without losing valid independent windows", () => {
    const value = publicPlantTiming(tomato, { ...dates, lastFrost: "2026-02-30", sowingDate: "", transplantDate: "2026-04-31" });
    expect(value.planting).toBeNull(); expect(value.germination).toBeNull(); expect(value.maturity).toBeNull();
    expect(publicPlantTiming(tomato, { ...dates, transplantDate: "" }).germination).not.toBeNull();
  });
  it("keeps leap days and year boundaries in local date-only arithmetic", () => {
    const value = publicPlantTiming({ ...tomato, plantingOffsetWeeks: [-2, -1], maturityBasis: "seed", maturityDays: [1, 2] }, { ...dates, lastFrost: "2028-01-08", sowingDate: "2028-02-28" });
    expect(value.planting).toEqual({ start: "2027-12-25", end: "2028-01-01" });
    expect(value.maturity).toEqual({ start: "2028-02-29", end: "2028-03-01" });
  });
  it("flags tender maturity windows extending past the supplied fall frost", () => {
    expect(publicPlantTiming(tomato, { ...dates, transplantDate: "2026-09-01" }).extendsPastFrost).toBe(true);
  });
  it("adds a source-linked local plant once and preserves subsequent user edits", () => {
    const first = usePublicPlant(tomato);
    saveCustomPlant({ ...first, growingNotes: "My packet says 75 days." }, first.id);
    const second = usePublicPlant(tomato);
    expect(second.id).toBe(first.id); expect(second.growingNotes).toBe("My packet says 75 days.");
    expect(second.reference).toMatchObject({ sourceId: "openplantdb", recordId: "tomato", version: publicPlantManifest.sources.openplantdb.version });
    expect(second.homesteadId).toBe(activeFarmContextId()); expect(loadGardenRecords().customPlants).toHaveLength(1);
  });
  it("retains all imported source records with unique identities and valid optional ranges", () => {
    const rows = JSON.parse(growingJson) as PublicPlant[];
    expect(rows).toHaveLength(publicPlantManifest.recordCount);
    expect(new Set(rows.map((p) => p.id)).size).toBe(rows.length);
    expect(rows.filter((p) => p.category === "cover-crop")).toHaveLength(publicPlantManifest.coverCropCount);
    for (const field of ["germinationDays", "maturityDays"] as const) expect(rows.every((p) => p[field] === null || (p[field]!.length === 2 && p[field]!.every(Number.isFinite) && p[field]![0] >= 0 && p[field]![0] <= p[field]![1]))).toBe(true);
    for (const [id, source] of Object.entries(publicPlantManifest.sources)) if (id !== "usda") expect(rows.filter((p) => p.sourceId === id)).toHaveLength(source.count);
  });
  it("keeps the complete USDA names separate and attaches synonyms to accepted symbols", () => {
    const rows = JSON.parse(taxonomyJson) as Array<[string, string, string, string, string, string[]]>;
    expect(rows).toHaveLength(publicPlantManifest.sources.usda.count);
    expect(new Set(rows.map((p) => p[0])).size).toBe(rows.length);
    expect(rows.reduce((sum, p) => sum + p[5].length, 0)).toBe(publicPlantManifest.sources.usda.synonymCount);
    expect(rows.find((p) => p[1] === "ABAB")?.[5]).toContain("Abutilon americanum (L.) Sweet");
  });
});
