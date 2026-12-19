// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { createLocation, type LocationInput } from "./landModel";
import { createAsset, type AssetInput } from "./assetStorage";
import { createTask } from "./taskRepository";
import { TodoPage } from "./TodoPage";

const account = { id: "owner", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345", permissions: { "*": "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" } as const;
const locationInput: LocationInput = { householdId: null, type: "barn", subtype: "", name: "Machine shed", description: "", active: true, geometryKind: "logical", geometry: null, accuracyMeters: null, parentId: null, aliases: [], access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: "" };
const assetInput = (locationId: string): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name: "Blue tractor", description: "", assetTag: "T-1", manufacturer: "Deere", model: "4020", serialNumber: "SN", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: locationId, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = ""; window.innerWidth = 390; initializeContextAuthority(localStorage); sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(account)); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); });

describe("Task linked work UI", () => {
  it("returns focus to the task opener when task details close by button or Escape", async () => {
    createTask({ id: "task:focus", occurrenceId: "task:focus:occ", title: "Restore task focus", done: false, assigneeIds: [] });
    await act(async () => root.render(<TodoPage />));
    const taskButton = [...document.querySelectorAll<HTMLButtonElement>(".task-open")].find((button) => button.textContent?.includes("Restore task focus"))!;
    await act(async () => taskButton.click());
    const close = document.querySelector<HTMLButtonElement>('[aria-label="Close task details"]')!;
    const dialog = document.querySelector<HTMLElement>('.task-detail[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("task-detail-title");
    expect(document.getElementById("task-detail-title")?.textContent).toBe("Restore task focus");
    expect(document.activeElement).toBe(close);
    await act(async () => close.click());
    expect(document.activeElement).toBe(taskButton);
    await act(async () => taskButton.click());
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.activeElement).toBe(taskButton);
  });

  it("labels the task form and dismisses it with Escape back to its trigger", async () => {
    await act(async () => root.render(<TodoPage />));
    const addTask = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Create task"))!;

    await act(async () => addTask.click());
    const dialog = document.querySelector<HTMLElement>('.task-form[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("task-form-title");
    expect(document.getElementById("task-form-title")?.textContent).toBe("Plan the work");

    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector(".task-form")).toBeNull();
    expect(document.activeElement).toBe(addTask);
  });

  it("shows consistent field context, history routes, filters, and create/edit controls on mobile", async () => {
    const location = createLocation(locationInput); expect(location.ok).toBe(true); if (!location.ok) return; const asset = createAsset(assetInput(location.location.id)); expect(asset.ok).toBe(true); if (!asset.ok) return;
    createTask({ id: "task:linked", occurrenceId: "task:linked:occ", title: "Inspect tractor", done: false, primaryAssetId: asset.value.id, assigneeIds: [], workInstructions: "Check fluids", safetyNotes: "Lower loader", accessNotes: "Use east door", requiredEquipment: ["gloves"] });
    await act(async () => root.render(<TodoPage />));
    expect(document.body.textContent).toContain("Blue tractor"); expect(document.body.textContent).toContain("Machine shed"); expect(document.querySelector('[aria-label="Filter by asset"]')).toBeTruthy(); expect(document.querySelector('[aria-label="Filter by location"]')).toBeTruthy();
    const taskButton = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Inspect tractor"))!; await act(async () => taskButton.click());
    expect(document.body.textContent).toContain("Field context"); expect(document.body.textContent).toContain("Check fluids"); expect(document.body.textContent).toContain("Lower loader"); expect(document.body.textContent).toContain("Open asset"); expect(document.body.textContent).toContain("Open map");
    const edit = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Edit")!; await act(async () => edit.click());
    expect(document.body.textContent).toContain("Start with the work and when it needs attention."); expect(document.body.textContent).toContain("Required"); const advanced = document.querySelector<HTMLDetailsElement>("details.task-form-advanced"); expect(advanced?.open).toBe(false); expect(advanced?.querySelector("summary")?.textContent).toContain("More planning options"); expect(document.body.textContent).toContain("Primary asset"); expect(document.body.textContent).toContain("Related assets"); expect(document.body.textContent).toContain("Location override"); expect(document.body.textContent).toContain("Required equipment");
    expect([...document.querySelectorAll(".task-form .form-grid input,.task-form .form-grid select,.task-form .form-grid textarea")].every((control) => Boolean(control.closest("label") || control.getAttribute("aria-label")))).toBe(true);
  });

  it("distinguishes an empty task list from a filter with no matches", async () => {
    await act(async () => root.render(<TodoPage />));
    expect(document.querySelector('[data-state="empty"]')?.textContent).toContain("No active tasks yet");
    expect(document.querySelector('[data-state="empty"]')?.textContent).toContain("Create task");
    const category = document.querySelector<HTMLSelectElement>(".task-filterbar select")!;
    await act(async () => { category.value = "maintenance"; category.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(document.querySelector('[data-state="filtered"]')?.textContent).toContain("No tasks match these filters");
    const clear = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Clear filters")!;
    await act(async () => clear.click());
    expect(document.querySelector('[data-state="empty"]')?.textContent).toContain("No active tasks yet");
  });});
