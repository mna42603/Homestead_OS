// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { createAsset, type AssetInput } from "./assetStorage";
import * as localApi from "./localApi";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { AssetWorkspace } from "./AssetWorkspace";

const owner = { id: "owner:1", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345678", permissions: { property: "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" } as const;
const employee = { ...owner, id: "employee:1", username: "worker", display_name: "Worker", role: "employee" as const, permissions: { property: "view" } };
const input = (name: string): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name, description: "Field tractor", assetTag: "T-1", manufacturer: "Deere", model: "4020", serialNumber: "SN-1", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "2020-01-01", acquisitionVendor: "Dealer", inServiceDate: "2020-01-02", acquisitionCostCents: 5000000, currentEstimatedValueCents: 3000000, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = ""; window.innerWidth = 390; initializeContextAuthority(localStorage); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); });

describe("asset workspace", () => {
  it("provides mobile-usable manager list, filters, create, detail, and lifecycle controls", async () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner)); createAsset(input("Blue tractor"));
    await act(async () => root.render(<AssetWorkspace />));
    expect(host.textContent).toContain("Blue tractor"); const asset = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Blue tractor"))!; await act(async () => asset.click()); expect(host.textContent).toContain("Restricted ownership & acquisition"); expect(host.textContent).toContain("$50000.00");
    const tasks = host.querySelector<HTMLAnchorElement>('a[href="#tasks"]'); expect(tasks?.textContent).toContain("Open Tasks"); expect(host.textContent).not.toContain("Available in #7");
    expect([...host.querySelectorAll("input,select,textarea")].every((control) => Boolean(control.closest("label")))).toBe(true);
    expect([...host.querySelectorAll("button")].every((button) => Boolean(button.textContent?.trim() || button.getAttribute("aria-label")))).toBe(true);
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Add asset"))!; await act(async () => add.click());
    expect(host.textContent).toContain("Add farm asset"); expect(host.querySelector(".asset-editor")).toBeTruthy();
  });

  it("does not expose inventory or manager/financial controls to an unassigned workforce user", async () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner)); createAsset(input("Restricted tractor")); sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(employee));
    await act(async () => root.render(<AssetWorkspace />));
    expect(host.textContent).not.toContain("Restricted tractor"); expect(host.textContent).not.toContain("Dealer"); expect(host.textContent).not.toContain("Add asset"); expect(host.textContent).toContain("No assets are assigned to you yet.");
  });
});


it("loads and protects asset documents using the canonical accounting owner", async () => {
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
  const asset = createAsset(input("Document tractor"));
  if (!asset.ok) throw new Error("Fixture asset failed");
  const request = vi.spyOn(localApi, "localApiRequest").mockResolvedValue([{ id: "doc:manual", fileName: "manual.txt", byteLength: 12 }]);
  const oldState = productionDataPlatform.state;
  try {
    await act(async () => root.render(<AssetWorkspace />));
    await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent?.includes("Document tractor"))!.click());
    const url = `/api/documents?owner=accounting&record_id=${encodeURIComponent(asset.value.id)}`;
    expect(request).toHaveBeenCalledWith(url);
    expect(host.textContent).toContain("manual.txt");
    expect(host.textContent).not.toContain("Documents 0");
    request.mockClear();
    productionDataPlatform.state = "authoritative";
    await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Delete unused")!.click());
    expect(request).toHaveBeenCalledWith(url);
    expect(host.textContent).toContain("Asset is protected by shared documents");
  } finally {
    productionDataPlatform.state = oldState;
    request.mockRestore();
  }
});
