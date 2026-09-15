import { hasOperationalAssetReferences } from "./assetDependencies";
import { assetRegistry } from "./assetConfig";
import { activeFarmContextId, assertContextAccess, loadContextRegistry, migrateOwnedRecord } from "./contextModel";
import { getLocation } from "./landModel";
import type { Participant } from "./participants";
import type { OcrProcessingState } from "./ocrProvider";
import { productionDataPlatform } from "./dataPlatformRuntime";

export type AssetRelationship = "installed-in" | "attached-to" | "stored-in" | "powers" | "serves" | "part-of" | "located-on" | "replacement-for";
export type AssetHistory = { id: string; changedAt: string; reason: string; snapshot: { name: string; description: string; assetTypeId: string; assetTag: string; manufacturer: string; model: string; serialNumber: string; vin: string; lifecycleStatus: string; conditionRating: string; currentLocationId: string | null; parentAssetId: string | null; ownershipStatus: string; acquisitionCostCents: number | null } };
export type AssetSource = { owner: string; recordId: string | null };
export type FarmAsset = {
  schemaVersion: 2;
  id: string;
  farmContextId: string;
  householdId: string;
  homesteadId: string;
  categoryId: string;
  subtypeId: string;
  assetTypeId: string;
  configurationSchemaVersion: number;
  name: string;
  description: string;
  assetTag: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  vin: string;
  parentAssetId: string | null;
  relationshipType: AssetRelationship | null;
  currentLocationId: string | null;
  currentLocation: string;
  ownershipStatus: string;
  lifecycleStatus: string;
  conditionRating: string;
  acquisitionDate: string;
  acquisitionVendor: string;
  inServiceDate: string;
  acquisitionCostCents: number | null;
  currentEstimatedValueCents: number | null;
  attributes: Record<string, unknown>;
  source: AssetSource;
  maintenanceRecordIds: string[];
  receiptIds: string[];
  documentIds: string[];
  history: AssetHistory[];
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
};
export type AssetInput = Omit<FarmAsset, "schemaVersion" | "id" | "farmContextId" | "householdId" | "homesteadId" | "configurationSchemaVersion" | "history" | "createdAt" | "updatedAt" | "archivedAt"> & { id?: string };
export type AssetErrorCode = "not-found" | "duplicate-id" | "duplicate-source" | "invalid-type" | "invalid-location" | "invalid-parent" | "hierarchy-cycle" | "protected" | "invalid-name";
export class AssetRepositoryError extends Error { constructor(readonly code: AssetErrorCode, message: string) { super(message); this.name = "AssetRepositoryError"; } }
type Result<T> = { ok: true; value: T; replayed?: boolean } | { ok: false; error: AssetRepositoryError };
type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type ReceiptLineItem = { id: string; description: string; quantity: number | null; amountCents: number; categoryId: string };
export type ReceiptRecord = { id: string; farmContextId?: string; identityKey?: string; status: OcrProcessingState; originals: Array<{ id: string; name: string; type: string; size: number }>; pages: Array<{ id: string; pageNumber: number; sourceDocumentId: string; sourceName: string; rawText: string; confidence: number }>; ocr: { rawText: string; structured: { vendor: string; date: string; amount?: string; totalCents?: number; taxCents?: number; currency?: string; lineItems?: Array<{ description: string; amountCents: number }> }; documentConfidence: number; providerId: string; providerVersion: string; processedAt: string }; proposed: { vendor: string; date: string; totalCents: number; taxCents?: number; paymentMethod?: string; categoryId?: string; lineItems?: ReceiptLineItem[] }; confirmed: { vendor: string; date: string; totalCents: number; taxCents?: number; paymentMethod?: string; categoryId?: string; lineItems?: ReceiptLineItem[] }; corrections: Array<{ field: string; proposed: string | number; confirmed: string | number }>; createdAt: string; confirmedAt: string | null };
export type ExpenseLinkHistory = { id: string; changedAt: string; changedBy: string; reason: string; before: Record<string, unknown>; after: Record<string, unknown> };
export type ExpenseAllocation = { id: string; assetId: string | null; relatedAssetIds?: string[]; maintenancePlanId?: string | null; maintenanceHistoryId?: string | null; taskId?: string | null; completionId?: string | null; receiptLineItemId?: string | null; vendorId?: string | null; vendorReference?: string; costClassification?: "parts" | "materials" | "fuel" | "service-labor" | "registration" | "insurance" | "capital-purchase" | "operating" | "unallocated"; linkHistory?: ExpenseLinkHistory[]; propertyLocation: string; project: string; operationalCategoryId: string; accountingCategoryId: string; amountCents: number; businessUsePercent: number };
export type ExpenseTransaction = { id: string; farmContextId?: string; homesteadId: string; expenseDate: string; vendor: string; description: string; subtotalCents: number; taxCents: number; feesCents: number; discountsCents: number; totalCents: number; currency: string; paymentMethod: string; paymentAccount: string; receiptId: string | null; allocations: ExpenseAllocation[]; reviewClassification: "repair" | "preventative-maintenance" | "replacement-part" | "capital-improvement-candidate" | "new-asset-acquisition" | "needs-accountant-review"; notes: string; confirmed: boolean; createdAt: string; updatedAt: string };
export type AuditEvent = { id: string; farmContextId?: string; recordType: "asset" | "receipt" | "expense" | "package"; recordId: string; action: string; changes: Record<string, { before: unknown; after: unknown }>; reason: string; changedAt: string; changedBy: string };

