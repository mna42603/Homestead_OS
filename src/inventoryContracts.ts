import type { DataWrite } from "./dataPlatform";

export const INVENTORY_SCHEMA_VERSION = 5;
export type InventoryQuantityKind = "count" | "mass" | "volume" | "length";
export type InventoryTransactionKind = "opening-balance" | "purchase" | "production" | "transfer-in" | "transfer-out" | "consumption" | "waste" | "count-adjustment" | "correction" | "disposal";
export type InventoryDirection = "increase" | "decrease";
export type InventoryRecordType = "inventory-item" | "inventory-lot" | "inventory-location" | "inventory-reservation" | "inventory-transaction";
export type InventoryQuantity = { value: number; unit: string; dimension: InventoryQuantityKind; normalized: number };
export type InventoryTransactionPayload = { id: string; kind: InventoryTransactionKind; direction: InventoryDirection; itemId: string; quantity: InventoryQuantity; occurredAt: string; lotId?: string | null; locationId?: string | null; reservationId?: string | null; correctionOfTransactionId?: string | null; documentId?: string | null; transferId?: string; reason?: string; expectedBalance?: number; observedBalance?: number };

const prefix: Record<InventoryRecordType, string> = {
  "inventory-item": "inventory:item:", "inventory-lot": "inventory:lot:", "inventory-location": "inventory:location:", "inventory-reservation": "inventory:reservation:", "inventory-transaction": "inventory:transaction:",
};
const canonical: Record<InventoryQuantityKind, string> = { count: "count", mass: "g", volume: "liter", length: "ft" };
const factors: Record<InventoryQuantityKind, Record<string, number>> = {
  count: { count: 1, dozen: 12 }, mass: { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 }, volume: { ml: 0.001, liter: 1, qt: 0.946352946, gal: 3.785411784 }, length: { in: 1 / 12, ft: 1, m: 3.280839895 },
};
const incoming = new Set<InventoryTransactionKind>(["opening-balance", "purchase", "production", "transfer-in"]);
const outgoing = new Set<InventoryTransactionKind>(["transfer-out", "consumption", "waste", "disposal"]);
export const inventoryUnitsFor = (dimension: InventoryQuantityKind): string[] => Object.keys(factors[dimension]);

export function inventoryRecordId(type: InventoryRecordType, stablePart: string) {
  const value = stablePart.trim();
  if (!value || /\s/.test(value)) throw new Error("Inventory record IDs need a non-empty stable, whitespace-free suffix.");
  return `${prefix[type]}${value}`;
}
export function inventoryQuantity(value: number, unit: string, dimension: InventoryQuantityKind): InventoryQuantity {
  if (!Number.isFinite(value) || value <= 0) throw new Error("Inventory quantity must be a positive finite number.");
  const factor = factors[dimension][unit];
  if (!factor) throw new Error(`Unsupported ${dimension} inventory unit: ${unit}.`);
  return { value, unit, dimension, normalized: value * factor };
}
export function inventoryItemWrite(input: { id: string; name: string; quantityKind: InventoryQuantityKind; expectedVersion?: number | null }): DataWrite {
  if (!input.name.trim()) throw new Error("An inventory item needs a name.");
  return write("inventory-item", input.id, input.expectedVersion, { name: input.name.trim(), quantityKind: input.quantityKind, canonicalUnit: canonical[input.quantityKind] });
}
export function inventoryLotWrite(input: { id: string; itemId: string; label: string; expectedVersion?: number | null; documentId?: string | null }): DataWrite {
  if (!input.itemId.startsWith(prefix["inventory-item"]) || !input.label.trim()) throw new Error("An inventory lot needs an item and label.");
  return write("inventory-lot", input.id, input.expectedVersion, { itemId: input.itemId, label: input.label.trim(), documentId: input.documentId ?? null });
}
export function inventoryLocationWrite(input: { id: string; name: string; propertyLocationId?: string | null; expectedVersion?: number | null }): DataWrite {
  if (!input.name.trim()) throw new Error("An inventory location needs a name.");
  return write("inventory-location", input.id, input.expectedVersion, { name: input.name.trim(), propertyLocationId: input.propertyLocationId ?? null });
}
export function inventoryTransactionWrite(input: InventoryTransactionPayload): DataWrite {
  if (!input.itemId.startsWith(prefix["inventory-item"])) throw new Error("An inventory transaction needs an inventory item.");
  if (incoming.has(input.kind) && input.direction !== "increase") throw new Error(`${input.kind} must increase stock.`);
  if (outgoing.has(input.kind) && input.direction !== "decrease") throw new Error(`${input.kind} must decrease stock.`);
  if (input.kind === "correction" && (!input.correctionOfTransactionId || input.correctionOfTransactionId === input.id)) throw new Error("A correction needs a different prior inventory transaction.");
  if (input.kind !== "correction" && input.correctionOfTransactionId) throw new Error("Only corrections can reference a prior transaction.");
  return write("inventory-transaction", input.id, 0, { ...input });
}
export function derivedInventoryBalance(transactions: readonly InventoryTransactionPayload[], itemId: string) {
  return transactions.filter(transaction => transaction.itemId === itemId).reduce((total, transaction) => total + (transaction.direction === "increase" ? transaction.quantity.normalized : -transaction.quantity.normalized), 0);
}
function write(recordType: InventoryRecordType, id: string, expectedVersion: number | null | undefined, payload: object): DataWrite {
  if (!id.startsWith(prefix[recordType])) throw new Error(`${recordType} needs an ID beginning with ${prefix[recordType]}.`);
  return { id, owner: "inventory", recordType, schemaVersion: INVENTORY_SCHEMA_VERSION, expectedVersion: expectedVersion ?? 0, status: "active", payload, sourceOwner: null, sourceRecordId: null, sourceRoutineId: null };
}

export type InventoryReservation = { id: string; itemId: string; taskId: string; quantity: InventoryQuantity; status: "active" | "released" | "fulfilled"; locationId?: string | null; lotId?: string | null; createdAt: string; resolvedAt?: string };
export function inventoryReservationWrite(input: InventoryReservation, expectedVersion = 0): DataWrite {
  if (!input.taskId || !input.itemId.startsWith("inventory:item:")) throw new Error("Choose a supply and unfinished task.");
  return write("inventory-reservation", input.id, expectedVersion, input);
}
