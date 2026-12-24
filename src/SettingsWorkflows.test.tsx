// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { getSetupReadiness, initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { SettingsWorkflows } from "./SettingsWorkflows";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = "";
  initializeContextAuthority(localStorage); initializeSettingsAuthority(localStorage);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; localStorage.clear(); sessionStorage.clear(); });

describe("scoped Settings readiness", () => {
  it("routes the livestock readiness action into Species & breeds and leaves one primary completion action", async () => {
    const onSectionChange = vi.fn();
    await act(async () => root.render(<SettingsWorkflows scope="livestock" onSectionChange={onSectionChange} />));
    const chooseSpecies = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Choose species")!;
    await act(async () => chooseSpecies.click());
    expect(onSectionChange).toHaveBeenCalledWith("species");
    expect(host.textContent).toContain("Enabled species");
    expect(host.querySelectorAll(".control-primary")).toHaveLength(1);
    expect(document.activeElement?.id).toBe("livestock-settings-editor-heading");
  });
  it("makes an enabled poultry preference actionable without blocking other livestock records", async () => {
    updateSettingsConfiguration({ capabilities: { "capability.enabled-species": { enabled: true, value: ["goats"] }, "capability.poultry-records": { enabled: true, value: true } } }, localStorage);
    const onSectionChange = vi.fn();
    await act(async () => root.render(<SettingsWorkflows scope="livestock" onSectionChange={onSectionChange} />));
    expect(host.textContent).toContain("Review enabled preferences");
    expect(host.textContent).toContain("Other livestock records remain available.");
    const review = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Review preferences")!;
    await act(async () => review.click());
    expect(onSectionChange).toHaveBeenCalledWith("care");
    expect(host.textContent).toContain("Care, health & production");
  });
  it("keeps detailed forms closed until the configuration row opens them", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="livestock" />));
    expect(host.textContent).toContain("Readiness overview");
    expect(host.textContent).toContain("Not started");
    expect(host.querySelector("select")).toBeNull();
    const row = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Configuration"))!;
    await act(async () => row.click());
    expect(host.textContent).toContain("Enabled species");
    expect(host.querySelector("select")).toBeNull();
  });

  it("persists Not needed, Do later, and restore without changing module records", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="garden" />));
    const notNeeded = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Mark not needed")!;
    await act(async () => notNeeded.click());
    expect(getSetupReadiness("module-settings:garden:getting-started")?.status).toBe("not-needed");
    expect(host.textContent).toContain("This section is resolved");
    const restore = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Restore")!;
    await act(async () => restore.click());
    expect(getSetupReadiness("module-settings:garden:getting-started")?.status).toBe("needs-attention");
    expect(host.textContent).toContain("Growing environments");
  });

  it("groups section readiness and preserves decisions independently", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="livestock" />));
    expect(host.textContent).toContain("Start here");
    expect(host.textContent).toContain("Improve guidance and recommendations");
    expect(host.textContent).toContain("Advanced and optional");
    const advanced = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Care, health & production"))!;
    await act(async () => advanced.click());
    const complete = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Complete configuration"))!;
    await act(async () => complete.click());
    expect(getSetupReadiness("module-settings:livestock:care")?.status).toBe("complete");
    expect(getSetupReadiness("module-settings:livestock:getting-started")).toBeNull();
  });
  it("hands empty Property settings to the authoritative first-asset workflow", async () => {
    updateSettingsConfiguration({ capabilities: { "capability.land-map": { enabled: false, value: false } } }, localStorage);
    await act(async () => root.render(<SettingsWorkflows scope="property" />));
    expect(host.textContent).toContain("Ready to record your first asset");
    expect(host.textContent).not.toContain("Needs attention");
    const action = [...host.querySelectorAll<HTMLAnchorElement>("a")].find((link) => link.textContent === "Add first asset");
    expect(action?.getAttribute("href")).toBe("#property");
    expect(localStorage.getItem("hearthland.assets.v1")).toBeNull();
  });
  it("keeps preview validation inside the active Settings module", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="garden" />));
    expect(host.textContent).not.toContain("Choose at least one enabled species before using livestock records.");
    expect(host.textContent).not.toContain("Poultry identity fields are enabled");
    await act(async () => root.render(<SettingsWorkflows scope="property" />));
    expect(host.textContent).not.toContain("Choose at least one enabled species before using livestock records.");
    await act(async () => root.render(<SettingsWorkflows scope="livestock" />));
    expect(host.textContent).toContain("Choose at least one enabled species before using livestock records.");
  });
  it("selects stable deep-linked tabs and reports tab changes", async () => {
    const onSectionChange = vi.fn();
    await act(async () => root.render(<SettingsWorkflows scope="property" section="receipts" onSectionChange={onSectionChange} />));
    expect(host.textContent).toContain("Receipt and expense review");
    expect(host.querySelector<HTMLButtonElement>("[role=tab][aria-selected=true]")?.textContent).toContain("Receipts & expenses");
    const assets = [...host.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((tab) => tab.textContent === "Assets & categories")!;
    await act(async () => assets.click());
    expect(onSectionChange).toHaveBeenCalledWith("assets");
    await act(async () => assets.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));
    expect(onSectionChange).toHaveBeenLastCalledWith("receipts");
    expect(document.activeElement?.id).toBe("property-tab-receipts");
    const receipts = host.querySelector<HTMLButtonElement>("#property-tab-receipts")!;
    await act(async () => receipts.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })));
    expect(onSectionChange).toHaveBeenLastCalledWith("getting-started");
    expect(document.activeElement?.id).toBe("property-tab-getting-started");
  });
  it("places the open editor above the readiness overview and labels each row Configure", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="livestock" section="species" />));
    const configuration = host.querySelector(".module-settings-configuration");
    const readiness = host.querySelector(".settings-readiness");
    expect(configuration).not.toBeNull();
    expect(readiness).not.toBeNull();
    expect(configuration!.compareDocumentPosition(readiness!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector("#livestock-settings-editor-heading")?.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement?.id).toBe("livestock-settings-editor-heading");
    expect([...host.querySelectorAll(".settings-readiness-cue")].every((cue) => cue.textContent === "Configure ›")).toBe(true);
    expect(host.querySelectorAll(".settings-readiness-open")).toHaveLength(4);
    expect(host.textContent).toContain("Save settings");
  });
  it("refocuses the open editor when the already-open readiness row is clicked again", async () => {
    const onSectionChange = vi.fn();
    await act(async () => root.render(<SettingsWorkflows scope="livestock" section="species" onSectionChange={onSectionChange} />));
    const heading = host.querySelector<HTMLHeadingElement>("#livestock-settings-editor-heading")!;
    heading.blur();
    expect(document.activeElement?.id).not.toBe("livestock-settings-editor-heading");
    const row = [...host.querySelectorAll<HTMLButtonElement>(".settings-readiness-open")].find((button) => button.textContent?.includes("Species & breeds"))!;
    await act(async () => row.click());
    expect(onSectionChange).toHaveBeenCalledWith("species");
    expect(document.activeElement?.id).toBe("livestock-settings-editor-heading");
  });
  it("opens Garden and Property section editors above readiness with a Configure cue", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="garden" section="areas" />));
    expect(host.querySelector(".module-settings-configuration")!.compareDocumentPosition(host.querySelector(".settings-readiness")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.textContent).toContain("Growing environments");
    expect(host.querySelector(".settings-readiness-cue")?.textContent).toBe("Configure ›");
    await act(async () => root.render(<SettingsWorkflows scope="property" section="locations" />));
    expect(host.querySelector(".module-settings-configuration")!.compareDocumentPosition(host.querySelector(".settings-readiness")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.textContent).toContain("Basemap provider");
    expect([...host.querySelectorAll(".settings-readiness-cue")].every((cue) => cue.textContent === "Configure ›")).toBe(true);
  });
  it("returns to the readiness overview when browser navigation removes the deep-linked section", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="property" section="assets" />));
    expect(host.textContent).toContain("Authoritative assets");
    expect(host.querySelector("[role=tablist]")).not.toBeNull();

    await act(async () => root.render(<SettingsWorkflows scope="property" />));
    expect(host.querySelector("[role=tablist]")).toBeNull();
    expect(host.textContent).toContain("Readiness overview");
  });
});
