import { describe, expect, it } from "vitest";
import { publishGardenRelease, resolveCatalogConflict, rollbackGardenRelease, stageGardenImport } from "./gardenImport";
import { assessCompanionRelationship, assessRotation } from "./gardenRelationships";

describe("Garden imports and releases", () => {
  it("is idempotent by source, source version, and source record ID", () => {
    const first = stageGardenImport({ sourceId: "homestead_internal_garden_spec", sourceVersion: "1", checksum: "abc123", records: [{ sourceRecordId: "tomato", entityId: "plant_tomato", entityType: "plant", fields: { displayName: "Tomato" } }] });
    const second = stageGardenImport({ sourceId: "homestead_internal_garden_spec", sourceVersion: "1", checksum: "abc123", records: [{ sourceRecordId: "tomato", entityId: "plant_tomato", entityType: "plant", fields: { displayName: "Tomato" } }], priorAssertions: first.assertions });
    expect(first.assertions).toHaveLength(1);
    expect(second.assertions).toHaveLength(0);
    expect(second.skippedRecordIds).toEqual(["tomato"]);
  });

  it("preserves conflicting assertions and blocks unresolved publication", () => {
    const prior = stageGardenImport({ sourceId: "homestead_internal_garden_spec", sourceVersion: "1", checksum: "a", records: [{ sourceRecordId: "r1", entityId: "plant_tomato", entityType: "plant", fields: { maturityDays: 70 } }] });
    const next = stageGardenImport({ sourceId: "homestead_internal_garden_spec", sourceVersion: "2", checksum: "b", records: [{ sourceRecordId: "r2", entityId: "plant_tomato", entityType: "plant", fields: { maturityDays: 85 } }], priorAssertions: prior.assertions });
    expect(next.conflicts).toHaveLength(1);
    expect(() => publishGardenRelease({ version: "1", staged: [next], allowInternalOnly: true })).toThrow(/unresolved field conflict/);
    next.conflicts[0] = resolveCatalogConflict(next.conflicts[0], next.assertions[0].id, "Variety-specific value selected.");
    expect(publishGardenRelease({ version: "1", staged: [next], allowInternalOnly: true }).status).toBe("active");
  });

  it("blocks sources whose redistribution terms are unresolved", () => {
    const staged = stageGardenImport({ sourceId: "fao_ecocrop", sourceVersion: "legacy", checksum: "legacy", records: [{ sourceRecordId: "x", entityId: "x", entityType: "plant", fields: { value: 1 } }] });
    expect(() => publishGardenRelease({ version: "1", staged: [staged] })).toThrow(/redistribution rights/);
  });

  it("rolls releases back only to their recorded predecessor", () => {
    const previous = { id: "garden-release:1", version: "1", publishedAt: "2026-01-01", sourceVersions: {}, assertionIds: [], attributionBundle: [], previousReleaseId: null, status: "active" as const };
    const active = { ...previous, id: "garden-release:2", version: "2", previousReleaseId: previous.id };
    expect(rollbackGardenRelease(active, previous).active.id).toBe(previous.id);
  });
});

describe("Garden relationships", () => {
  it("does not display unknown or unsupported companion data as compatible", () => {
    expect(assessCompanionRelationship("plant_tomato", "plant_basil").compatible).toBe(false);
    const placeholder = assessCompanionRelationship("plant_marigold", "plant_tomato");
    expect(placeholder.effect).toBe("insufficient_evidence");
    expect(placeholder.compatible).toBe(false);
  });

  it("keeps rotation separate and warns about recent crop-family repetition", () => {
    const result = assessRotation({ history: [{ plantId: "plant_tomato", year: 2025 }], nextPlantId: "plant_tomato", nextYear: 2026 });
    expect(result.suitable).toBe(false);
    expect(result.warnings[0]).toContain("Solanaceae");
  });
});
