// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { measurement, type DimensionMap } from "./agricultureMeasurements";
import { expectIdempotentMigration } from "./repositoryTestContracts";
import { agricultureRegistry } from "./agricultureConfig";
import {
  GROWING_AREA_STORAGE_KEY,
  LEGACY_GROWING_AREA_STORAGE_KEY,
  archiveGrowingArea,
  copyGrowingArea,
  createGrowingArea,
  listCatalogOverrides,
  loadGardenRepository,
  loadGrowingAreas,
  materialChangePreview,
  permanentlyDeleteGrowingArea,
  restoreGrowingArea,
  saveCatalogOverride,
  updateGrowingArea,
  validateGrowingArea,
  type GrowingAreaDraft,
} from "./growingAreaStorage";

afterEach(() => localStorage.clear());

const dimensions = (): DimensionMap => ({ length: measurement(12, "ft", "length"), width: measurement(4, "ft", "length"), depth: measurement(12, "in", "length") });
const draft = (name = "Kitchen bed"): GrowingAreaDraft => ({ homesteadId: "home-1", name, description: "", typeId: "wood-raised-bed", status: "active", shape: "rectangle", dimensions: dimensions(), quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, attributes: { "sun-exposure": "full-sun" }, tags: [], userOverrides: {} });

describe("growing-area repository and migration", () => {
  it("migrates legacy arrays idempotently with stable IDs and explicit units", () => {
    localStorage.setItem(LEGACY_GROWING_AREA_STORAGE_KEY, JSON.stringify([{ id: "legacy-area", homesteadId: "home-1", name: "Legacy bed", typeId: "wood-raised-bed", status: "active", dimensions: { length: 12, width: 4, depth: 12 }, quantity: 1, attributes: { "sun-exposure": "full-sun" }, userOverrides: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }]));
    const { first, second } = expectIdempotentMigration({
      run: loadGardenRepository,
      snapshot: () => localStorage.getItem(GROWING_AREA_STORAGE_KEY),
    });
    expect(second).toEqual(first);
    expect(localStorage.getItem(LEGACY_GROWING_AREA_STORAGE_KEY)).toBeNull();
    expect(first.areas[0]).toMatchObject({ id: "legacy-area", configurationSchemaVersion: agricultureRegistry.schemaVersion });
    expect(first.areas[0].dimensions.depth).toMatchObject({ value: 12, unit: "in" });
    expect(first.areas[0].dimensions.depth.normalized).toBeCloseTo(1);
  });

  it("creates and edits while preserving identity and detecting stale writes", () => {
    const created = createGrowingArea(draft());
    expect(created.ok).toBe(true);
    if (!created.ok || !created.area) throw new Error("create failed");
    const id = created.area.id, createdAt = created.area.createdAt;
    const updated = updateGrowingArea(id, { ...draft("Renamed bed"), tags: ["kitchen"] }, created.area.updatedAt);
    expect(updated.ok).toBe(true);
    if (!updated.ok || !updated.area) throw new Error("update failed");
    expect(updated.area).toMatchObject({ id, createdAt, name: "Renamed bed", tags: ["kitchen"] });
    expect(updateGrowingArea(id, draft("Stale write"), created.area.updatedAt)).toMatchObject({ ok: false, reason: "conflict" });
  });

  it("copies one physical area with a mandatory unique name and its GPS location", () => {
    const created = createGrowingArea({ ...draft(), location: { latitude: 41.1234567, longitude: -93.7654321 }, mapLocationId: "garden-feature", quantity: 4 });
    if (!created.ok || !created.area) throw new Error("create failed");
    expect(copyGrowingArea(created.area.id, "")).toMatchObject({ ok: false, reason: "validation" });
    expect(copyGrowingArea(created.area.id, "Kitchen bed")).toMatchObject({ ok: false, reason: "validation" });
    const copied = copyGrowingArea(created.area.id, "North kitchen bed");
    expect(copied).toMatchObject({ ok: true, area: { name: "North kitchen bed", quantity: 1, location: { latitude: 41.1234567, longitude: -93.7654321 }, mapLocationId: "garden-feature", source: { sourceId: created.area.id } } });
    if (!copied.ok || !copied.area) throw new Error("copy failed");
    expect(copied.area.id).not.toBe(created.area.id);
  });

  it("prevents hierarchy cycles and invalid capability combinations", () => {
    const first = createGrowingArea({ ...draft("Parent"), id: "parent" });
    const second = createGrowingArea({ ...draft("Child"), id: "child", parentAreaId: "parent" });
    if (!first.ok || !first.area || !second.ok) throw new Error("fixtures failed");
    expect(updateGrowingArea("parent", { ...draft("Parent"), parentAreaId: "child" }, first.area.updatedAt)).toMatchObject({ ok: false, reason: "validation" });
    const greenhouse = { ...draft("Greenhouse"), typeId: "freestanding-greenhouse", dimensions: { length: measurement(20, "ft", "length"), width: measurement(10, "ft", "length"), height: measurement(8, "ft", "length") }, attributes: { "covering-material": "poly-film", "ventilation-method": "natural", heated: true } };
    expect(validateGrowingArea(greenhouse, loadGrowingAreas({ includeArchived: true })).map((item) => item.code)).toContain("capability");
    expect(validateGrowingArea({ ...draft(), attributes: {} }, loadGrowingAreas({ includeArchived: true }))).toContainEqual(expect.objectContaining({ field: "sun-exposure", code: "required" }));
  });

  it("archives, restores, blocks referenced deletion, deletes unused areas, and enforces authorization", () => {
    const created = createGrowingArea({ ...draft(), id: "area" }); if (!created.ok) throw new Error("fixture failed");
    const reference = [{ kind: "Task", id: "task", label: "Water", protected: false, reassignable: true }];
    expect(permanentlyDeleteGrowingArea("area", reference)).toMatchObject({ ok: false, reason: "referenced" });
    expect(archiveGrowingArea("area")).toMatchObject({ ok: true, area: { status: "archived" } });
    expect(restoreGrowingArea("area")).toMatchObject({ ok: true, area: { status: "active" } });
    expect(archiveGrowingArea("area", { canManage: false })).toMatchObject({ ok: false, reason: "forbidden" });
    expect(permanentlyDeleteGrowingArea("area", [])).toMatchObject({ ok: true, area: null });
    expect(loadGrowingAreas({ includeArchived: true })).toHaveLength(0);
  });

  it("preserves catalog override identity and reports material-change effects without mutating history", () => {
    saveCatalogOverride({ id: "override-1", entityType: "plant", entityId: "tomato", values: { note: "local preference" } });
    saveCatalogOverride({ id: "override-1", entityType: "plant", entityId: "tomato", values: { note: "updated" } });
    expect(listCatalogOverrides()).toHaveLength(1);
    const created = createGrowingArea({ ...draft(), id: "area" }); if (!created.ok || !created.area) throw new Error("fixture failed");
    expect(materialChangePreview(created.area, { ...draft(), quantity: 2 }, [{ kind: "Task", id: "done", label: "Done", protected: true, reassignable: false }, { kind: "Task", id: "future", label: "Future", protected: false, reassignable: true }])).toEqual({ changedFields: ["quantity"], futureRecordsAffected: 1, completedHistoryPreserved: 1 });
  });
});
