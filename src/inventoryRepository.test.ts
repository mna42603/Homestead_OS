import { describe, expect, it, vi } from "vitest";
import { InventoryRepository } from "./inventoryRepository";

const records = [
  { id: "inventory:item:feed", recordType: "inventory-item", recordVersion: 1, status: "active", payload: { name: "Layer feed", quantityKind: "mass", canonicalUnit: "g" } },
  { id: "inventory:transaction:opening", recordType: "inventory-transaction", recordVersion: 1, status: "active", payload: { id: "inventory:transaction:opening", kind: "opening-balance", direction: "increase", itemId: "inventory:item:feed", quantity: { value: 2, unit: "kg", dimension: "mass", normalized: 2000 }, occurredAt: "2026-08-14T00:00:00Z" } },
] as never[];

describe("InventoryRepository", () => {
  it("reads authoritative records by page and derives rather than stores balances", async () => {
    const client = { list: vi.fn().mockResolvedValueOnce({ items: records, nextCursor: null, limit: 500 }), transact: vi.fn() };
    const repository = new InventoryRepository(client as never);
    const snapshot = await repository.snapshot("farm:default");
    expect(client.list).toHaveBeenCalledWith(expect.objectContaining({ owner: "inventory", status: "active" }));
    expect(snapshot.items).toHaveLength(1);
    expect(repository.itemBalance(snapshot, "inventory:item:feed")).toBe(2000);
  });
});