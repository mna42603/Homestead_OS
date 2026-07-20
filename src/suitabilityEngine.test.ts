import { describe, expect, it } from "vitest";
import { agricultureRegistry } from "./agricultureConfig";
import { measurement } from "./agricultureMeasurements";
import type { ClimateProfile } from "./climateProfile";
import type { GrowingArea } from "./growingAreaStorage";
import { evaluateCrop } from "./suitabilityEngine";

function area(attributes: Record<string, unknown> = {}, withDepth = false): GrowingArea {
  return { id: "area", homesteadId: "home", name: "Bed", description: "", typeId: "wood-raised-bed", configurationSchemaVersion: 3, status: "active", shape: "rectangle", dimensions: { length: measurement(8, "ft", "length"), width: measurement(4, "ft", "length"), ...(withDepth ? { depth: measurement(12, "in", "length") } : {}) }, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, attributes, tags: [], userOverrides: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", archivedAt: null, source: { kind: "user", sourceId: null } };
}

function climate(complete: boolean): ClimateProfile {
  return { latitude: complete ? 41 : null, longitude: complete ? -93 : null, hemisphere: complete ? "north" : "unknown", hardinessZone: complete ? "5b" : "", zoneNumber: complete ? 5 : null, zoneBand: complete ? "b" : "", averageLastSpringFrost: complete ? "2026-04-15" : "", averageFirstFallFrost: complete ? "2026-10-15" : "", medianGrowingSeasonDays: complete ? 180 : null, climateFramework: complete ? { id: "usda-2023", label: "USDA 2023" } : { id: "unknown", label: "Unknown" }, source: { provider: "test", description: "fixture" }, calculatedAt: "2026-01-01T00:00:00.000Z", overrides: {} };
}

describe("explainable crop suitability", () => {
  it("does not leave an incomplete record near a perfect score", () => {
    const result = evaluateCrop(area({ "sun-exposure": "full-sun" }), agricultureRegistry.cropById.get("tomato")!, climate(false));
    expect(result.completeness).toBeLessThan(.5);
    expect(result.overallScore).toBeLessThan(50);
    expect(result.warnings.some((item) => item.includes("not set") || item.includes("could not be checked"))).toBe(true);
    expect(result.dimensions.climateSuitability.status).toBe("unknown");
    expect(result.dimensions.areaCapacity.status).toBe("unknown");
  });

  it("separates climate, season, method, capacity, and intervention assessments", () => {
    const result = evaluateCrop(area({ "direct-sun-hours": 8, "soil-ph": 6.5 }, true), agricultureRegistry.cropById.get("tomato")!, climate(true));
    expect(result.completeness).toBe(1);
    expect(Object.keys(result.dimensions)).toEqual(["climateSuitability", "currentSeasonTiming", "growingMethodFit", "areaCapacity", "interventionFeasibility"]);
    expect(result.dimensions.climateSuitability.status).toBe("suitable");
    expect(result.dimensions.growingMethodFit.status).toBe("suitable");
    expect(result.dimensions.areaCapacity.status).toBe("suitable");
    expect(result.ruleVersion).toBe(agricultureRegistry.timing.version);
    expect(result.inputSnapshot).toMatchObject({ areaId: "area", cropId: "tomato" });
  });

  it("labels exposure-derived sun hours as an estimate rather than an observation", () => {
    const result = evaluateCrop(area({ "sun-exposure": "full-sun", "soil-ph": 6.5 }, true), agricultureRegistry.cropById.get("tomato")!, climate(true));
    expect(result.warnings.some((item) => item.includes("planning estimate"))).toBe(true);
  });
});
