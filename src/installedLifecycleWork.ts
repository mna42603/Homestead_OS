import { expect } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { createAsset, protectedDeleteAsset, loadAssets, updateAsset, retireAsset, restoreAsset } from "./assetStorage";
import { createGrowingArea, archiveGrowingArea, restoreGrowingArea, permanentlyDeleteGrowingArea, loadGrowingAreas } from "./growingAreaStorage";
import { createTask, archiveTask, restoreTask, removeTask, getTask } from "./taskRepository";
import { activeFarmContextId } from "./contextModel";

export async function exerciseInstalledLifecycles() {
  const asset = createAsset({ id: "acceptance-removable-asset", categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name: "Synthetic removable tractor", description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
  expect(asset.ok).toBe(true);
  await productionDataPlatform.flush();
  expect(protectedDeleteAsset("acceptance-removable-asset").ok).toBe(true);
  const historyAsset = createAsset({ ...(asset.ok ? asset.value : (() => { throw new Error("Missing synthetic asset"); })()), id: "acceptance-history-asset", name: "Synthetic history asset" });
  expect(historyAsset.ok).toBe(true);
  expect(updateAsset("acceptance-history-asset", { model: "Updated synthetic model" }, "Acceptance edit").ok).toBe(true);
  expect(retireAsset("acceptance-history-asset", "Acceptance archive").ok).toBe(true);
  expect(restoreAsset("acceptance-history-asset", "Acceptance restore").ok).toBe(true);
  expect(protectedDeleteAsset("acceptance-history-asset").ok).toBe(false);
  const area = createGrowingArea({ id: "acceptance-removable-area", homesteadId: activeFarmContextId(), name: "Synthetic minimal area", description: "", typeId: "wood-raised-bed", status: "active", shape: "rectangle", dimensions: {}, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, attributes: {}, tags: [], userOverrides: { detailsLater: true } });
  expect(area.ok).toBe(true);
  await productionDataPlatform.flush();
  expect(archiveGrowingArea("acceptance-removable-area").ok).toBe(true);
  expect(restoreGrowingArea("acceptance-removable-area").ok).toBe(true);
  expect(permanentlyDeleteGrowingArea("acceptance-removable-area", []).ok).toBe(true);
  createTask({ id: "acceptance-removable-task", title: "Synthetic removable task", done: false, source: "manual" });
  await productionDataPlatform.flush();
  archiveTask("acceptance-removable-task"); restoreTask("acceptance-removable-task");
  expect(removeTask("acceptance-removable-task").ok).toBe(true);
  await productionDataPlatform.flush();
  verifyInstalledLifecycles();
}

export function verifyInstalledLifecycles() {
  expect(loadAssets().some(asset => asset.id === "acceptance-removable-asset")).toBe(false);
  expect(loadAssets().find(asset => asset.id === "acceptance-history-asset")?.model).toBe("Updated synthetic model");
  expect(loadGrowingAreas({ includeArchived: true }).some(area => area.id === "acceptance-removable-area")).toBe(false);
  expect(getTask("acceptance-removable-task")).toBeNull();
}
