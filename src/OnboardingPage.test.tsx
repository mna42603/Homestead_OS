// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { listIdentityParticipants } from "./identityModel";
import { listMemberships } from "./membershipModel";
import { navigationEligibility } from "./navigationEligibility";
import { OnboardingPage } from "./OnboardingPage";
import { applyOnboardingModules, loadLocationSetup, loadOnboardingProgress } from "./onboardingFlow";
import { emptyHomesteadProfile, loadHomesteadProfile } from "./homesteadProfile";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const setValue = (input: HTMLInputElement, value: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); };
const setSelect = (select: HTMLSelectElement, value: string) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value); select.dispatchEvent(new Event("change", { bubbles: true })); };

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = ""; window.location.hash = "#setup/profile";
  window.scrollTo = () => undefined;
  initializeContextAuthority(localStorage);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); });

describe("onboarding Continue acceptance", () => {
  it("keeps field-level errors on the current step and accepts Enter through the form", async () => {
    await act(async () => root.render(<OnboardingPage />));
    const form = host.querySelector("form")!;
    await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(host.textContent).toContain("Enter a farm or homestead name.");
    expect(host.textContent).toContain("Enter the first owner’s display name.");
    const fields = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const continueButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.type === "submit")!;
    await act(async () => { setValue(fields[0], "Cedar Ridge"); setValue(fields[1], "Avery Owner"); continueButton.click(); await Promise.resolve(); });
    expect(host.textContent).toContain("Location and acreage");
    expect(loadOnboardingProgress().currentStep).toBe(1);
    expect(host.querySelector(".control-primary")).not.toBeNull();
    expect(host.querySelector(".control-secondary")).not.toBeNull();
  });

  it("makes the owner and optional people canonical exactly once when Continue is replayed", async () => {
    await act(async () => root.render(<OnboardingPage />));
    const form = host.querySelector("form")!;
    const addPerson = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add a person"))!;
    await act(async () => addPerson.click());
    const fields = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    await act(async () => { setValue(fields[0], "Cedar Ridge"); setValue(fields[1], "Avery Owner"); setValue(fields[2], "Sam Household"); form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve(); });
    expect(listIdentityParticipants().filter((participant) => participant.displayName === "Avery Owner" && participant.type === "owner")).toHaveLength(1);
    expect(listIdentityParticipants().filter((participant) => participant.displayName === "Sam Household" && participant.type === "adult")).toHaveLength(1);
    expect(listMemberships()).toHaveLength(2);
    expect(loadOnboardingProgress().currentStep).toBe(1);
    expect(listMemberships().filter((membership) => membership.roles.includes("owner"))).toHaveLength(1);
  });
  it("finishes the three steps with skipped location details and a selected module", async () => {
    await act(async () => root.render(<OnboardingPage />));
    const form = host.querySelector("form")!;
    const fields = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const continueButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.type === "submit")!;
    await act(async () => { setValue(fields[0], "Cedar Ridge"); setValue(fields[1], "Avery Owner"); continueButton.click(); await Promise.resolve(); });
    expect(host.textContent).toContain("Location and acreage");
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve(); });
    const garden = host.querySelector<HTMLButtonElement>(".interest-grid button")!;
    await act(async () => garden.click());
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve(); });
    expect(window.location.hash).toBe("#overview");
    expect(loadOnboardingProgress().completed).toEqual([true, true, true]);
  });
  it("uses one persistent Street, City, State, ZIP, and acreage form without duplicating ZIP", async () => {
    await act(async () => root.render(<OnboardingPage />));
    const form = host.querySelector("form")!;
    let fields = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const continueButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.type === "submit")!;
    await act(async () => { setValue(fields[0], "Cedar Ridge"); setValue(fields[1], "Avery Owner"); continueButton.click(); await Promise.resolve(); });
    expect([...host.querySelectorAll("label")].filter((label) => label.textContent?.includes("ZIP or postal code")).length).toBe(1);
    const locationInputs = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const selects = host.querySelectorAll<HTMLSelectElement>("select");
    await act(async () => { setValue(locationInputs[0], "100 Cedar Lane"); setValue(locationInputs[1], "Sampletown"); setSelect(selects[0], "TX"); setValue(locationInputs[2], "78624"); setSelect(selects[1], "known"); });
    const acres = host.querySelector<HTMLInputElement>('input[type="number"]')!;
    await act(async () => { setValue(acres, "12"); form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve(); });
    expect(loadLocationSetup()).toMatchObject({ street: "100 Cedar Lane", city: "Sampletown", state: "TX", postalCode: "78624", acreage: 12 });
    expect(loadHomesteadProfile()).toMatchObject({ address: "100 Cedar Lane, Sampletown, TX 78624", postalCode: "78624", propertyAcres: 12 });
  });

  it("shows ready module cards and non-mutating Coming Soon cards without a poultry module", async () => {
    await act(async () => root.render(<OnboardingPage />));
    const form = host.querySelector("form")!;
    const fields = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const continueButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.type === "submit")!;
    await act(async () => { setValue(fields[0], "Cedar Ridge"); setValue(fields[1], "Avery Owner"); continueButton.click(); await Promise.resolve(); });
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve(); });
    expect(host.textContent).toContain("What do you want to do with your property and family?");
    expect([...host.querySelectorAll<HTMLButtonElement>(".interest-grid button")].filter((button) => !button.disabled).map((button) => button.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Garden"), expect.stringContaining("Livestock"), expect.stringContaining("Property"), expect.stringContaining("Weather")]));
    expect([...host.querySelectorAll<HTMLButtonElement>(".interest-grid button")].filter((button) => button.disabled).map((button) => button.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Farm business"), expect.stringContaining("Homeschool")]));
    expect(host.textContent).not.toContain("Poultry");
  });
  it("creates dependent and worker quick-adds once and preserves their canonical categories", async () => {
    await act(async () => root.render(<OnboardingPage />));
    const form = host.querySelector("form")!;
    const addPerson = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add a person"))!;
    await act(async () => { addPerson.click(); addPerson.click(); });
    const fields = host.querySelectorAll<HTMLInputElement>('input:not([type="file"])');
    const categories = host.querySelectorAll<HTMLSelectElement>("select");
    await act(async () => {
      setValue(fields[0], "Cedar Ridge"); setValue(fields[1], "Avery Owner"); setValue(fields[2], "Drew Dependent"); setValue(fields[3], "Wren Worker");
      setSelect(categories[0], "dependent"); setSelect(categories[1], "worker");
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve();
    });
    expect(listIdentityParticipants().filter((participant) => participant.displayName === "Drew Dependent" && participant.type === "dependent")).toHaveLength(1);
    expect(listIdentityParticipants().filter((participant) => participant.displayName === "Wren Worker" && participant.type === "volunteer")).toHaveLength(1);
    expect(listMemberships()).toHaveLength(3);
  });

  it("persists single and multi-module selections while leaving unselected modules out of navigation", () => {
    applyOnboardingModules(["garden"]);
    const owner = { id: "owner-1", username: "owner", display_name: "Owner", role: "owner" as const, birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" as const }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" };
    expect(navigationEligibility(owner).find((item) => item.moduleId === "module.garden")?.allowed).toBe(true);
    expect(navigationEligibility(owner).find((item) => item.moduleId === "module.livestock")?.allowed).toBe(false);
    applyOnboardingModules(["garden", "livestock", "property"]);
    expect(navigationEligibility(owner).filter((item) => ["module.garden", "module.livestock", "module.property"].includes(item.moduleId) && item.allowed)).toHaveLength(3);
  });

  it("removes an uploaded logo in the current step and returns to the letter placeholder", async () => {
    localStorage.setItem("hearthland.homestead.profile.v1", JSON.stringify({ ...emptyHomesteadProfile(), name: "Cedar Ridge", logoDataUrl: "data:image/png;base64,logo" }));
    await act(async () => root.render(<OnboardingPage />));
    expect(host.textContent).toContain("Logo ready.");
    expect(host.querySelector<HTMLImageElement>("img[alt=\"Logo preview\"]")?.getAttribute("src")).toBe("data:image/png;base64,logo");
    const remove = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Remove logo")!;
    await act(async () => remove.click());
    expect(host.textContent).toContain("A letter placeholder is used until you upload a logo.");
  });
});