export const assetStorageKeys = { assets: "hearthland.assets.v1", legacyEquipment: "hearthland.property.equipment.v1", receipts: "hearthland.receipts.v1", expenses: "hearthland.expenses.v1", audit: "hearthland.audit.v1" } as const;
type Owned = Record<string, unknown> & { farmContextId?: string; homesteadId?: string };
const stamp = () => new Date().toISOString();
const text = (value: unknown) => typeof value === "string" ? value : "";
const strings = (value: unknown) => Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === "string"))] : [];

function read<T extends object>(key: string, storage: StorageLike = localStorage): T[] {
  const owner = key === assetStorageKeys.audit ? "audit" : "accounting";
  const authoritative = typeof localStorage !== "undefined" && storage === localStorage ? productionDataPlatform.readSourceCollection<T>(owner, key) : null;
  if (authoritative) return authoritative;
  try { const value = storage.getItem(key); const parsed = value ? JSON.parse(value) : []; return Array.isArray(parsed) ? parsed as T[] : []; }
  catch { return []; }
}
function write<T extends object>(key: string, values: T[], storage: StorageLike = localStorage) {
  const owner = key === assetStorageKeys.audit ? "audit" : "accounting";
  const recordType = key === assetStorageKeys.audit ? "audit-event" : key === assetStorageKeys.assets ? "asset" : key === assetStorageKeys.receipts ? "receipt" : "expense";
  if (!(typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeSourceCollection(owner, key, recordType, values))) storage.setItem(key, JSON.stringify(values));
  if (typeof window !== "undefined" && key === assetStorageKeys.assets) window.dispatchEvent(new Event("hearthland-assets-change"));
  if (typeof window !== "undefined" && key === assetStorageKeys.expenses) window.dispatchEvent(new Event("hearthland-expenses-change"));
  if (typeof window !== "undefined" && key === assetStorageKeys.receipts) window.dispatchEvent(new Event("hearthland-receipts-change"));
}
function householdId(storage: StorageLike) {
  const registry = loadContextRegistry(storage), farm = registry.farms.find((item) => item.id === registry.activeFarmContextId);
  return farm?.householdId ?? registry.households[0]?.id ?? "";
}
function categoryFor(typeId: string) { return assetRegistry.typeById.get(typeId)?.categoryId ?? assetRegistry.categories[0]?.id ?? "other"; }
function normalizeAsset(value: unknown, storage: StorageLike, migratedSource?: AssetSource): FarmAsset | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Partial<FarmAsset> & { id?: string | number; kind?: string; makeModel?: string };
  if ((typeof item.id !== "string" && typeof item.id !== "number") || !text(item.name).trim()) return null;
  const ownership = text(item.farmContextId) || text(item.homesteadId), farmContextId = !ownership || ownership === "local" || ownership === "demo" ? activeFarmContextId(storage) : ownership;
  const rawType = text(item.assetTypeId) || text(item.subtypeId);
  const inferred = rawType || assetRegistry.types.find((type) => type.name.toLowerCase().includes(text(item.kind).toLowerCase()))?.id || "other-asset";
  const typeId = assetRegistry.typeById.has(inferred) ? inferred : "other-asset";
  const attributes = item.attributes && typeof item.attributes === "object" && !Array.isArray(item.attributes) ? item.attributes : {};
  const now = text(item.updatedAt) || stamp(), source = item.source && typeof item.source === "object" ? { owner: text(item.source.owner) || "property", recordId: text(item.source.recordId) || null } : migratedSource ?? { owner: "legacy-assets", recordId: String(item.id) };
  return {
    schemaVersion: 2, id: String(item.id), farmContextId, householdId: text(item.householdId) || (farmContextId === activeFarmContextId(storage) ? householdId(storage) : ""), homesteadId: farmContextId,
    categoryId: text(item.categoryId) || categoryFor(typeId), subtypeId: text(item.subtypeId) || typeId, assetTypeId: typeId, configurationSchemaVersion: assetRegistry.schemaVersion,
    name: text(item.name).trim(), description: text(item.description), assetTag: text(item.assetTag), manufacturer: text(item.manufacturer) || text(attributes.manufacturer), model: text(item.model) || text(attributes.model) || text(item.makeModel), serialNumber: text(item.serialNumber) || text(attributes["serial-number"]), vin: text(item.vin) || text(attributes.vin),
    parentAssetId: text(item.parentAssetId) || null, relationshipType: item.relationshipType ?? null, currentLocationId: text(item.currentLocationId) || null, currentLocation: text(item.currentLocation), ownershipStatus: text(item.ownershipStatus) || "owned", lifecycleStatus: text(item.lifecycleStatus) || "active", conditionRating: text(item.conditionRating) || "good",
    acquisitionDate: text(item.acquisitionDate), acquisitionVendor: text(item.acquisitionVendor), inServiceDate: text(item.inServiceDate), acquisitionCostCents: typeof item.acquisitionCostCents === "number" ? item.acquisitionCostCents : null, currentEstimatedValueCents: typeof item.currentEstimatedValueCents === "number" ? item.currentEstimatedValueCents : null,
    attributes, source, maintenanceRecordIds: strings(item.maintenanceRecordIds), receiptIds: strings(item.receiptIds), documentIds: strings(item.documentIds), history: Array.isArray(item.history) ? item.history : [], createdAt: text(item.createdAt) || now, updatedAt: now, archivedAt: text(item.archivedAt) || null,
  };
}
function rawLegacyEquipment(storage: StorageLike) { try { const value = JSON.parse(storage.getItem(assetStorageKeys.legacyEquipment) ?? "[]"); return Array.isArray(value) ? value : []; } catch { return []; } }
function assetRepositorySnapshot(storage: StorageLike = localStorage) {
  const currentRaw = read<Record<string, unknown>>(assetStorageKeys.assets, storage), normalized = currentRaw.flatMap((item) => { const value = normalizeAsset(item, storage); return value ? [value] : []; });
  const ids = new Set(normalized.map((item) => item.id)), sources = new Set(normalized.map((item) => `${item.source.owner}:${item.source.recordId ?? ""}`));
  for (const legacy of rawLegacyEquipment(storage)) {
    const item = legacy as Record<string, unknown>, source = { owner: "legacy-property-equipment", recordId: String(item.id ?? "") }, normalizedLegacy = normalizeAsset(item, storage, source);
    if (!normalizedLegacy || ids.has(normalizedLegacy.id) || sources.has(`${source.owner}:${source.recordId}`)) continue;
    normalized.push(normalizedLegacy); ids.add(normalizedLegacy.id); sources.add(`${source.owner}:${source.recordId}`);
  }
  const changed = JSON.stringify(currentRaw) !== JSON.stringify(normalized);
  const farmContextId = activeFarmContextId(storage);
  return { allAssets: normalized, assets: normalized.filter((item) => item.farmContextId === farmContextId), migrated: changed, sourceCount: currentRaw.length };
}
export function initializeAssetRepository(storage: StorageLike = localStorage) {
  const snapshot = assetRepositorySnapshot(storage);
  if (snapshot.migrated) write(assetStorageKeys.assets, snapshot.allAssets, storage);
  return snapshot;
}
/** Read-only query path safe for React render and memo evaluation. */
export function loadAssets(storage: StorageLike = localStorage) { return assetRepositorySnapshot(storage).assets; }
export function saveAssets(values: FarmAsset[], storage: StorageLike = localStorage) {
  const farmContextId = activeFarmContextId(storage), active = values.flatMap((value) => { const normalized = normalizeAsset(migrateOwnedRecord(value as unknown as Owned, farmContextId), storage); return normalized ? [normalized] : []; });
  active.forEach((value) => assertContextAccess(value.farmContextId, farmContextId));
  const foreign = read<Record<string, unknown>>(assetStorageKeys.assets, storage).flatMap((value) => { const normalized = normalizeAsset(value, storage); return normalized && normalized.farmContextId !== farmContextId ? [normalized] : []; });
  write(assetStorageKeys.assets, [...foreign, ...active], storage);
}
const fail = <T>(code: AssetErrorCode, message: string): Result<T> => ({ ok: false, error: new AssetRepositoryError(code, message) });
function validateParent(id: string, parentId: string | null, assets: FarmAsset[]): AssetRepositoryError | null {
  if (!parentId) return null;
  if (parentId === id || !assets.some((item) => item.id === parentId)) return new AssetRepositoryError("invalid-parent", "Choose an available parent asset.");
  let cursor: string | null = parentId; const seen = new Set([id]);
  while (cursor) { if (seen.has(cursor)) return new AssetRepositoryError("hierarchy-cycle", "Asset hierarchy cannot contain a cycle."); seen.add(cursor); cursor = assets.find((item) => item.id === cursor)?.parentAssetId ?? null; }
  return null;
}
function validateLocation(id: string | null, storage: StorageLike) { return !id || Boolean(getLocation(id, storage)); }
export function createAsset(input: AssetInput, storage: StorageLike = localStorage): Result<FarmAsset> {
  const assets = loadAssets(storage), id = input.id ?? `asset:${crypto.randomUUID()}`;
  if (assets.some((item) => item.id === id)) return fail("duplicate-id", "Asset ID already exists.");
  if (input.source.recordId && assets.some((item) => item.source.owner === input.source.owner && item.source.recordId === input.source.recordId)) return fail("duplicate-source", "That source record is already linked to an asset.");
  if (!input.name.trim()) return fail("invalid-name", "Asset name is required.");
  if (!assetRegistry.typeById.has(input.assetTypeId)) return fail("invalid-type", "Choose a configured asset type.");
  if (!validateLocation(input.currentLocationId, storage)) return fail("invalid-location", "Choose an available Farm Map location.");
  const hierarchy = validateParent(id, input.parentAssetId, assets); if (hierarchy) return { ok: false, error: hierarchy };
  const now = stamp(), farmContextId = activeFarmContextId(storage), asset: FarmAsset = { ...input, schemaVersion: 2, id, farmContextId, householdId: householdId(storage), homesteadId: farmContextId, categoryId: categoryFor(input.assetTypeId), subtypeId: input.subtypeId || input.assetTypeId, configurationSchemaVersion: assetRegistry.schemaVersion, name: input.name.trim(), history: [], createdAt: now, updatedAt: now, archivedAt: null };
  saveAssets([...assets, asset], storage); return { ok: true, value: asset };
}
const history = (asset: FarmAsset, reason: string): AssetHistory => ({ id: `asset-history:${crypto.randomUUID()}`, changedAt: stamp(), reason: reason.trim() || "Asset updated.", snapshot: { name: asset.name, description: asset.description, assetTypeId: asset.assetTypeId, assetTag: asset.assetTag, manufacturer: asset.manufacturer, model: asset.model, serialNumber: asset.serialNumber, vin: asset.vin, lifecycleStatus: asset.lifecycleStatus, conditionRating: asset.conditionRating, currentLocationId: asset.currentLocationId, parentAssetId: asset.parentAssetId, ownershipStatus: asset.ownershipStatus, acquisitionCostCents: asset.acquisitionCostCents } });
export function updateAsset(id: string, patch: Partial<Omit<FarmAsset, "id" | "farmContextId" | "householdId" | "homesteadId" | "history" | "createdAt">>, reason: string, storage: StorageLike = localStorage): Result<FarmAsset> {
  const assets = loadAssets(storage), current = assets.find((item) => item.id === id); if (!current) return fail("not-found", "Asset not found.");
  const next: FarmAsset = { ...current, ...patch, id: current.id, farmContextId: current.farmContextId, householdId: current.householdId, homesteadId: current.homesteadId, categoryId: categoryFor(patch.assetTypeId ?? current.assetTypeId), subtypeId: patch.subtypeId ?? patch.assetTypeId ?? current.subtypeId, history: [...current.history, history(current, reason)], updatedAt: stamp() };
  if (!next.name.trim()) return fail("invalid-name", "Asset name is required.");
  if (!assetRegistry.typeById.has(next.assetTypeId)) return fail("invalid-type", "Choose a configured asset type.");
  if (!validateLocation(next.currentLocationId, storage)) return fail("invalid-location", "Choose an available Farm Map location.");
  const hierarchy = validateParent(id, next.parentAssetId, assets); if (hierarchy) return { ok: false, error: hierarchy };
  saveAssets(assets.map((item) => item.id === id ? next : item), storage); return { ok: true, value: next };
}
export function retireAsset(id: string, reason: string, storage: StorageLike = localStorage): Result<FarmAsset> { const current = loadAssets(storage).find((item) => item.id === id); if (!current) return fail("not-found", "Asset not found."); if (current.archivedAt) return { ok: true, value: current, replayed: true }; return updateAsset(id, { lifecycleStatus: "retired", archivedAt: stamp() }, reason || "Asset retired.", storage); }
export function restoreAsset(id: string, reason: string, storage: StorageLike = localStorage): Result<FarmAsset> { const current = loadAssets(storage).find((item) => item.id === id); if (!current) return fail("not-found", "Asset not found."); if (!current.archivedAt) return { ok: true, value: current, replayed: true }; return updateAsset(id, { lifecycleStatus: "active", archivedAt: null }, reason || "Asset restored.", storage); }
export function findAssetBySource(owner: string, recordId: string, storage: StorageLike = localStorage) { return loadAssets(storage).find((item) => item.source.owner === owner && item.source.recordId === recordId) ?? null; }
export function listAssets(input: { includeArchived?: boolean; categoryId?: string; typeId?: string; lifecycleStatus?: string; locationId?: string; query?: string; viewer?: Participant | null; authorizedAssetIds?: string[] } = {}, storage: StorageLike = localStorage) {
  const authorized = new Set(input.authorizedAssetIds ?? []), workforce = Boolean(input.viewer && ["employee", "volunteer", "contractor"].includes(input.viewer.type)), restrictedDetails = Boolean(input.viewer && !["owner", "adult"].includes(input.viewer.type));
  return loadAssets(storage).filter((asset) => (!asset.archivedAt || input.includeArchived) && (!input.categoryId || asset.categoryId === input.categoryId) && (!input.typeId || asset.assetTypeId === input.typeId) && (!input.lifecycleStatus || asset.lifecycleStatus === input.lifecycleStatus) && (!input.locationId || asset.currentLocationId === input.locationId) && (!input.query || [asset.name, asset.description, asset.assetTag, asset.manufacturer, asset.model, asset.serialNumber, asset.vin].join(" ").toLowerCase().includes(input.query.toLowerCase())) && (!workforce || authorized.has(asset.id))).map((asset) => restrictedDetails ? { ...asset, ownershipStatus: "restricted", acquisitionVendor: "", acquisitionCostCents: null, currentEstimatedValueCents: null } : asset);
}
export function protectedDeleteAsset(id: string, storage: StorageLike = localStorage): Result<{ id: string }> {
  const assets = loadAssets(storage), current = assets.find((item) => item.id === id); if (!current) return fail("not-found", "Asset not found.");
  const referenced = hasOperationalAssetReferences(id, storage) || assets.some((item) => item.parentAssetId === id) || read<ExpenseTransaction>(assetStorageKeys.expenses, storage).some((expense) => expense.allocations.some((allocation) => (allocation.assetId === id || allocation.relatedAssetIds?.includes(id)))) || current.history.length > 0 || current.source.owner !== "property" || current.maintenanceRecordIds.length > 0 || current.receiptIds.length > 0 || current.documentIds.length > 0;
  if (referenced) return fail("protected", "Asset is protected by hierarchy, history, source migration, expenses, maintenance, receipts, or documents. Retire it instead.");
  saveAssets(assets.filter((item) => item.id !== id), storage); return { ok: true, value: { id } };
}
export function openAsset(id: string) { sessionStorage.setItem("hearthland.open-asset", id); window.location.hash = "property"; window.dispatchEvent(new CustomEvent("hearthland-open-asset", { detail: { id } })); }

