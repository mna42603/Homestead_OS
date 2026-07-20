import { describe, expect, it } from "vitest";
import { agricultureRegistry } from "./agricultureConfig";
import { measurement } from "./agricultureMeasurements";
import { estimatePlantCapacity, resolvePlantSpacing } from "./gardenSpacing";
import type { GrowingArea } from "./growingAreaStorage";

const area = (length: number, width: number): GrowingArea => ({
  id: "area", homesteadId: "home", name: "Bed", description: "", typeId: "wood-raised-bed", configurationSchemaVersion: 3,
  status: "active", shape: "rectangle", dimensions: { length: measurement(length, "ft", "length"), width: measurement(width, "ft", "length"), depth: measurement(12, "in", "length") },
  quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, location: null, attributes: {}, tags: [], userOverrides: {},
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", archivedAt: null, source: { kind: "user", sourceId: null },
});

describe("plant spacing authority", () => {
  it("applies placement, variety, method, regional, then plant precedence", () => {
    const plant = agricultureRegistry.plantById.get("tomato")!;
    const resolved = resolvePlantSpacing({
      plant,
      regionalPack: { plant: { minimum: 20, recommended: 22, unit: "in" } },
      growingMethod: { plant: { minimum: 18, recommended: 20, unit: "in" } },
      varietyOrRootstock: { plant: { minimum: 16, recommended: 18, unit: "in" } },
      placementOverride: { plant: { minimum: 14, recommended: 16, unit: "in" } },
    });
    expect(resolved.profile.plant.recommended).toBe(16);
    expect(resolved.authority).toBe("placement-override");
    expect(resolved.appliedAuthorities).toEqual(["plant-default", "regional-pack", "growing-method", "variety-rootstock", "placement-override"]);
  });

  it("warns instead of presenting a rootstock-dependent tree default as certain", () => {
    const resolved = resolvePlantSpacing({ plant: agricultureRegistry.plantById.get("apple")! });
    expect(resolved.warnings.join(" ")).toMatch(/broad starting value/i);
    expect(resolved.warnings.join(" ")).toMatch(/rootstock/i);
  });

  it("estimates bed capacity and flags overcrowding without rewriting the chosen quantity", () => {
    const resolved = resolvePlantSpacing({ plant: agricultureRegistry.plantById.get("tomato")! });
    const result = estimatePlantCapacity(area(8, 4), resolved, 20);
    expect(result.estimatedPlants).toBe(8);
    expect(result.warnings.join(" ")).toMatch(/20 plants exceed/i);
  });
});
