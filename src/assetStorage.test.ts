import { beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { createLocation, type LocationInput } from "./landModel";
import { assetStorageKeys, createAsset, findAssetBySource, initializeAssetRepository, listAssets, protectedDeleteAsset, restoreAsset, retireAsset, updateAsset, type AssetInput } from "./assetStorage";
import type { Participant, ParticipantType } from "./participants";
import { assetRegistry } from "./assetConfig";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem"> { values = new Map<string, string>(); writes = 0; getItem(key: string) { return this.values.get(key) ?? null; } setItem(key: string, value: string) { this.writes++; this.values.set(key, value); } }
let storage: MemoryStorage;
beforeEach(() => { storage = new MemoryStorage(); initializeContextAuthority(storage); });
const locationInput = (name: string): LocationInput => ({ householdId: null, type: "barn", subtype: "", name, description: "", active: true, geometryKind: "logical", geometry: null, accuracyMeters: null, parentId: null, aliases: [], access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: "" });
const input = (name: string, extra: Partial<AssetInput> = {}): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name, description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [], ...extra });
const participant = (id: string, type: ParticipantType): Participant => ({ id, accountId: id, displayName: id, color: "#000", type, active: true, updatedAt: "2026-01-01", inactiveLabel: id });

describe("asset repository", () => {
  it.each([
    ["hearthland.property.maintenance.v1", { plans: [{ assetId: "protected-asset" }], history: [], readings: [] }],
    ["hearthland.property.maintenance.v1", { plans: [], history: [{ assetId: "protected-asset" }], readings: [] }],
    ["homestead.chores.v1", [{ primaryAssetId: "protected-asset", done: true }]],
    ["homestead.livestock.groups.v1", [{ housingAssetIds: ["protected-asset"] }]],
  ])("protects operational references in %s", (key, records) => {
    const created = createAsset(input("Used asset", { id: "protected-asset" }), storage);
    expect(created.ok).toBe(true);
    storage.setItem(key as string, JSON.stringify(records));
    expect(protectedDeleteAsset("protected-asset", storage)).toMatchObject({ ok: false, error: { code: "protected" } });
    expect(listAssets({}, storage).some(asset => asset.id === "protected-asset")).toBe(true);
  });

  it.each(assetRegistry.types)("creates, edits, retires, restores, and removes $id", type => {
    const result = createAsset(input(`Synthetic ${type.name}`, { categoryId: type.categoryId, subtypeId: type.id, assetTypeId: type.id }), storage);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Asset creation failed");
    const id = result.value.id;
    expect(updateAsset(id, { name: `Edited ${type.name}` }, "Synthetic edit", storage).ok).toBe(true);
    expect(retireAsset(id, "Synthetic retirement", storage).ok).toBe(true);
    expect(restoreAsset(id, "Synthetic restore", storage).ok).toBe(true);
    expect(protectedDeleteAsset(id, storage)).toMatchObject({ ok: false, error: { code: "protected" } });
    expect(listAssets({}, storage).some(asset => asset.id === id)).toBe(true);
    const removable = createAsset(input(`Unused ${type.name}`, { categoryId: type.categoryId, subtypeId: type.id, assetTypeId: type.id }), storage);
    if (!removable.ok) throw new Error("Unused asset creation failed");
    expect(protectedDeleteAsset(removable.value.id, storage).ok).toBe(true);
    expect(listAssets({}, storage).some(asset => asset.id === removable.value.id)).toBe(false);
  });
  it.each(assetRegistry.ownership)("persists ownership option $id", option => {
    const result = createAsset(input(`Synthetic ${option.id}`, { ownershipStatus: option.id }), storage);
    expect(result).toMatchObject({ ok: true, value: { ownershipStatus: option.id } });
  });
  it.each(assetRegistry.lifecycle)("persists lifecycle option $id", option => {
    const result = createAsset(input(`Synthetic ${option.id}`, { lifecycleStatus: option.id }), storage);
    expect(result).toMatchObject({ ok: true, value: { lifecycleStatus: option.id } });
  });
  it("idempotently migrates current and legacy Property records without shadow duplicates", () => {
    storage.setItem(assetStorageKeys.assets, JSON.stringify([{ id: "asset-existing", homesteadId: "local", assetTypeId: "utility-tractor", name: "Existing tractor", attributes: { model: "4020" } }]));
    storage.setItem(assetStorageKeys.legacyEquipment, JSON.stringify([{ id: 12, name: "Old tractor", kind: "tractor", makeModel: "Ford 8N", serialNumber: "SN-12" }, { id: "asset-existing", name: "Duplicate", kind: "tractor", makeModel: "", serialNumber: "" }]));
    const first = initializeAssetRepository(storage), saved = storage.getItem(assetStorageKeys.assets), second = initializeAssetRepository(storage);
    expect(first.migrated).toBe(true); expect(first.assets.map((asset) => asset.id)).toEqual(["asset-existing", "12"]);
    expect(first.assets[1]).toMatchObject({ source: { owner: "legacy-property-equipment", recordId: "12" }, model: "Ford 8N", serialNumber: "SN-12" });
    expect(second.migrated).toBe(false); expect(storage.getItem(assetStorageKeys.assets)).toBe(saved);
  });

  it("keeps normal asset queries side-effect-free until explicit initialization", () => {
    storage.setItem(assetStorageKeys.legacyEquipment, JSON.stringify([{ id: "legacy", name: "Legacy tractor", kind: "tractor" }]));
    const writes = storage.writes;
    expect(listAssets({}, storage)).toHaveLength(1);
    expect(storage.writes).toBe(writes);
    expect(initializeAssetRepository(storage).migrated).toBe(true);
    expect(storage.writes).toBe(writes + 1);
  });

  it("keeps stable identity while changing names, serials, VINs, condition, and location", () => {
    const location = createLocation(locationInput("Main barn"), storage); expect(location.ok).toBe(true); if (!location.ok) return;
    const created = createAsset(input("Blue tractor", { serialNumber: "OLD", vin: "VIN-1" }), storage); expect(created.ok).toBe(true); if (!created.ok) return;
    const updated = updateAsset(created.value.id, { name: "Utility tractor", serialNumber: "CORRECTED", vin: "VIN-2", conditionRating: "fair", currentLocationId: location.location.id }, "Inspection and correction.", storage);
    expect(updated.ok).toBe(true); if (!updated.ok) return;
    expect(updated.value).toMatchObject({ id: created.value.id, name: "Utility tractor", serialNumber: "CORRECTED", vin: "VIN-2", currentLocationId: location.location.id });
    expect(updated.value.history[0].snapshot).toMatchObject({ name: "Blue tractor", conditionRating: "good", currentLocationId: null });
  });

  it("validates configured types, stable locations, source uniqueness, and hierarchy cycles", () => {
    expect(createAsset(input("Bad type", { assetTypeId: "not-configured" }), storage)).toMatchObject({ ok: false, error: { code: "invalid-type" } });
    expect(createAsset(input("Bad location", { currentLocationId: "location:missing" }), storage)).toMatchObject({ ok: false, error: { code: "invalid-location" } });
    const parent = createAsset(input("Tractor", { source: { owner: "inventory-import", recordId: "row-1" } }), storage); expect(parent.ok).toBe(true); if (!parent.ok) return;
    expect(createAsset(input("Duplicate source", { source: { owner: "inventory-import", recordId: "row-1" } }), storage)).toMatchObject({ ok: false, error: { code: "duplicate-source" } });
    expect(findAssetBySource("inventory-import", "row-1", storage)?.id).toBe(parent.value.id);
    const child = createAsset(input("Loader", { assetTypeId: "front-end-loader", subtypeId: "front-end-loader", parentAssetId: parent.value.id, relationshipType: "attached-to" }), storage); expect(child.ok).toBe(true); if (!child.ok) return;
    expect(updateAsset(parent.value.id, { parentAssetId: child.value.id }, "Invalid cycle", storage)).toMatchObject({ ok: false, error: { code: "hierarchy-cycle" } });
  });

  it("retires and restores with history while protected deletion preserves references", () => {
    const created = createAsset(input("Hay wagon"), storage); expect(created.ok).toBe(true); if (!created.ok) return;
    storage.setItem(assetStorageKeys.expenses, JSON.stringify([{ id: "expense", homesteadId: "local", allocations: [{ assetId: created.value.id }] }]));
    expect(retireAsset(created.value.id, "Sold", storage)).toMatchObject({ ok: true, value: { lifecycleStatus: "retired", archivedAt: expect.any(String) } });
    expect(protectedDeleteAsset(created.value.id, storage)).toMatchObject({ ok: false, error: { code: "protected" } });
    expect(restoreAsset(created.value.id, "Sale reversed", storage)).toMatchObject({ ok: true, value: { lifecycleStatus: "active", archivedAt: null } });
    const unused = createAsset(input("Unused hand tool", { assetTypeId: "hand-tool", subtypeId: "hand-tool" }), storage); expect(unused.ok).toBe(true); if (!unused.ok) return;
    expect(protectedDeleteAsset(unused.value.id, storage)).toMatchObject({ ok: true, value: { id: unused.value.id } });
  });

  it("filters assets and limits workforce records while redacting restricted details", () => {
    const tractor = createAsset(input("Tractor", { acquisitionVendor: "Dealer", acquisitionCostCents: 5000000 }), storage); const barn = createAsset(input("Barn", { assetTypeId: "barn", subtypeId: "barn", acquisitionVendor: "Builder", acquisitionCostCents: 8000000 }), storage);
    expect(tractor.ok && barn.ok).toBe(true); if (!tractor.ok || !barn.ok) return;
    expect(listAssets({ categoryId: "buildings" }, storage).map((asset) => asset.id)).toEqual([barn.value.id]);
    expect(listAssets({ viewer: participant("employee:1", "employee") }, storage)).toHaveLength(0);
    const work = listAssets({ viewer: participant("employee:1", "employee"), authorizedAssetIds: [tractor.value.id] }, storage);
    expect(work).toMatchObject([{ id: tractor.value.id, ownershipStatus: "restricted", acquisitionVendor: "", acquisitionCostCents: null }]);
    expect(listAssets({ viewer: participant("child:1", "dependent") }, storage)[0]).toMatchObject({ ownershipStatus: "restricted", acquisitionVendor: "", acquisitionCostCents: null });
    expect(listAssets({ viewer: participant("owner:1", "owner") }, storage)[0]).toMatchObject({ acquisitionVendor: "Dealer", acquisitionCostCents: 5000000 });
  });
});
