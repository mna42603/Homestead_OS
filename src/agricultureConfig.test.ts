import { describe, expect, it } from "vitest";
import { agricultureRegistry, agricultureSource, buildAgricultureRegistry, fieldOptions } from "./agricultureConfig";

describe("Garden Phase 1 catalog authority", () => {
  it("exposes stable, versioned plant, variety, environment, propagation, cover-crop, and region catalogs", () => {
    expect(agricultureRegistry.schemaVersion).toBe(3);
    expect(agricultureRegistry.datasetVersion).toBe("2026.07.19.4");
    expect(new Set(agricultureRegistry.plants.map((item) => item.id)).size).toBe(agricultureRegistry.plants.length);
    expect(new Set(agricultureRegistry.varieties.map((item) => item.id)).size).toBe(agricultureRegistry.varieties.length);
    expect(new Set(agricultureRegistry.types.map((item) => item.id)).size).toBe(agricultureRegistry.types.length);
    expect(new Set(agricultureRegistry.propagationMethods.map((item) => item.id)).size).toBe(agricultureRegistry.propagationMethods.length);
    expect(new Set(agricultureRegistry.coverCrops.map((item) => item.id)).size).toBe(agricultureRegistry.coverCrops.length);
    expect(new Set(agricultureRegistry.applicabilityRegions.map((item) => item.id))).toEqual(new Set(["north-america", "south-america"]));
    expect(new Set(agricultureRegistry.plants.map((item) => item.catalogCategory))).toEqual(new Set(["produce", "fruit", "herb-spice", "flower", "perennial"]));
    expect(agricultureRegistry.plants.every((item) => item.spacing.plant.recommended > 0)).toBe(true);
    expect(agricultureRegistry.plants.every((item) => item.spacing.basis.sourceIds.every((id) => agricultureRegistry.knowledgeSourceById.has(id)))).toBe(true);
    expect(agricultureRegistry.gardenRisks.every((item) => item.sourceIds.every((id) => agricultureRegistry.knowledgeSourceById.has(id)))).toBe(true);
    expect(agricultureRegistry.gardenMitigations.every((item) => item.riskIds.every((id) => agricultureRegistry.gardenRiskById.has(id)))).toBe(true);
    for (const required of ["insect", "mite", "nematode", "plant", "vertebrate", "fungal", "bacterial", "viral", "environmental", "physiological"]) expect(agricultureRegistry.gardenRisks.some((item) => item.organismClass === required)).toBe(true);
  });

  it("rejects duplicate and dangling catalog references", () => {
    expect(() => buildAgricultureRegistry({ ...agricultureSource, varieties: [...agricultureSource.varieties, agricultureSource.varieties[0]] })).toThrow(/Duplicate variety ID/);
    expect(() => buildAgricultureRegistry({ ...agricultureSource, coverCrops: [{ ...agricultureSource.coverCrops[0], propagationMethodIds: ["missing-method"] }] })).toThrow(/Unknown cover-crop propagation method/);
    expect(() => buildAgricultureRegistry({ ...agricultureSource, optionSets: agricultureSource.optionSets.map((set) => set.id === "growing-media" ? { ...set, options: [] } : set) })).toThrow(/No options configured for field: growing-medium/);
    expect(() => buildAgricultureRegistry({ ...agricultureSource, spacing: agricultureSource.spacing.slice(1) })).toThrow(/Missing plant spacing profile/);
    expect(() => buildAgricultureRegistry({ ...agricultureSource, spacing: agricultureSource.spacing.map((item, index) => index === 0 ? { ...item, basis: { ...item.basis, sourceIds: ["missing-source"] } } : item) })).toThrow(/Unknown plant spacing knowledge source/);
    expect(() => buildAgricultureRegistry({ ...agricultureSource, gardenMitigations: agricultureSource.gardenMitigations.map((item, index) => index === 0 ? { ...item, riskIds: ["missing-risk"] } : item) })).toThrow(/Unknown garden mitigation risk/);
  });

  it("provides choices for every configured select and multiselect field", () => {
    const choiceFields = agricultureRegistry.fields.filter((field) => field.type === "select" || field.type === "multiselect");
    expect(choiceFields.every((field) => fieldOptions(field).length > 0)).toBe(true);
    expect(fieldOptions(agricultureRegistry.fieldById.get("water-source")!).map((option) => option.name)).toContain("Private well");
  });
});
