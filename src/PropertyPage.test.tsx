// @vitest-environment jsdom

import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PropertyPage } from "./PropertyPage";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  root.unmount();
  document.body.innerHTML = "";
});

describe("Property asset editor", () => {
  it("opens as a dialog and restores the Add asset trigger after Escape", async () => {
    await act(async () => root.render(<PropertyPage />));
    const trigger = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add asset"))!;
    trigger.focus();

    await act(async () => trigger.click());
    const dialog = document.querySelector<HTMLFormElement>(".asset-modal")!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Add a farm asset");
    expect(document.activeElement).toBe(dialog.querySelector('[aria-label="Close asset editor"]'));

    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector(".asset-modal")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps optional asset details out of the truthful first-save path", async () => {
    await act(async () => root.render(<PropertyPage />));
    const trigger = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add asset"))!;

    await act(async () => trigger.click());
    const dialog = document.querySelector<HTMLFormElement>(".asset-modal")!;
    const details = dialog.querySelector<HTMLDetailsElement>(".asset-editor-advanced")!;

    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toContain("Add details");
    expect(details.textContent).toContain("Location, ownership, lifecycle");
    expect(dialog.querySelector('input[placeholder="e.g. Ford 8N"]')?.hasAttribute("required")).toBe(true);
    expect(dialog.querySelector("select[required]")).not.toBeNull();
  });

  it("renders one header, KPI strip, and tab list for the unified workspace", async () => {
    window.location.hash = "#property/assets";
    await act(async () => root.render(<PropertyPage />));
    expect(document.querySelectorAll(".property-page .page-title")).toHaveLength(1);
    expect(document.querySelectorAll(".property-stats")).toHaveLength(1);
    expect(document.querySelectorAll('[role="tablist"]')).toHaveLength(1);
    expect(document.querySelectorAll(".asset-workspace")).toHaveLength(1);
    expect([...document.querySelectorAll("button")].filter((button) => button.textContent?.includes("Add asset"))).toHaveLength(1);
    expect(document.body.textContent).toContain("Land & parcels");
    expect(document.body.textContent).toContain("Assets & equipment");
    expect(document.body.textContent).toContain("Expenses & maintenance");
  });
});