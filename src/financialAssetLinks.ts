import {
  allocationTotal, appendAudit, loadAssets, loadExpenses, loadReceipts, saveExpenses, saveReceipts,
  type ExpenseAllocation, type ExpenseTransaction, type ReceiptRecord,
} from "./assetStorage";
import { listMaintenanceHistory, listMaintenancePlans } from "./maintenanceStorage";
import type { Participant } from "./participants";
import { listTasks } from "./taskRepository";

export const ALLOCATION_ROUNDING_TOLERANCE_CENTS = 1;
export type LinkWarning = { code: "orphan-asset" | "orphan-maintenance-plan" | "orphan-maintenance-history" | "orphan-task" | "orphan-completion" | "orphan-line-item"; expenseId: string; allocationId: string; field: string; referenceId: string; message: string };
export type AssetCostEntry = { expenseId: string; allocationId: string; date: string; vendor: string; description: string; amountCents: number; category: "acquisition" | "maintenance" | "parts" | "fuel" | "operating"; maintenancePlanId: string | null; maintenanceHistoryId: string | null; receiptId: string | null };
export type AssetCostSummary = { restricted: boolean; acquisitionCents: number | null; maintenanceCents: number | null; partsCents: number | null; fuelOperatingCents: number | null; totalLifecycleCents: number | null; entries: AssetCostEntry[]; warnings: LinkWarning[] };
type Result<T> = { ok: true; value: T } | { ok: false; code: string; message: string; differenceCents?: number };

const stamp = () => new Date().toISOString();
const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const linkSnapshot = (item: ExpenseAllocation) => ({ assetId: item.assetId, relatedAssetIds: item.relatedAssetIds ?? [], maintenancePlanId: item.maintenancePlanId ?? null, maintenanceHistoryId: item.maintenanceHistoryId ?? null, taskId: item.taskId ?? null, completionId: item.completionId ?? null, receiptLineItemId: item.receiptLineItemId ?? null, vendorId: item.vendorId ?? null, vendorReference: item.vendorReference ?? "", costClassification: item.costClassification ?? "operating" });
const normalizeAllocation = (item: ExpenseAllocation): ExpenseAllocation => ({ ...item, relatedAssetIds: [...new Set(item.relatedAssetIds ?? [])].filter((id) => id !== item.assetId), maintenancePlanId: item.maintenancePlanId ?? null, maintenanceHistoryId: item.maintenanceHistoryId ?? null, taskId: item.taskId ?? null, completionId: item.completionId ?? null, receiptLineItemId: item.receiptLineItemId ?? null, vendorId: item.vendorId ?? null, vendorReference: item.vendorReference?.trim() ?? "", costClassification: item.costClassification ?? "operating", linkHistory: item.linkHistory ?? [] });

