import { inventoryQuantity, inventoryRecordId, type InventoryTransactionKind, type InventoryTransactionPayload } from "./inventoryContracts";
import type { InventorySnapshot } from "./inventoryRepository";

export function inventoryScopeBalance(snapshot: InventorySnapshot, itemId: string, locationId = "", lotId = "") {
  return snapshot.transactions.filter(entry => entry.itemId === itemId && (entry.locationId ?? "") === locationId && (entry.lotId ?? "") === lotId)
    .reduce((sum, entry) => sum + (entry.direction === "increase" ? entry.quantity.normalized : -entry.quantity.normalized), 0);
}

export function inventoryEntryWrites(snapshot: InventorySnapshot, input: { itemId: string; kind: InventoryTransactionKind; value: number; unit: string; locationId?: string; fromLocationId?: string; toLocationId?: string; reason?: string }): InventoryTransactionPayload[] {
  const item = snapshot.items.find(candidate => candidate.id === input.itemId);
  if (!item) throw new Error("Choose an available inventory item.");
  const common = { itemId: item.id, occurredAt: new Date().toISOString() };
  const id = () => inventoryRecordId("inventory-transaction", crypto.randomUUID());
  if (input.kind === "count-adjustment") {
    if (!Number.isFinite(input.value) || input.value < 0 || !input.reason?.trim()) throw new Error("Enter a nonnegative observed count and a reason.");
    const factor = inventoryQuantity(1, input.unit, item.quantityKind).normalized;
    const expectedBalance = inventoryScopeBalance(snapshot, item.id, input.locationId);
    const observedBalance = input.value * factor, delta = observedBalance - expectedBalance;
    return [{ ...common, id: id(), kind: "count-adjustment", direction: delta < 0 ? "decrease" : "increase", locationId: input.locationId || null, reason: input.reason.trim(), expectedBalance, observedBalance, quantity: { value: Math.abs(delta) / factor, unit: input.unit, dimension: item.quantityKind, normalized: Math.abs(delta) } }];
  }
  const quantity = inventoryQuantity(input.value, input.unit, item.quantityKind);
  if (input.kind === "transfer-in" || input.kind === "transfer-out") {
    if ((input.fromLocationId ?? "") === (input.toLocationId ?? "")) throw new Error("Choose different source and destination locations.");
    const transferId = `inventory-transfer:${crypto.randomUUID()}`;
    return [
      { ...common, id: id(), kind: "transfer-out", direction: "decrease", locationId: input.fromLocationId || null, transferId, quantity },
      { ...common, id: id(), kind: "transfer-in", direction: "increase", locationId: input.toLocationId || null, transferId, quantity },
    ];
  }
  return [{ ...common, id: id(), kind: input.kind, direction: ["consumption", "waste", "disposal"].includes(input.kind) ? "decrease" : "increase", quantity, locationId: input.locationId || null }];
}
