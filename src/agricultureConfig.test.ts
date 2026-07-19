import { describe, expect, it } from "vitest";
import { agricultureRegistry, agricultureSource, buildAgricultureRegistry } from "./agricultureConfig";

describe("Garden Phase 1 catalog authority", () => {
  it("exposes stable, versioned plant, variety, environment, propagation, cover-crop, and region catalogs", () => {
    expect(agricultureRegistry.schemaVersion).toBe(3);
    expect(agricultureRegistry.datasetVersion).toBe("2026.07.19.1");
    expect(new Set(agricultureRegistry.plants.map((item) => item.id)).size).toBe(agricultureRegistry.plants.length);
    expect(new Set(agricultureRegistry.varieties.map((item) => item.id)).size).toBe(agricultureRegistry.varieties.length);
    expect(new Set(agricultureRegistry.types.map((item) => item.id)).size).toBe(agricultureRegistry.types.length);
    expect(new Set(agricultureRegistry.propagationMethods.map((item) => item.id)).size).toBe(agricultureRegistry.propagationMethods.length);
    expect(new Set(agricultureRegistry.coverCrops.map((item) => item.id)).size).toBe(agricultureRegistry.coverCrops.length);
    expect(new Set(agricultureRegistry.applicabilityRegions.map((item) => item.id))).toEqual(new Set(["north-america", "south-america"]));
    expect(new Set(agricultureRegistry.plants.map((item) => item.catalogCategory))).toEqual(new Set(["produce", "fruit", "herb-spice", "flower", "perennial"]));
  });

  it("rejects duplicate and dangling catalog references", () => {
    expect(() => buildAgricultureRegistry({ ...agricultureSource, varieties: [...agricultureSource.varieties, agricultureSource.varieties[0]] })).toThrow(/Duplicate variety ID/);
    expect(() => buildAgricultureRegistry({ ...agricultureSource, coverCrops: [{ ...agricultureSource.coverCrops[0], propagationMethodIds: ["missing-method"] }] })).toThrow(/Unknown cover-crop propagation method/);
  });
});
