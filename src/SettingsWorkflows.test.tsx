// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { getSetupReadiness, initializeSettingsAuthority } from "./settingsRegistry";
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
  it("keeps detailed forms closed until the configuration row opens them", async () => {
    await act(async () => root.render(<SettingsWorkflows scope="livestock" />));
    expect(host.textContent).toContain("Readiness overview");
    expect(host.textContent).toContain("Needs one item");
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
    expect(getSetupReadiness("module-settings:garden:configuration")?.status).toBe("not-needed");
    expect(host.textContent).toContain("This section is resolved");
    const restore = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Restore")!;
    await act(async () => restore.click());
    expect(getSetupReadiness("module-settings:garden:configuration")?.status).toBe("needs-attention");
    expect(host.textContent).toContain("Garden configuration");
  });
});