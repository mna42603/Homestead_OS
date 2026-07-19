// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { GardenPage } from "./GardenPage";
import { LEGACY_GROWING_AREA_STORAGE_KEY, loadGrowingAreas } from "./growingAreaStorage";

afterEach(() => { document.body.innerHTML = ""; localStorage.clear(); });

function seedArea() {
  localStorage.setItem(LEGACY_GROWING_AREA_STORAGE_KEY, JSON.stringify([{ id: "demo-seed-growing-area", homesteadId: "demo", name: "Example Kitchen Beds", typeId: "wood-raised-bed", status: "active", dimensions: { length: 24, width: 4, depth: 12 }, quantity: 1, attributes: { "sun-exposure": "full-sun" }, userOverrides: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }]));
}

describe("Garden growing-area lifecycle UI", () => {
  it("renders at mobile width with named keyboard-dismissible edit controls and stable feedback targets", async () => {
    seedArea(); Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    expect(host.querySelector('[data-feedback-id="page.garden.root"]')).toBeTruthy();
    const edit = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Edit"))!;
    await act(async () => edit.click());
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.textContent).toContain("Edit Example Kitchen Beds");
    expect(dialog.querySelector('button[aria-label="Close growing-area form"]')).toBeTruthy();
    await act(async () => dialog.parentElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => root.unmount());
  });

  it("shows named confirmation and disables permanent deletion when dependencies exist", async () => {
    seedArea(); localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task", title: "Water beds", done: false, dueDate: "2099-01-01", source: "garden", sourceRecordId: "demo-seed-growing-area" }]));
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const remove = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Remove"))!;
    await act(async () => remove.click());
    const dialog = host.querySelector<HTMLElement>('[data-feedback-id="garden.dependency-dialog"]')!;
    expect(dialog.textContent).toContain("Remove Example Kitchen Beds?");
    expect(dialog.textContent).toContain("Task: Water beds");
    expect(dialog.querySelector<HTMLButtonElement>('[data-feedback-id="garden.area-delete"]')?.disabled).toBe(true);
    const cancel = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Cancel")!;
    await act(async () => cancel.click());
    expect(host.querySelector('[data-feedback-id="garden.dependency-dialog"]')).toBeNull();
    expect(loadGrowingAreas({ includeArchived: true }).map((area) => area.id)).toContain("demo-seed-growing-area");
    await act(async () => root.unmount());
  });

  it("shows explainable timing, missing-input warnings, and a keyboard-usable season selector", async () => {
    seedArea();
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    expect(host.querySelector('[data-feedback-id="garden.timing"]')).toBeTruthy();
    expect(host.textContent).toContain("complete");
    expect(host.textContent).toContain("Climate: unknown");
    expect(host.textContent).toContain("warning");
    const season = [...host.querySelectorAll("label")].find((label) => label.textContent?.includes("Planning season"))!.querySelector("select")!;
    await act(async () => { season.value = "fall"; season.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(season.value).toBe("fall");
    await act(async () => root.unmount());
  });
});
