import { describe, expect, it } from "vitest";
import { derivedInventoryBalance, inventoryItemWrite, inventoryQuantity, inventoryRecordId, inventoryTransactionWrite } from "./inventoryContracts";

describe("inventory contracts", () => {
  it("uses canonical quantities and derives balances from immutable ledger records", () => {
    const itemId = inventoryRecordId("inventory-item", "layer-feed");
    expect(inventoryItemWrite({ id: itemId, name: "Layer feed", quantityKind: "mass" }).payload).toMatchObject({ canonicalUnit: "g" });
    const received = inventoryTransactionWrite({ id: inventoryRecordId("inventory-transaction", "feed-opening"), kind: "opening-balance", direction: "increase", itemId, quantity: inventoryQuantity(2, "kg", "mass"), occurredAt: "2026-08-14T00:00:00Z" });
    const used = inventoryTransactionWrite({ id: inventoryRecordId("inventory-transaction", "feed-use"), kind: "consumption", direction: "decrease", itemId, quantity: inventoryQuantity(4, "lb", "mass"), occurredAt: "2026-08-15T00:00:00Z" });
    expect(derivedInventoryBalance([received.payload as unknown as import("./inventoryContracts").InventoryTransactionPayload, used.payload as unknown as import("./inventoryContracts").InventoryTransactionPayload], itemId)).toBeCloseTo(2000 - 1814.36948, 5);
  });
  it("rejects incorrect stock directions and noncanonical conversions", () => {
    expect(() => inventoryQuantity(1, "gallon", "mass")).toThrow("Unsupported mass");
    expect(() => inventoryTransactionWrite({ id: inventoryRecordId("inventory-transaction", "wrong"), kind: "waste", direction: "increase", itemId: inventoryRecordId("inventory-item", "feed"), quantity: inventoryQuantity(1, "count", "count"), occurredAt: "2026-08-14T00:00:00Z" })).toThrow("must decrease");
  });
});