export function receiptIdentityKey(input: { vendor: string; date: string; totalCents: number; rawText?: string; originalIds?: string[] }) {
  const evidence = normalized(input.rawText ?? "") || [...(input.originalIds ?? [])].sort().join(",");
  const source = [normalized(input.vendor), input.date, Math.round(input.totalCents), evidence].join("|");
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) { hash ^= source.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return `receipt:v1:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function saveReceiptIfUnique(receipt: ReceiptRecord): Result<ReceiptRecord> {
  const receipts = loadReceipts(), identityKey = receipt.identityKey ?? receiptIdentityKey({ vendor: receipt.confirmed.vendor, date: receipt.confirmed.date, totalCents: receipt.confirmed.totalCents, rawText: receipt.ocr.rawText, originalIds: receipt.originals.map((item) => item.id) });
  const originalIds = new Set(receipt.originals.map((item) => item.id));
  const duplicate = receipts.find((item) => item.identityKey === identityKey || item.originals.some((original) => originalIds.has(original.id)));
  if (duplicate) return { ok: false, code: "duplicate-receipt", message: `This receipt is already stored as ${duplicate.id}.` };
  const saved = { ...receipt, identityKey };
  saveReceipts([...receipts, saved]);
  return { ok: true, value: saved };
}

export function validateExpenseAllocations(totalCents: number, allocations: ExpenseAllocation[]): Result<ExpenseAllocation[]> {
  if (!Number.isInteger(totalCents) || totalCents < 0) return { ok: false, code: "invalid-total", message: "Expense total must use non-negative whole cents." };
  if (!allocations.length) return { ok: false, code: "missing-allocation", message: "Add at least one allocation, including a general-farm allocation when no asset applies." };
  if (allocations.some((item) => !Number.isInteger(item.amountCents) || item.amountCents < 0 || item.businessUsePercent < 0 || item.businessUsePercent > 100)) return { ok: false, code: "invalid-allocation", message: "Allocation amounts must use non-negative whole cents and farm use must be between 0 and 100 percent." };
  const differenceCents = allocations.reduce((sum, item) => sum + item.amountCents, 0) - totalCents;
  if (Math.abs(differenceCents) > ALLOCATION_ROUNDING_TOLERANCE_CENTS) return { ok: false, code: "allocation-mismatch", message: `Allocations differ from the expense total by ${Math.abs(differenceCents)} cents; the allowed rounding tolerance is ${ALLOCATION_ROUNDING_TOLERANCE_CENTS} cent.`, differenceCents };
  return { ok: true, value: allocations.map(normalizeAllocation) };
}

/** One immutable lookup snapshot per review, rather than rereading history for every expense. */
export function expenseLinkContext() {
  const tasks = listTasks({});
  return {
    assetIds: new Set(loadAssets().map(item => item.id)),
    planIds: new Set(listMaintenancePlans().map(item => item.id)),
    historyIds: new Set(listMaintenanceHistory().map(item => item.id)),
    taskIds: new Set(tasks.map(item => item.id)),
    completionIds: new Set(tasks.flatMap(task => task.completionHistory.map(item => item.id))),
    receiptLines: new Map(loadReceipts().map(receipt => [receipt.id, new Set(receipt.confirmed.lineItems?.map(item => item.id) ?? [])])),
  };
}

export function expenseLinkWarnings(expense: ExpenseTransaction, context = expenseLinkContext()): LinkWarning[] {
  const { assetIds, planIds, historyIds, taskIds, completionIds } = context;
  const lineIds = expense.receiptId ? context.receiptLines.get(expense.receiptId) : undefined;
  const warnings: LinkWarning[] = [];
  const add = (allocation: ExpenseAllocation, code: LinkWarning["code"], field: string, referenceId: string, label: string) => warnings.push({ code, expenseId: expense.id, allocationId: allocation.id, field, referenceId, message: `${label} ${referenceId} is unavailable; relink or clear the reference.` });
  for (const raw of expense.allocations) {
    const item = normalizeAllocation(raw);
    for (const id of [item.assetId, ...(item.relatedAssetIds ?? [])].filter((id): id is string => Boolean(id))) if (!assetIds.has(id)) add(item, "orphan-asset", id === item.assetId ? "assetId" : "relatedAssetIds", id, "Asset");
    if (item.maintenancePlanId && !planIds.has(item.maintenancePlanId)) add(item, "orphan-maintenance-plan", "maintenancePlanId", item.maintenancePlanId, "Maintenance plan");
    if (item.maintenanceHistoryId && !historyIds.has(item.maintenanceHistoryId)) add(item, "orphan-maintenance-history", "maintenanceHistoryId", item.maintenanceHistoryId, "Maintenance history");
    if (item.taskId && !taskIds.has(item.taskId)) add(item, "orphan-task", "taskId", item.taskId, "Task");
    if (item.completionId && !completionIds.has(item.completionId)) add(item, "orphan-completion", "completionId", item.completionId, "Task completion");
    if (item.receiptLineItemId && !lineIds?.has(item.receiptLineItemId)) add(item, "orphan-line-item", "receiptLineItemId", item.receiptLineItemId, "Receipt line item");
  }
  return warnings;
}

export function replaceExpenseAllocations(expenseId: string, allocations: ExpenseAllocation[], reason: string, changedBy = "local-user"): Result<ExpenseTransaction> {
  const expenses = loadExpenses(), current = expenses.find((item) => item.id === expenseId);
  if (!current) return { ok: false, code: "not-found", message: "Expense not found." };
  const valid = validateExpenseAllocations(current.totalCents, allocations);
  if (!valid.ok) return valid;
  const prior = new Map(current.allocations.map((item) => [item.id, normalizeAllocation(item)]));
  const nextAllocations = valid.value.map((item) => {
    const before = prior.get(item.id), beforeLink = before ? linkSnapshot(before) : {}, afterLink = linkSnapshot(item);
    if (JSON.stringify(beforeLink) === JSON.stringify(afterLink)) return item;
    return { ...item, linkHistory: [...(item.linkHistory ?? before?.linkHistory ?? []), { id: `expense-link-history:${crypto.randomUUID()}`, changedAt: stamp(), changedBy, reason: reason.trim() || "Expense links updated.", before: beforeLink, after: afterLink }] };
  });
  const next = { ...current, allocations: nextAllocations, updatedAt: stamp() };
  const warnings = expenseLinkWarnings(next);
  if (warnings.length) return { ok: false, code: "orphan-reference", message: warnings.map((item) => item.message).join(" ") };
  saveExpenses(expenses.map((item) => item.id === expenseId ? next : item));
  appendAudit({ recordType: "expense", recordId: expenseId, action: "asset-links-updated", changes: { allocations: { before: current.allocations.map(linkSnapshot), after: nextAllocations.map(linkSnapshot) } }, reason: reason.trim() || "Expense links updated." });
  return { ok: true, value: next };
}

export function clearOrphanExpenseLinks(expenseId: string, reason: string): Result<ExpenseTransaction> {
  const expense = loadExpenses().find((item) => item.id === expenseId);
  if (!expense) return { ok: false, code: "not-found", message: "Expense not found." };
  const warnings = expenseLinkWarnings(expense), byAllocation = new Map<string, LinkWarning[]>();
  warnings.forEach((warning) => byAllocation.set(warning.allocationId, [...(byAllocation.get(warning.allocationId) ?? []), warning]));
  const repaired = expense.allocations.map((raw) => {
    const item = normalizeAllocation(raw), fields = new Set((byAllocation.get(item.id) ?? []).map((warning) => warning.field));
    return { ...item, assetId: fields.has("assetId") ? null : item.assetId, relatedAssetIds: fields.has("relatedAssetIds") ? [] : item.relatedAssetIds, maintenancePlanId: fields.has("maintenancePlanId") ? null : item.maintenancePlanId, maintenanceHistoryId: fields.has("maintenanceHistoryId") ? null : item.maintenanceHistoryId, taskId: fields.has("taskId") ? null : item.taskId, completionId: fields.has("completionId") ? null : item.completionId, receiptLineItemId: fields.has("receiptLineItemId") ? null : item.receiptLineItemId };
  });
  return replaceExpenseAllocations(expenseId, repaired, reason);
}

function category(expense: ExpenseTransaction, item: ExpenseAllocation): AssetCostEntry["category"] {
  const value = item.costClassification ?? item.operationalCategoryId;
  if (value === "capital-purchase" || expense.reviewClassification === "new-asset-acquisition") return "acquisition";
  if (value === "parts" || value === "replacement-part") return "parts";
  if (value === "fuel") return "fuel";
  if (item.maintenancePlanId || item.maintenanceHistoryId || ["repair", "preventative-maintenance", "service-labor"].includes(value)) return "maintenance";
  return "operating";
}

export function deriveAssetCostSummary(assetId: string, input: { from?: string; to?: string; vendor?: string; viewer?: Participant | null } = {}): AssetCostSummary {
  const restricted = Boolean(input.viewer && !["owner", "adult"].includes(input.viewer.type));
  const expenses = loadExpenses().filter((expense) => (!input.from || expense.expenseDate >= input.from) && (!input.to || expense.expenseDate <= input.to) && (!input.vendor || normalized(expense.vendor).includes(normalized(input.vendor))));
  const context = expenseLinkContext();
  const warnings = expenses.flatMap(expense => expenseLinkWarnings(expense, context)).filter((warning) => warning.referenceId === assetId);
  if (restricted) return { restricted: true, acquisitionCents: null, maintenanceCents: null, partsCents: null, fuelOperatingCents: null, totalLifecycleCents: null, entries: [], warnings };
  const entries = expenses.flatMap((expense) => expense.allocations.filter((item) => item.assetId === assetId || item.relatedAssetIds?.includes(assetId)).map((item): AssetCostEntry => ({ expenseId: expense.id, allocationId: item.id, date: expense.expenseDate, vendor: expense.vendor, description: expense.description, amountCents: item.amountCents, category: category(expense, item), maintenancePlanId: item.maintenancePlanId ?? null, maintenanceHistoryId: item.maintenanceHistoryId ?? null, receiptId: expense.receiptId }))).sort((a, b) => b.date.localeCompare(a.date));
  const sum = (kinds: AssetCostEntry["category"][]) => entries.filter((item) => kinds.includes(item.category)).reduce((total, item) => total + item.amountCents, 0);
  return { restricted: false, acquisitionCents: sum(["acquisition"]), maintenanceCents: sum(["maintenance"]), partsCents: sum(["parts"]), fuelOperatingCents: sum(["fuel", "operating"]), totalLifecycleCents: entries.reduce((total, item) => total + item.amountCents, 0), entries, warnings };
}

export function allocationsReconcile(expense: ExpenseTransaction) { return Math.abs(allocationTotal(expense) - expense.totalCents) <= ALLOCATION_ROUNDING_TOLERANCE_CENTS; }
