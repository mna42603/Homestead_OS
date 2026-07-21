import { assetRegistry } from "./assetConfig";
import { activeFarmContextId, assertContextAccess, migrateOwnedRecord } from "./contextModel";
import type { OcrProcessingState } from "./ocrProvider";
import { productionDataPlatform } from "./dataPlatformRuntime";

export type AssetRelationship = "installed-in" | "attached-to" | "stored-in" | "powers" | "serves" | "part-of" | "located-on" | "replacement-for";
export type FarmAsset = { id: string; farmContextId?: string; homesteadId: string; assetTypeId: string; configurationSchemaVersion: number; name: string; description: string; assetTag: string; parentAssetId: string | null; relationshipType: AssetRelationship | null; currentLocation: string; ownershipStatus: string; lifecycleStatus: string; conditionRating: string; acquisitionDate: string; inServiceDate: string; acquisitionCostCents: number | null; currentEstimatedValueCents: number | null; attributes: Record<string, unknown>; createdAt: string; updatedAt: string; archivedAt: string | null };
export type ReceiptRecord = { id: string; farmContextId?: string; status: OcrProcessingState; originals: Array<{ id: string; name: string; type: string; size: number }>; pages: Array<{ id: string; pageNumber: number; sourceDocumentId: string; sourceName: string; rawText: string; confidence: number }>; ocr: { rawText: string; structured: { vendor: string; date: string; amount: string }; documentConfidence: number; providerId: string; providerVersion: string; processedAt: string }; proposed: { vendor: string; date: string; totalCents: number }; confirmed: { vendor: string; date: string; totalCents: number }; corrections: Array<{ field: string; proposed: string | number; confirmed: string | number }>; createdAt: string; confirmedAt: string | null };
export type ExpenseAllocation = { id: string; assetId: string | null; propertyLocation: string; project: string; operationalCategoryId: string; accountingCategoryId: string; amountCents: number; businessUsePercent: number };
export type ExpenseTransaction = { id: string; farmContextId?: string; homesteadId: string; expenseDate: string; vendor: string; description: string; subtotalCents: number; taxCents: number; feesCents: number; discountsCents: number; totalCents: number; currency: string; paymentMethod: string; paymentAccount: string; receiptId: string | null; allocations: ExpenseAllocation[]; reviewClassification: "repair" | "preventative-maintenance" | "replacement-part" | "capital-improvement-candidate" | "new-asset-acquisition" | "needs-accountant-review"; notes: string; confirmed: boolean; createdAt: string; updatedAt: string };
export type AuditEvent = { id: string; farmContextId?: string; recordType: "asset" | "receipt" | "expense" | "package"; recordId: string; action: string; changes: Record<string, { before: unknown; after: unknown }>; reason: string; changedAt: string; changedBy: string };

const keys = { assets: "hearthland.assets.v1", receipts: "hearthland.receipts.v1", expenses: "hearthland.expenses.v1", audit: "hearthland.audit.v1" };
type Owned = Record<string, unknown> & { farmContextId?: string; homesteadId?: string };

function read<T extends object>(key: string): T[] {
  const owner = key === keys.audit ? "audit" : "accounting";
  {
    const authoritative = productionDataPlatform.readSourceCollection<T>(owner, key);
    if (authoritative) return authoritative;
  }
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T[] : []; }
  catch { return []; }
}
function write<T extends object>(key: string, values: T[]) {
  const owner = key === keys.audit ? "audit" : "accounting";
  const recordType = key === keys.audit ? "audit-event" : key === keys.assets ? "asset" : key === keys.receipts ? "receipt" : "expense";
  if (productionDataPlatform.writeSourceCollection(owner, key, recordType, values)) return;
  localStorage.setItem(key, JSON.stringify(values));
}
function scoped<T extends Owned>(values: T[]) {
  const farmContextId = activeFarmContextId();
  return values.map(value => migrateOwnedRecord(value, farmContextId)).filter(value => value.farmContextId === farmContextId) as Array<T & { farmContextId: string }>;
}
function saveScoped<T extends Owned>(key: string, values: T[]) {
  const farmContextId = activeFarmContextId();
  const active = values.map(value => migrateOwnedRecord(value, farmContextId));
  active.forEach(value => assertContextAccess(value.farmContextId, farmContextId));
  const foreign = read<T>(key).map(value => migrateOwnedRecord(value, farmContextId)).filter(value => value.farmContextId !== farmContextId);
  write(key, [...foreign, ...active]);
}

export function loadAssets() {
  const current = scoped(read<FarmAsset>(keys.assets));
  if (current.length) return current;
  try {
    const old = localStorage.getItem("hearthland.property.equipment.v1");
    if (!old) return [];
    const farmContextId = activeFarmContextId();
    const migrated = (JSON.parse(old) as Array<{ id: number; name: string; kind: string; makeModel: string; serialNumber: string }>).map(item => {
      const type = assetRegistry.types.find(value => value.name.toLowerCase().includes(item.kind.toLowerCase())) ?? assetRegistry.typeById.get("other-asset")!;
      const now = new Date().toISOString();
      return { id: String(item.id), farmContextId, homesteadId: farmContextId, assetTypeId: type.id, configurationSchemaVersion: assetRegistry.schemaVersion, name: item.name, description: "", assetTag: "", parentAssetId: null, relationshipType: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: { model: item.makeModel, "serial-number": item.serialNumber }, createdAt: now, updatedAt: now, archivedAt: null } as FarmAsset;
    });
    write(keys.assets, migrated);
    return migrated;
  } catch { return []; }
}

export const saveAssets = (values: FarmAsset[]) => saveScoped(keys.assets, values);
export const loadReceipts = () => scoped(read<ReceiptRecord>(keys.receipts));
export const saveReceipts = (values: ReceiptRecord[]) => saveScoped(keys.receipts, values);
export const loadExpenses = () => scoped(read<ExpenseTransaction>(keys.expenses));
export const saveExpenses = (values: ExpenseTransaction[]) => saveScoped(keys.expenses, values);
export const loadAudit = () => scoped(read<AuditEvent>(keys.audit));
export function appendAudit(event: Omit<AuditEvent, "id" | "farmContextId" | "changedAt" | "changedBy">) {
  const farmContextId = activeFarmContextId();
  saveScoped(keys.audit, [...loadAudit(), { ...event, id: crypto.randomUUID(), farmContextId, changedAt: new Date().toISOString(), changedBy: "local-user" }]);
}
export function allocationTotal(expense: ExpenseTransaction) { return expense.allocations.reduce((sum, item) => sum + item.amountCents, 0); }