function scoped<T extends Owned>(values: T[], storage: StorageLike = localStorage) { const farmContextId = activeFarmContextId(storage); return values.map((value) => migrateOwnedRecord(value, farmContextId)).filter((value) => value.farmContextId === farmContextId) as Array<T & { farmContextId: string }>; }
function saveScoped<T extends Owned>(key: string, values: T[], storage: StorageLike = localStorage) { const farmContextId = activeFarmContextId(storage), active = values.map((value) => migrateOwnedRecord(value, farmContextId)); active.forEach((value) => assertContextAccess(value.farmContextId, farmContextId)); const foreign = read<T>(key, storage).map((value) => migrateOwnedRecord(value, farmContextId)).filter((value) => value.farmContextId !== farmContextId); write(key, [...foreign, ...active], storage); }
export const loadReceipts = () => scoped(read<ReceiptRecord>(assetStorageKeys.receipts));
export const saveReceipts = (values: ReceiptRecord[]) => saveScoped(assetStorageKeys.receipts, values);
export const loadExpenses = () => scoped(read<ExpenseTransaction>(assetStorageKeys.expenses));
export const saveExpenses = (values: ExpenseTransaction[]) => saveScoped(assetStorageKeys.expenses, values);
export const loadAudit = () => scoped(read<AuditEvent>(assetStorageKeys.audit));
export function appendAudit(event: Omit<AuditEvent, "id" | "farmContextId" | "changedAt" | "changedBy">) { const farmContextId = activeFarmContextId(); saveScoped(assetStorageKeys.audit, [...loadAudit(), { ...event, id: crypto.randomUUID(), farmContextId, changedAt: stamp(), changedBy: "local-user" }]); }
export function allocationTotal(expense: ExpenseTransaction) { return expense.allocations.reduce((sum, item) => sum + item.amountCents, 0); }
