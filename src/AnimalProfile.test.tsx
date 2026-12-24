// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnimalProfile } from "./AnimalProfile";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { loadAnimalRecords, saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

const hen = (overrides: Partial<AnimalIdentity> = {}): AnimalIdentity => ({
  schemaVersion: 1, trackingMode: "individual", id: "animal-clover", name: "Clover", speciesId: "chickens",
  breedId: null, purposeIds: [], tag: "C-1", age: "1 year", sex: "Female", location: "Coop", weight: "6 lb", status: "Healthy",
  ...overrides,
});

const owner = { id: "owner", username: "owner", display_name: "Owner", role: "owner", permissions: { "*": "manage" }, active: true };
const viewer = { id: "employee:1", username: "worker", display_name: "Worker", role: "employee", birth_date: null, sex: null, color: "#345678", permissions: { livestock: "view" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  initializeContextAuthority(localStorage);
  initializeSettingsAuthority(localStorage);
  updateSettingsConfiguration({ capabilities: { "capability.enabled-species": { enabled: true, value: ["chickens", "sheep"] } } }, localStorage);
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
  sessionStorage.setItem("hearthland.open-animal", "animal-clover");
  saveAnimalRecords([hen(), hen({ id: "animal-pip", name: "Pip", tag: "C-2" })]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

async function renderProfile() {
  await act(async () => root.render(<AnimalProfile />));
}

describe("Animal profile edit, status, and remove", () => {
  it("renames an animal and refreshes the profile heading", async () => {
    await renderProfile();
    expect(host.textContent).toContain("Clover");
    const edit = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Edit"))!;
    await act(async () => edit.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']")!;
    expect(dialog.textContent).toContain("Edit Clover");
    const name = dialog.querySelector<HTMLInputElement>('input[aria-label="Animal name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Clover Mae");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Save")!;
    await act(async () => save.click());
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(host.textContent).toContain("Clover Mae");
    expect(loadAnimalRecords().find((animal) => animal.id === "animal-clover")?.name).toBe("Clover Mae");
  });

  it("saves an edit when Enter submits the edit form", async () => {
    await renderProfile();
    const edit = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Edit"))!;
    await act(async () => edit.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']")!;
    const form = dialog.querySelector("form")!;
    const name = dialog.querySelector<HTMLInputElement>('input[aria-label="Animal name"]')!;
    const save = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Save")!;
    expect(form).toBeTruthy();
    expect(save.getAttribute("type")).toBe("submit");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Clover Enter");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => form.requestSubmit());
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(loadAnimalRecords().find((animal) => animal.id === "animal-clover")?.name).toBe("Clover Enter");
  });

  it("changes lifecycle status from the profile", async () => {
    await renderProfile();
    const status = host.querySelector<HTMLSelectElement>('select[aria-label="Change status for Clover"]')!;
    await act(async () => {
      status.value = "sold";
      status.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(loadAnimalRecords().find((animal) => animal.id === "animal-clover")?.lifecycleStatus).toBe("sold");
    expect(host.textContent).toContain("Sold");
  });

  it("cancels remove without deleting, then archives after confirmation", async () => {
    await renderProfile();
    const remove = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Remove"))!;
    await act(async () => remove.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']")!;
    expect(dialog.textContent).toContain("Remove Clover?");
    const cancel = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Cancel")!;
    await act(async () => cancel.click());
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(loadAnimalRecords().some((animal) => animal.id === "animal-clover")).toBe(true);
    await act(async () => remove.click());
    const archive = document.querySelector<HTMLButtonElement>('button[aria-label="Archive Clover"]')!;
    await act(async () => archive.click());
    expect(loadAnimalRecords().find((animal) => animal.id === "animal-clover")?.lifecycleStatus).toBe("archived");
    expect(host.textContent).toContain("Archived");
  });

  it("permanently deletes an unused animal after confirmation", async () => {
    await renderProfile();
    const remove = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Remove"))!;
    await act(async () => remove.click());
    const del = document.querySelector<HTMLButtonElement>('button[aria-label="Delete permanently Clover"]')!;
    expect(del.disabled).toBe(false);
    await act(async () => del.click());
    expect(loadAnimalRecords().some((animal) => animal.id === "animal-clover")).toBe(false);
    expect(host.querySelector(".animal-picker")?.textContent).toContain("Pip");
    expect(host.querySelector(".animal-picker")?.textContent).not.toContain("Clover");
    expect(host.querySelector(".animal-detail-panel h2")?.textContent).toBe("Pip");
  });

  it("shows a visible name error when Save is clicked with an empty name", async () => {
    await renderProfile();
    const edit = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Edit"))!;
    await act(async () => edit.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']")!;
    const name = dialog.querySelector<HTMLInputElement>('input[aria-label="Animal name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Save")!;
    await act(async () => save.click());
    const alert = dialog.querySelector<HTMLElement>("[role='alert']")!;
    expect(alert.textContent).toContain("name or working label is required");
    expect(dialog.querySelector("h2")?.nextElementSibling).toBe(alert);
  });

  it("closes the edit and remove sheets with Escape", async () => {
    await renderProfile();
    const edit = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Edit"))!;
    await act(async () => edit.click());
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Edit Clover");
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector("[role='dialog']")).toBeNull();
    const remove = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Remove"))!;
    await act(async () => remove.click());
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Remove Clover?");
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector("[role='dialog']")).toBeNull();
  });

  it("shows only a generic health-records label to managers without health permission", async () => {
    const manager = { id: "employee:manager", username: "manager", display_name: "Livestock manager", role: "employee", birth_date: null, sex: null, color: "#345678", permissions: { livestock: "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(manager));
    localStorage.setItem("homestead.livestock.health.v1", JSON.stringify([{ id: "health-1", kind: "medication", target: { type: "animal", ids: ["animal-clover"] } }]));
    await renderProfile();
    const remove = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Remove"))!;
    await act(async () => remove.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']")!;
    expect(dialog.textContent).toContain("Health records");
    expect(dialog.textContent).not.toContain("medication");
  });

  it("hides edit, status, and remove controls from a restricted viewer", async () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(viewer));
    await renderProfile();
    expect(host.textContent).toContain("Clover");
    expect([...host.querySelectorAll("button")].some((button) => button.textContent?.includes("Edit") || button.textContent?.includes("Remove"))).toBe(false);
    expect(host.querySelector('select[aria-label="Change status for Clover"]')).toBeNull();
    expect(host.textContent).not.toContain("Add general record");
  });
});
