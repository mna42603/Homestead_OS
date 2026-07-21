import { describe, expect, it } from "vitest";
import { featureLocation } from "./GardenLocationPicker";
import type { LandFeature } from "./landModel";

describe("Garden map location", () => {
  it("uses the center of a mapped homestead feature as its latitude and longitude", () => {
    const feature: LandFeature = { schemaVersion: 1, id: "garden", farmContextId: "farm", householdId: null, kind: "garden", type: "garden", subtype: "", name: "Kitchen garden", description: "", active: true, geometryKind: "polygon", geometry: { type: "Polygon", coordinates: [[[-94, 40], [-92, 40], [-92, 42], [-94, 42], [-94, 40]]] }, accuracyMeters: null, parentId: null, aliases: [], history: [], access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: "", createdAt: "2026-01-01", updatedAt: "2026-01-01", archivedAt: null };
    expect(featureLocation(feature)).toEqual({ latitude: 41, longitude: -93 });
  });
});
