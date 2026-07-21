import { beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { archiveLocation, createLocation, featureGeometryForKind, getLocation, initializeLocationRepository, listLocations, protectedDeleteLocation, restoreLocation, updateLocation, type LandFeatureKind, type LocationInput } from "./landModel";
import type { Participant, ParticipantType } from "./participants";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem"> {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

let storage: MemoryStorage;
beforeEach(() => { storage = new MemoryStorage(); initializeContextAuthority(storage); });

function input(name: string, type: LandFeatureKind = "barn", parentId: string | null = null, extra: Partial<LocationInput> = {}): LocationInput {
  return { householdId: null, type, subtype: "", name, description: "", active: true, geometryKind: "logical", geometry: null, accuracyMeters: null, parentId, aliases: [], access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: type === "temporary-zone", seasonal: false, notes: "", ...extra };
}
function participant(id: string, type: ParticipantType): Participant { return { id, accountId: id, displayName: id, color: "#000", type, active: true, updatedAt: "2026-01-01", inactiveLabel: id }; }

describe("farm location repository", () => {
  it("maps every feature family to point, line, or polygon geometry", () => {
    expect(featureGeometryForKind("water-station")).toBe("Point");
    expect(featureGeometryForKind("cross-fence")).toBe("LineString");
    expect(featureGeometryForKind("property-boundary")).toBe("Polygon");
  });

  it("idempotently migrates legacy Farm Map records while preserving their IDs", () => {
    storage.setItem("hearthland.land.features.v1", JSON.stringify([{ id: "legacy-garden", kind: "garden", name: "Kitchen", geometry: { type: "Point", coordinates: [-93, 41] }, accuracyMeters: 8, notes: "legacy", createdAt: "2025-01-01", updatedAt: "2025-01-02" }]));
    const first = initializeLocationRepository(storage), saved = storage.getItem("hearthland.land.features.v1");
    const second = initializeLocationRepository(storage);
    expect(first.migrated).toBe(true);
    expect(first.locations[0]).toMatchObject({ id: "legacy-garden", type: "garden", source: { owner: "legacy-farm-map", recordId: "legacy-garden" }, geometryKind: "point" });
    expect(second.migrated).toBe(false);
    expect(storage.getItem("hearthland.land.features.v1")).toBe(saved);
  });

  it("keeps identity stable through rename and reshape and records immutable history", () => {
    const created = createLocation(input("North field", "field", null, { geometryKind: "polygon", geometry: { type: "Polygon", coordinates: [[[-93, 41], [-92, 41], [-92, 42], [-93, 41]]] } }), storage);
    expect(created.ok).toBe(true); if (!created.ok) return;
    const result = updateLocation(created.location.id, { name: "Hay field", geometry: { type: "Polygon", coordinates: [[[-93, 41], [-91, 41], [-91, 42], [-93, 41]]] } }, "Boundary resurveyed.", storage);
    expect(result.ok).toBe(true); if (!result.ok) return;
    expect(result.location.id).toBe(created.location.id);
    expect(result.location.history[0].snapshot.name).toBe("North field");
    expect(result.location.history[0].snapshot.geometry).toEqual(created.location.geometry);
    expect(created.location.name).toBe("North field");
  });

  it("prevents duplicate siblings and hierarchy cycles", () => {
    const parent = createLocation(input("Barn", "barn"), storage); expect(parent.ok).toBe(true); if (!parent.ok) return;
    const child = createLocation(input("Feed room", "storage", parent.location.id), storage); expect(child.ok).toBe(true); if (!child.ok) return;
    expect(createLocation(input("feed ROOM", "storage", parent.location.id), storage)).toMatchObject({ ok: false });
    expect(updateLocation(parent.location.id, { parentId: child.location.id }, "Bad hierarchy", storage)).toMatchObject({ ok: false, error: expect.stringContaining("cycle") });
  });

  it("preserves temporary and seasonal identity across edits", () => {
    const created = createLocation(input("Winter pen", "temporary-zone", null, { temporary: true, seasonal: true }), storage); expect(created.ok).toBe(true); if (!created.ok) return;
    updateLocation(created.location.id, { name: "Winter lambing pen" }, "Seasonal rename", storage);
    expect(getLocation(created.location.id, storage)).toMatchObject({ id: created.location.id, temporary: true, seasonal: true });
  });

  it("archives and restores without breaking references, and protects deletion", () => {
    const created = createLocation(input("West paddock", "paddock"), storage); expect(created.ok).toBe(true); if (!created.ok) return;
    storage.setItem("homestead.chores.v1", JSON.stringify([{ locationId: created.location.id }]));
    expect(archiveLocation(created.location.id, "Resting paddock", storage)).toMatchObject({ ok: true });
    expect(getLocation(created.location.id, storage)).toMatchObject({ active: false, archivedAt: expect.any(String) });
    expect(protectedDeleteLocation(created.location.id, storage)).toMatchObject({ ok: false, error: expect.stringContaining("protected") });
    expect(restoreLocation(created.location.id, "Returned to rotation", storage)).toMatchObject({ ok: true });
    expect(getLocation(created.location.id, storage)).toMatchObject({ active: true, archivedAt: null });
    const unused = createLocation(input("Unused marker", "other"), storage); expect(unused.ok).toBe(true); if (!unused.ok) return;
    expect(protectedDeleteLocation(unused.location.id, storage)).toEqual({ ok: true });
  });

  it("limits workforce and restricted locations to authorized participants", () => {
    const publicWork = createLocation(input("Packing shed", "storage", null, { access: { visibility: "workforce", allowedParticipantIds: [], safetySensitive: false } }), storage);
    const restricted = createLocation(input("Chemical store", "storage", null, { access: { visibility: "restricted", allowedParticipantIds: ["employee:allowed"], safetySensitive: true } }), storage);
    expect(publicWork.ok && restricted.ok).toBe(true); if (!publicWork.ok || !restricted.ok) return;
    expect(listLocations({ viewer: participant("owner:1", "owner") }, storage).map((item) => item.id)).toEqual(expect.arrayContaining([publicWork.location.id, restricted.location.id]));
    expect(listLocations({ viewer: participant("employee:other", "employee") }, storage)).toHaveLength(0);
    expect(listLocations({ viewer: participant("employee:other", "employee"), authorizedLocationIds: [publicWork.location.id] }, storage).map((item) => item.id)).toEqual([publicWork.location.id]);
    expect(listLocations({ viewer: participant("employee:allowed", "employee") }, storage).map((item) => item.id)).toEqual([restricted.location.id]);
  });
});
