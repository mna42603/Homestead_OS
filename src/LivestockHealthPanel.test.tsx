// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { LivestockHealthPanel } from "./LivestockHealthPanel";

const animal: AnimalIdentity = { schemaVersion: 1, trackingMode: "individual", id: "health-dialog-animal", name: "Hazel", speciesId: "goats", breedId: null, purposeIds: [], tag: "H-1", age: "3 years", sex: "Female", location: "Barn", weight: "120 lb", status: "Healthy", careRoutines: [] };
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify({ id: "owner", username: "owner", display_name: "Owner", role: "owner", permissions: { "*": "manage" }, active: true })); saveAnimalRecords([animal]); document.body.innerHTML = ""; host = document.createElement("div"); host.id = "root"; document.body.append(host); root = createRoot(host); });
afterEach(() => root.unmount());
describe("Livestock health editor", () => { it("is labelled and dismisses with Escape", async () => { await act(async () => root.render(<LivestockHealthPanel />)); const trigger = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add health record"))!; trigger.focus(); await act(async () => { trigger.click(); await new Promise(resolve => setTimeout(resolve, 0)); }); const dialog = document.body.querySelector<HTMLElement>(".health-form[role='dialog']")!; expect(dialog.getAttribute("aria-modal")).toBe("true"); expect(dialog.getAttribute("aria-labelledby")).toBe("livestock-health-record-title"); expect(document.getElementById("livestock-health-record-title")?.textContent).toBe("Add immutable health record"); await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await new Promise(resolve => setTimeout(resolve, 0)); }); expect(document.body.querySelector(".health-form")).toBeNull(); expect(document.activeElement).toBe(trigger); });
  it("lets a symptoms record save from Symptoms and explains a blocked save", async () => {
    await act(async () => root.render(<LivestockHealthPanel />));
    const trigger = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add health record"))!;
    await act(async () => { trigger.click(); await new Promise(resolve => setTimeout(resolve, 0)); });
    const dialog = document.body.querySelector<HTMLElement>(".health-form[role='dialog']")!;
    const save = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Save private record")!;
    expect(save.disabled).toBe(true);
    expect(dialog.textContent).toContain("Enter symptoms or clinical details");
    const symptoms = [...dialog.querySelectorAll("label")].find((label) => label.textContent?.startsWith("Symptoms"))!.querySelector("textarea")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(symptoms, "Limping on the left hind leg"); symptoms.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(save.disabled).toBe(false);
  });
});
