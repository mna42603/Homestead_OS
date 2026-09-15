// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { LivestockCarePanel } from "./LivestockCarePanel";
import { createLivestockCareRoutine } from "./livestockCareRoutines";

const animal: AnimalIdentity = {
  schemaVersion: 1, trackingMode: "individual", id: "care-dialog-animal", name: "Hazel",
  speciesId: "goats", breedId: null, purposeIds: ["milk"], tag: "H-1", age: "3 years",
  sex: "Female", location: "North pasture", weight: "120 lb", status: "Healthy", careRoutines: [],
};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  saveAnimalRecords([animal], localStorage);
  document.body.innerHTML = "";
  host = document.createElement("div");
  host.id = "root";
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => root.unmount());

describe("Livestock care routine editor", () => {
  it("enables care for the first animal added while the workspace is open", async () => {
    saveAnimalRecords([], localStorage);
    await act(async () => root.render(<LivestockCarePanel />));
    const add = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Add routine"))!;
    expect(add().disabled).toBe(true);
    saveAnimalRecords([animal], localStorage);
    await act(async () => root.render(<LivestockCarePanel />));
    expect(add().disabled).toBe(false);
    await act(async () => add().click());
    expect(document.body.querySelector('[aria-labelledby="livestock-care-routine-title"]')).toBeTruthy();
  });
  it("names compact routine actions and keeps the enable action working", async () => {
    createLivestockCareRoutine({ type: "animal", id: animal.id }, {
      id: "hazel-care", kind: "inspection", title: "Hazel morning check", description: "",
      dueDate: "2026-08-01", time: "", recurrence: "none", intervalDays: null,
      recurrenceEndDate: null, recurrenceCount: null, reminderMinutes: null, assigneeIds: [],
      outputType: "actionable", visibility: "household", verificationRequired: false,
    });
    await act(async () => root.render(<LivestockCarePanel />));

    expect(host.querySelector('[aria-label="Edit Hazel morning check"]')).toBeTruthy();
    const toggle = host.querySelector<HTMLButtonElement>('[aria-label="Disable Hazel morning check"]')!;
    expect(host.querySelector('[aria-label="Delete Hazel morning check"]')).toBeTruthy();

    await act(async () => toggle.click());
    expect(host.querySelector('[aria-label="Enable Hazel morning check"]')).toBeTruthy();
  });

  it("uses the shared labelled dialog and returns focus after Escape", async () => {
    await act(async () => root.render(<LivestockCarePanel />));
    const addRoutine = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add routine"))!;
    addRoutine.focus();

    await act(async () => { addRoutine.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const dialog = document.body.querySelector<HTMLElement>(".care-form[role='dialog']")!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("livestock-care-routine-title");
    expect(document.getElementById("livestock-care-routine-title")?.textContent).toBe("Add care routine");
    expect(dialog.querySelector('[aria-label="Close care routine editor"]')).toBeTruthy();

    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(document.body.querySelector(".care-form")).toBeNull();
    expect(document.activeElement).toBe(addRoutine);
  });
});
