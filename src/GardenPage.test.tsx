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

async function openPlanning() {
  const disclosure = [...document.querySelectorAll("details")].find((item) => item.textContent?.includes("Beds, seasons"));
  if (disclosure && !disclosure.open) await act(async () => disclosure.querySelector("summary")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  if (disclosure) disclosure.open = true;
}

describe("Garden growing-area lifecycle UI", () => {
  it("shows the calm garden header and keeps planning tools reachable", async () => {
    seedArea();
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    expect(document.querySelector("h1")?.textContent).toBe("Garden");
    expect(document.body.textContent).toContain("Plant something");
    expect(document.body.textContent).toContain("Log note");
    expect(document.body.textContent).toContain("What's growing");
    await openPlanning();
    expect(document.body.textContent).toContain("Add growing area");
    await act(async () => root.unmount());
  });

  it("opens a short plant sheet with optional placement details collapsed", async () => {
    seedArea();
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const plant = [...document.querySelectorAll("button")].find((button) => button.textContent === "Plant something")!;
    await act(async () => plant.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']");
    expect(dialog?.textContent).toContain("What are you planting?");
    expect(dialog?.textContent).toContain("Where?");
    expect(dialog?.querySelector("details")?.hasAttribute("open")).toBe(false);
    expect(dialog?.textContent).toContain("Placement");
    expect(dialog?.textContent).toContain("Follow-on");
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector("[role='dialog']")).toBeNull();
    await act(async () => root.unmount());
  });

  it("closes the log note sheet with Escape", async () => {
    seedArea();
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const note = [...document.querySelectorAll("button")].find((button) => button.textContent === "Log note")!;
    await act(async () => note.click());
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Which planting?");
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector("[role='dialog']")).toBeNull();
    await act(async () => root.unmount());
  });

  it("replaces identical units with a mandatory named copy flow and a GPS map picker", async () => {
    seedArea();
    localStorage.setItem("hearthland.land.baseline.v1", JSON.stringify({ version: 1, center: { latitude: 33.12, longitude: -95.6, accuracyMeters: null, label: "Farm" }, bounds: { west: -95.7, south: 33.02, east: -95.5, north: 33.22 }, widthMiles: 1, imageUrl: "https://example.test/aerial.png", createdAt: "2026-07-19T00:00:00.000Z" }));
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    await openPlanning();
    for (const label of ["Planning season", "Last spring frost", "First fall frost"]) expect(document.querySelector(`button[aria-label="Help for ${label}"]`)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Identical units");
    const copy = document.querySelector<HTMLButtonElement>('[data-feedback-id="garden.area-copy"]')!;
    await act(async () => copy.click());
    const copyDialog = document.querySelector<HTMLElement>('[data-feedback-id="garden.copy-dialog"]')!;
    expect(copyDialog.querySelector('button[aria-label="Help for New growing-area name"]')).toBeTruthy();
    const copyName = copyDialog.querySelector<HTMLInputElement>('input[required]')!;
    const createCopy = [...copyDialog.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Create copy"))!;
    expect(createCopy.disabled).toBe(true);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(copyName, "North kitchen beds"); copyName.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(createCopy.disabled).toBe(false);
    await act(async () => createCopy.click());
    expect(loadGrowingAreas({ includeArchived: true }).map((area) => area.name)).toContain("North kitchen beds");
    const edit = document.querySelector<HTMLButtonElement>('[data-feedback-id="garden.area-edit"]')!;
    await act(async () => edit.click());
    const locationPicker = document.querySelector<HTMLElement>('[data-feedback-id="garden.location-picker"]')!;
    const capacity = document.querySelector<HTMLElement>(".calculation-card")!;
    const shapeField = [...document.querySelectorAll("label")].find((label) => label.querySelector(".field-heading")?.textContent?.startsWith("Shape"))!;
    expect(shapeField.querySelector("select")).toBeNull();
    expect(shapeField.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe("Rectangle");
    expect(locationPicker.querySelector(".garden-map-canvas")).toBeTruthy();
    for (const label of ["Mapped feature", "Latitude", "Longitude"]) expect(locationPicker.querySelector(`button[aria-label="Help for ${label}"]`)).toBeTruthy();
    expect(capacity.compareDocumentPosition(locationPicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.body.textContent).not.toContain("Farm Map/location ID");
    await act(async () => root.unmount());
  });

  it("uses icon-backed growing category and environment choices", async () => {
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const add = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Add growing area"))!;
    await act(async () => add.click());
    const categoryButtons = [...document.querySelectorAll<HTMLButtonElement>(".category-choices .choice-select")];
    expect(categoryButtons).toHaveLength(7);
    expect(categoryButtons.every((button) => button.querySelector("svg"))).toBe(true);
    const outdoor = categoryButtons.find((button) => button.textContent?.includes("Outdoor ground"))!;
    await act(async () => outdoor.click());
    const environmentButtons = [...document.querySelectorAll<HTMLButtonElement>(".type-choices .choice-select")];
    expect(environmentButtons.length).toBeGreaterThan(0);
    expect(environmentButtons.every((button) => button.querySelector("svg"))).toBe(true);
    const inGround = environmentButtons.find((button) => button.textContent?.includes("In-ground garden"))!;
    await act(async () => inGround.click());
    const later = [...document.querySelectorAll<HTMLLabelElement>("label")].find(label => label.textContent?.includes("Add measurements and growing conditions later"))!.querySelector<HTMLInputElement>("input")!;
    expect(later.checked).toBe(true);
    await act(async () => later.click());
    const labelFor = (name: string) => [...document.querySelectorAll("label")].find((label) => label.querySelector(".field-heading")?.textContent?.startsWith(name))!;
    expect(labelFor("Growing medium").querySelectorAll("option").length).toBeGreaterThan(1);
    expect(labelFor("Irrigation method").querySelectorAll("option").length).toBeGreaterThan(1);
    expect(labelFor("Water source").querySelectorAll("option").length).toBeGreaterThan(1);
    expect(document.querySelectorAll("fieldset legend")[0]?.textContent).toContain("Animal protection");
    expect(document.querySelectorAll("fieldset input[type=checkbox]").length).toBeGreaterThan(0);
    expect(document.querySelector('[data-field-id="notes"] textarea')).toBeTruthy();
    expect(document.querySelector('[data-field-id="trellis-support"]')).toBeTruthy();
    const conditionFields = [...document.querySelectorAll(".advanced-fields .garden-field")];
    expect(conditionFields.length).toBeGreaterThan(0);
    expect(conditionFields.every((field) => field.querySelector(".requirement") && field.querySelector(".help-trigger"))).toBe(true);
    expect([...document.querySelectorAll(".advanced-fields .requirement.required")].some((badge) => badge.parentElement?.textContent?.includes("Sun exposure"))).toBe(true);
    const sunHelp = document.querySelector<HTMLButtonElement>('button[aria-label="Help for Sun exposure"]')!;
    await act(async () => sunHelp.click());
    expect(document.querySelector('[role="note"]')?.textContent).toContain("matching crops");
    await act(async () => root.unmount());
  });

  it("closes the growing-area form from its visible close control", async () => {
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const add = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Add growing area"))!;
    await act(async () => add.click());
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="Close growing-area form"]')!;
    await act(async () => close.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => root.unmount());
  });

  it("renders at mobile width with named keyboard-dismissible edit controls and stable feedback targets", async () => {
    seedArea(); Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    expect(document.querySelector('[data-feedback-id="page.garden.root"]')).toBeTruthy();
    expect(document.querySelector(".area-facts")).toBeNull();
    expect(document.body.textContent).not.toContain("Stable ID");
    const edit = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Edit"))!;
    await act(async () => edit.click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.textContent).toContain("Edit Example Kitchen Beds");
    expect(dialog.querySelector('button[aria-label="Close growing-area form"]')).toBeTruthy();
    await act(async () => dialog.parentElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => root.unmount());
  });

  it("shows named confirmation and disables permanent deletion when dependencies exist", async () => {
    seedArea(); localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task", title: "Water beds", done: false, dueDate: "2099-01-01", source: "garden", sourceRecordId: "demo-seed-growing-area" }]));
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const remove = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Remove"))!;
    await act(async () => remove.click());
    const dialog = document.querySelector<HTMLElement>('[data-feedback-id="garden.dependency-dialog"]')!;
    expect(dialog.textContent).toContain("Remove Example Kitchen Beds?");
    expect(dialog.textContent).toContain("Task: Water beds");
    expect(dialog.querySelector<HTMLButtonElement>('[data-feedback-id="garden.area-delete"]')?.disabled).toBe(true);
    const cancel = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Cancel")!;
    await act(async () => cancel.click());
    expect(document.querySelector('[data-feedback-id="garden.dependency-dialog"]')).toBeNull();
    expect(loadGrowingAreas({ includeArchived: true }).map((area) => area.id)).toContain("demo-seed-growing-area");
    await act(async () => root.unmount());
  });

  it("provides a safe remove action on every growing-area row", async () => {
    seedArea();
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const rows = [...document.querySelectorAll(".area-row")];
    expect(rows).toHaveLength(1);
    const remove = rows[0].querySelector<HTMLButtonElement>('button[aria-label="Remove Example Kitchen Beds"]')!;
    expect(remove).toBeTruthy();
    await act(async () => remove.click());
    expect(document.querySelector('[data-feedback-id="garden.dependency-dialog"]')?.textContent).toContain("Remove Example Kitchen Beds?");
    await act(async () => root.unmount());
  });

  it("shows explainable timing, missing-input warnings, and a keyboard-usable season selector", async () => {
    seedArea();
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    expect(document.querySelector('[data-feedback-id="garden.timing"]')).toBeTruthy();
    expect(document.body.textContent).toContain("evidence");
    expect(document.body.textContent).toContain("Climate: unknown");
    expect(document.body.textContent).toContain("warning");
    const season = [...document.querySelectorAll("label")].find((label) => label.textContent?.includes("Planning season"))!.querySelector("select")!;
    expect([...season.options].map((option) => option.text)).toEqual(["Spring", "Fall"]);
    await act(async () => { season.value = "fall"; season.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(season.value).toBe("fall");
    await act(async () => root.unmount());
  });

  it("closes the Add a growing area dialog with Escape", async () => {
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenPage />));
    const add = document.querySelector<HTMLButtonElement>('[data-feedback-id="page.garden.primary-action"]')!;
    await act(async () => add.click());
    expect(document.querySelector('[data-feedback-id="garden.form"]')?.textContent).toContain("Add a growing area");
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector('[data-feedback-id="garden.form"]')).toBeNull();
    await act(async () => root.unmount());
  });
});
