// @vitest-environment jsdom

import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as maintenance from "./maintenanceStorage";
import * as links from "./financialAssetLinks";
import { ExpenseLinkEditor } from "./ExpenseLinkEditor";
import type { ExpenseTransaction } from "./assetStorage";

const expense: ExpenseTransaction = {
  id: "expense-1", homesteadId: "local", expenseDate: "2026-01-01", vendor: "Local supplier", description: "Repair", subtotalCents: 1000, taxCents: 0, feesCents: 0, discountsCents: 0, totalCents: 1000, currency: "USD", paymentMethod: "cash", paymentAccount: "", receiptId: null,
  allocations: [{ id: "allocation-1", assetId: null, relatedAssetIds: [], maintenancePlanId: null, maintenanceHistoryId: null, taskId: null, completionId: null, receiptLineItemId: null, vendorId: null, vendorReference: "", costClassification: "operating", linkHistory: [], propertyLocation: "", project: "", operationalCategoryId: "repair", accountingCategoryId: "", amountCents: 1000, businessUsePercent: 100 }],
  reviewClassification: "repair", notes: "", confirmed: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
};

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
  vi.restoreAllMocks();
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("expense link editor", () => {
  it("exposes its popover as a dialog and closes it with Escape", async () => {
    await act(async () => root.render(<ExpenseLinkEditor expense={expense} assets={[]} />));
    const trigger = host.querySelector<HTMLButtonElement>("button")!;

    await act(async () => trigger.click());
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(dialog?.querySelector('[aria-label="Close expense link editor"]'));

    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

it("does not read historical references for closed rows and refreshes them when reopened", async () => {
  const plans = vi.spyOn(maintenance, "listMaintenancePlans").mockReturnValue([]);
  const history = vi.spyOn(maintenance, "listMaintenanceHistory").mockReturnValue([]);
  const warnings = vi.spyOn(links, "expenseLinkWarnings").mockReturnValue([]);
    await act(async () => root.render(<ExpenseLinkEditor expense={expense} assets={[]} />));
    expect(plans).not.toHaveBeenCalled(); expect(history).not.toHaveBeenCalled(); expect(warnings).not.toHaveBeenCalled();
    await act(async () => host.querySelector<HTMLButtonElement>("button")!.click());
    expect(plans).toHaveBeenCalledTimes(1); expect(history).toHaveBeenCalledTimes(1); expect(warnings).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Close expense link editor"]')!.click());
    await act(async () => host.querySelector<HTMLButtonElement>("button")!.click());
    expect(plans).toHaveBeenCalledTimes(2); expect(history).toHaveBeenCalledTimes(2); expect(warnings).toHaveBeenCalledTimes(2);
});
