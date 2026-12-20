// @vitest-environment jsdom

import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PropertyPage } from "./PropertyPage";
import { loadExpenses } from "./assetStorage";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = "#property";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  root.unmount();
  document.body.innerHTML = "";
});

describe("Property asset editor", () => {
  it("opens Add item on the first click from the default Property route", async () => {
    await act(async () => root.render(<PropertyPage />));
    const trigger = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add item"))!;
    trigger.focus();

    await act(async () => trigger.click());
    const dialog = document.querySelector<HTMLFormElement>(".asset-modal")!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Add item");
    expect(document.activeElement).toBe(dialog.querySelector('[aria-label="Close asset editor"]'));

    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector(".asset-modal")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps optional asset details out of the truthful first-save path", async () => {
    await act(async () => root.render(<PropertyPage />));
    const trigger = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Add item"))!;

    await act(async () => trigger.click());
    const dialog = document.querySelector<HTMLFormElement>(".asset-modal")!;
    const details = dialog.querySelector<HTMLDetailsElement>(".asset-editor-advanced")!;

    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toContain("More details");
    expect(details.textContent).toContain("Location, ownership, lifecycle");
    expect(dialog.querySelector('input[placeholder="e.g. Ford 8N"]')?.hasAttribute("required")).toBe(true);
    expect(dialog.textContent).toContain("Place or gear?");
  });

  it("renders one header, filter pills, and a unified list", async () => {
    window.location.hash = "#property/assets";
    await act(async () => root.render(<PropertyPage />));
    expect(document.querySelectorAll(".property-page .page-title")).toHaveLength(1);
    expect(document.querySelectorAll(".property-stats")).toHaveLength(0);
    expect(document.querySelectorAll('[role="tablist"]')).toHaveLength(0);
    expect([...document.querySelectorAll("button")].filter((button) => button.textContent?.includes("Add item"))).toHaveLength(1);
    expect(document.body.textContent).toContain("Places, gear & expenses");
    expect(document.body.textContent).toContain("Gear");
    expect(document.body.textContent).toContain("Year-end & reports");
  });

  it("hides expense actions when a restricted viewer opens the expenses hash", async () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify({ id: "employee:1", username: "worker", display_name: "Worker", role: "employee", birth_date: null, sex: null, color: "#345678", permissions: { property: "view" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" }));
    window.location.hash = "#property/expenses";
    await act(async () => root.render(<PropertyPage />));
    expect(document.body.textContent).not.toContain("Log expense");
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "Expenses")).toBe(false);
    sessionStorage.clear();
    window.location.hash = "";
  });

  it("hides Add item and manager-only asset fields from a restricted viewer", async () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify({ id: "employee:1", username: "worker", display_name: "Worker", role: "employee", birth_date: null, sex: null, color: "#345678", permissions: { property: "view" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" }));
    await act(async () => root.render(<PropertyPage />));
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "Add item" || button.getAttribute("aria-label") === "Add item")).toBe(false);
    expect(document.querySelector(".asset-modal")).toBeNull();
    expect(document.body.textContent).not.toContain("Ownership");
    expect(document.body.textContent).not.toContain("Acquisition date");
    expect(document.body.textContent).not.toContain("Acquisition cost");
    sessionStorage.clear();
  });

  it("saves an expense from the short sheet without a confirmation checkbox", async () => {
    await act(async () => root.render(<PropertyPage />));
    const trigger = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Log expense")!;
    await act(async () => trigger.click());
    const dialog = document.querySelector<HTMLFormElement>(".receipt-panel")!;
    expect(dialog.textContent).not.toContain("I checked the expense details");
    const vendor = dialog.querySelector<HTMLInputElement>('input[aria-label="Vendor"]')!;
    const total = dialog.querySelector<HTMLInputElement>('input[aria-label="Total"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(vendor, "Synthetic farm supply");
      vendor.dispatchEvent(new Event("input", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(total, "12.34");
      total.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => dialog.requestSubmit());
    expect(loadExpenses().some((item) => item.vendor === "Synthetic farm supply" && item.totalCents === 1234)).toBe(true);
  });
});
