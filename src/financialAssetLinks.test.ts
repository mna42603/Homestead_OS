// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { createAsset, loadAudit, loadExpenses, retireAsset, saveExpenses, type AssetInput, type ExpenseAllocation, type ExpenseTransaction, type ReceiptRecord } from "./assetStorage";
import { clearOrphanExpenseLinks, deriveAssetCostSummary, expenseLinkWarnings, receiptIdentityKey, replaceExpenseAllocations, saveReceiptIfUnique, validateExpenseAllocations } from "./financialAssetLinks";
import { createMaintenancePlan, type MaintenanceInput } from "./maintenanceStorage";
import type { Participant } from "./participants";
import { listTasks } from "./taskRepository";

const assetInput = (name: string): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name, description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
const createTestAsset = (name: string) => { const result = createAsset(assetInput(name)); if (!result.ok) throw result.error; return result.value; };
const allocation = (id: string, amountCents: number, patch: Partial<ExpenseAllocation> = {}): ExpenseAllocation => ({ id, assetId: null, propertyLocation: "", project: "", operationalCategoryId: "supplies", accountingCategoryId: "", amountCents, businessUsePercent: 100, ...patch });
const expense = (id: string, totalCents: number, allocations: ExpenseAllocation[], patch: Partial<ExpenseTransaction> = {}): ExpenseTransaction => ({ id, homesteadId: "local", expenseDate: "2026-07-20", vendor: "Farm Supply", description: "Service parts", subtotalCents: totalCents, taxCents: 0, feesCents: 0, discountsCents: 0, totalCents, currency: "USD", paymentMethod: "card", paymentAccount: "Farm checking", receiptId: null, allocations, reviewClassification: "repair", notes: "", confirmed: true, createdAt: "2026-07-20T12:00:00Z", updatedAt: "2026-07-20T12:00:00Z", ...patch });
const receipt = (id: string, originalId = "document:1"): ReceiptRecord => ({ id, status: "confirmed", originals: [{ id: originalId, name: "receipt.jpg", type: "image/jpeg", size: 100 }], pages: [], ocr: { rawText: "FARM SUPPLY 10.00", structured: { vendor: "Farm Supply", date: "2026-07-20", totalCents: 1000 }, documentConfidence: 90, providerId: "local", providerVersion: "1", processedAt: "2026-07-20T12:00:00Z" }, proposed: { vendor: "Farm Supply", date: "2026-07-20", totalCents: 1000 }, confirmed: { vendor: "Farm Supply", date: "2026-07-20", totalCents: 1000, taxCents: 50, paymentMethod: "card", categoryId: "parts", lineItems: [{ id: "line:1", description: "Filter", quantity: 1, amountCents: 1000, categoryId: "parts" }] }, corrections: [], createdAt: "2026-07-20T12:00:00Z", confirmedAt: "2026-07-20T12:00:00Z" });
const planInput = (assetId: string): MaintenanceInput => ({ assetId, title: "Oil service", instructions: "", intervalType: "calendar", intervalValue: 30, intervalUnit: "days", recurrenceAnchor: "2027-01-01", nextDueValue: null, nextDueDate: "2027-01-01", warningThreshold: 7, categoryId: "maintenance", priority: "normal", estimatedMinutes: 30, assigneeIds: [], visibility: "household", reminderMinutes: null, requiredParts: [], requiredTools: [], checklist: [], enabled: true, verificationRequired: false });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("financial asset linkage", () => {
  it("uses explicit cent precision and a one-cent rounding tolerance", () => {
    expect(validateExpenseAllocations(1000, [allocation("a", 600), allocation("b", 400)]).ok).toBe(true);
    expect(validateExpenseAllocations(1000, [allocation("a", 999)]).ok).toBe(true);
    expect(validateExpenseAllocations(1000, [allocation("a", 998)])).toMatchObject({ ok: false, code: "allocation-mismatch", differenceCents: -2 });
    expect(validateExpenseAllocations(1000, [allocation("a", 1000, { businessUsePercent: 101 })])).toMatchObject({ ok: false, code: "invalid-allocation" });
  });

  it("links one primary and additional assets to maintenance and Task IDs without copying financial records", () => {
    const tractor = createTestAsset("Tractor"), loader = createTestAsset("Loader"), plan = createMaintenancePlan(planInput(tractor.id));
    expect(plan.ok).toBe(true); if (!plan.ok) return;
    const task = listTasks({}).find((item) => item.sourceRoutineId === plan.value.id)!;
    saveExpenses([expense("expense:1", 10000, [allocation("allocation:1", 10000)])]);
    const linked = replaceExpenseAllocations("expense:1", [allocation("allocation:1", 10000, { assetId: tractor.id, relatedAssetIds: [loader.id], maintenancePlanId: plan.value.id, taskId: task.id, vendorReference: "Farm Supply", costClassification: "service-labor" })], "Linked service invoice");
    expect(linked.ok).toBe(true); if (!linked.ok) return;
    expect(linked.value.allocations[0]).toMatchObject({ assetId: tractor.id, relatedAssetIds: [loader.id], maintenancePlanId: plan.value.id, taskId: task.id, linkHistory: [{ reason: "Linked service invoice" }] });
    expect(loadExpenses()).toHaveLength(1);
    expect(loadAudit().at(-1)).toMatchObject({ recordType: "expense", recordId: "expense:1", action: "asset-links-updated" });
  });

  it("preserves unlink and relink correction history", () => {
    const first = createTestAsset("Tractor"), second = createTestAsset("Truck");
    saveExpenses([expense("expense:2", 2500, [allocation("allocation:2", 2500, { assetId: first.id })])]);
    const unlinked = replaceExpenseAllocations("expense:2", [allocation("allocation:2", 2500, { assetId: null, costClassification: "unallocated" })], "Not asset-specific");
    expect(unlinked.ok).toBe(true); if (!unlinked.ok) return;
    const relinked = replaceExpenseAllocations("expense:2", [{ ...unlinked.value.allocations[0], assetId: second.id, costClassification: "operating" }], "Assigned to truck");
    expect(relinked.ok).toBe(true); if (!relinked.ok) return;
    expect(relinked.value.allocations[0].linkHistory).toHaveLength(2);
    expect(relinked.value.allocations[0].linkHistory?.map((item) => item.reason)).toEqual(["Not asset-specific", "Assigned to truck"]);
  });

  it("derives filtered lifecycle totals and hides all financial details from workforce viewers", () => {
    const asset = createTestAsset("Tractor");
    saveExpenses([
      expense("buy", 100000, [allocation("buy-a", 100000, { assetId: asset.id, costClassification: "capital-purchase" })], { vendor: "Dealer", expenseDate: "2025-01-02", reviewClassification: "new-asset-acquisition" }),
      expense("service", 20000, [allocation("service-a", 12000, { assetId: asset.id, costClassification: "service-labor" }), allocation("parts-a", 8000, { assetId: asset.id, costClassification: "parts" })], { vendor: "Farm Supply" }),
      expense("fuel", 5000, [allocation("fuel-a", 5000, { assetId: asset.id, costClassification: "fuel" })], { vendor: "Fuel Co" }),
    ]);
    expect(deriveAssetCostSummary(asset.id)).toMatchObject({ acquisitionCents: 100000, maintenanceCents: 12000, partsCents: 8000, fuelOperatingCents: 5000, totalLifecycleCents: 125000 });
    expect(deriveAssetCostSummary(asset.id, { from: "2026-01-01", vendor: "farm" })).toMatchObject({ totalLifecycleCents: 20000 });
    const worker: Participant = { id: "worker", accountId: "worker", displayName: "Worker", color: "#000", type: "employee", active: true, updatedAt: "", inactiveLabel: "Worker" };
    expect(deriveAssetCostSummary(asset.id, { viewer: worker })).toMatchObject({ restricted: true, totalLifecycleCents: null, entries: [] });
  });

  it("preserves cost history after retirement", () => {
    const asset = createTestAsset("Tractor");
    saveExpenses([expense("expense:retired", 4000, [allocation("allocation:retired", 4000, { assetId: asset.id, costClassification: "parts" })])]);
    expect(retireAsset(asset.id, "Sold").ok).toBe(true);
    expect(deriveAssetCostSummary(asset.id)).toMatchObject({ partsCents: 4000, totalLifecycleCents: 4000 });
  });

  it("prevents deterministic duplicate receipts and preserves reviewed fields and originals", () => {
    const first = receipt("receipt:1"), key = receiptIdentityKey({ vendor: first.confirmed.vendor, date: first.confirmed.date, totalCents: first.confirmed.totalCents, rawText: first.ocr.rawText, originalIds: first.originals.map((item) => item.id) });
    expect(saveReceiptIfUnique(first)).toMatchObject({ ok: true, value: { identityKey: key, confirmed: { taxCents: 50, paymentMethod: "card", lineItems: [{ id: "line:1" }] }, originals: [{ id: "document:1" }] } });
    expect(saveReceiptIfUnique(receipt("receipt:2", "document:2"))).toMatchObject({ ok: false, code: "duplicate-receipt" });
  });

  it("reports and explicitly repairs orphan references without deleting the expense", () => {
    saveExpenses([expense("expense:orphan", 1000, [allocation("allocation:orphan", 1000, { assetId: "asset:missing", maintenancePlanId: "plan:missing" })])]);
    expect(expenseLinkWarnings(loadExpenses()[0]).map((item) => item.code)).toEqual(["orphan-asset", "orphan-maintenance-plan"]);
    const repaired = clearOrphanExpenseLinks("expense:orphan", "References no longer exist");
    expect(repaired.ok).toBe(true); if (!repaired.ok) return;
    expect(repaired.value.allocations[0]).toMatchObject({ assetId: null, maintenancePlanId: null, amountCents: 1000 });
    expect(loadExpenses()).toHaveLength(1);
  });
});
