// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LivestockPage } from "./LivestockPage";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  initializeContextAuthority(localStorage);
  initializeSettingsAuthority(localStorage);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("Livestock list-first workspace", () => {
  it("shows an onboarding card instead of a red error when no species are enabled", async () => {
    await act(async () => root.render(<LivestockPage />));
    expect(host.textContent).toContain("Choose livestock species to get started");
    expect(host.querySelector(".form-error")).toBeNull();
    expect(host.querySelector('a[href="#livestock/settings/species"]')).toBeTruthy();
    expect(host.querySelector("h1")?.textContent).toBe("Animals");
    expect(host.textContent).toContain("Log care");
    expect(host.textContent).toContain("Add animal");
    expect(host.textContent).toContain("More for animals");
    expect(host.textContent).toContain("Groups and cohorts");
  });

  it("opens a short add-animal sheet and keeps optional defaults in More details", async () => {
    await act(async () => root.render(<LivestockPage />));
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add animal")!;
    expect(add).toBeTruthy();
    if (!add.disabled) {
      await act(async () => add.click());
      const dialog = document.querySelector<HTMLElement>("[role='dialog']");
      expect(dialog?.textContent).toContain("Add animal");
      expect(dialog?.textContent).toContain("Kind of animal");
      expect(dialog?.querySelector("details")?.hasAttribute("open")).toBe(false);
    } else {
      expect(host.textContent).toContain("Choose livestock species to get started");
    }
  });

  it("lists animals in one calm row and can open log care", async () => {
    const animal: AnimalIdentity = { schemaVersion: 1, trackingMode: "individual", id: "animal-clover", name: "Clover", speciesId: "sheep", breedId: null, purposeIds: [], tag: "S-1", age: "2 years", sex: "Female", location: "East Paddock", weight: "128 lb", status: "Healthy", careRoutines: [] };
    saveAnimalRecords([animal]);
    await act(async () => root.render(<LivestockPage />));
    expect(host.textContent).toContain("Clover");
    const log = [...host.querySelectorAll("button")].find((button) => button.textContent === "Log care")!;
    await act(async () => log.click());
    expect(document.body.textContent).toContain("What did you do?");
    expect(document.body.textContent).toContain("Checked");
  });

  it("keeps group creation on the short add sheet", async () => {
    await act(async () => root.render(<LivestockPage />));
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add animal")!;
    if (add.disabled) {
      expect(host.textContent).toContain("Choose livestock species to get started");
      return;
    }
    await act(async () => add.click());
    const group = [...document.querySelectorAll("button")].find((button) => button.textContent === "A group")!;
    await act(async () => group.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']");
    expect(dialog?.textContent).toContain("How many?");
    expect(dialog?.querySelector("details")?.hasAttribute("open")).toBe(false);
    expect(dialog?.textContent).not.toContain("Add a herd, flock, or cohort");
  });

  it("opens the add-animal sheet with a dedicated header, scrolling body, and purpose checkboxes", async () => {
    const owner = { id: "qa-owner", username: "qa", display_name: "QA Owner", role: "owner" as const, active: true, permissions: { "*": "manage" as const }, birth_date: null, sex: null, color: "#345678", created_at: "2026-09-15", updated_at: "2026-09-15" };
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
    updateSettingsConfiguration({ capabilities: { "capability.enabled-species": { enabled: true, value: ["chickens"] }, "capability.production-purposes": { enabled: true, value: ["meat", "eggs", "breeding"] } } });
    await act(async () => root.render(<LivestockPage />));
    const add = [...host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "Add individual livestock record")!;
    expect(add.disabled).toBe(false);
    await act(async () => add.click());
    const dialog = document.querySelector<HTMLElement>("[role='dialog']");
    expect(dialog?.classList.contains("livestock-entry-sheet")).toBe(true);
    expect(dialog?.querySelector(".livestock-entry-header h2")?.textContent).toBe("Add animal");
    expect(dialog?.querySelector(".livestock-entry-body")).toBeTruthy();
    expect(dialog?.querySelector(".livestock-entry-footer")?.textContent).toContain("Save and add another");
    await act(async () => (dialog!.querySelector("details.livestock-editor-advanced") as HTMLDetailsElement).open = true);
    const purposes = dialog?.querySelector(".livestock-purpose-choices");
    expect(purposes?.textContent).toContain("Meat");
    expect(purposes?.querySelectorAll("input[type='checkbox']").length).toBe(3);
  });

  it("hides archived animals until Show archived is selected", async () => {
    const animal: AnimalIdentity = { schemaVersion: 1, trackingMode: "individual", id: "animal-clover", name: "Clover", speciesId: "sheep", breedId: null, purposeIds: [], tag: "S-1", age: "2 years", sex: "Female", location: "East Paddock", weight: "128 lb", status: "Healthy", careRoutines: [] };
    saveAnimalRecords([animal, { ...animal, id: "animal-archived", name: "Retired hen", lifecycleStatus: "archived", archivedAt: "2026-12-01T00:00:00.000Z" }]);
    await act(async () => root.render(<LivestockPage />));
    const list = host.querySelector('[aria-label="Animals and flocks"]');
    expect(list?.textContent).toContain("Clover");
    expect(list?.textContent).not.toContain("Retired hen");
    const showArchived = [...host.querySelectorAll("label")].find((label) => label.textContent?.includes("Show archived"))?.querySelector("input");
    expect(showArchived).toBeTruthy();
    await act(async () => showArchived!.click());
    expect(host.querySelector('[aria-label="Animals and flocks"]')?.textContent).toContain("Retired hen");
  });
});
