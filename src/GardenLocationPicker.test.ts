import { describe, expect, it } from "vitest";
import { featureLocation } from "./GardenLocationPicker";
import type { LandFeature } from "./landModel";

describe("Garden map location", () => {
  it("uses the center of a mapped homestead feature as its latitude and longitude", () => {
    const feature: LandFeature = { id: "garden", kind: "garden", name: "Kitchen garden", geometry: { type: "Polygon", coordinates: [[[-94, 40], [-92, 40], [-92, 42], [-94, 42], [-94, 40]]] }, accuracyMeters: null, notes: "", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
    expect(featureLocation(feature)).toEqual({ latitude: 41, longitude: -93 });
  });
});
