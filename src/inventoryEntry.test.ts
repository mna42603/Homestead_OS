import { expect, it } from "vitest";
import { inventoryEntryWrites } from "./inventoryEntry";
import type { InventorySnapshot } from "./inventoryRepository";
const snapshot: InventorySnapshot = { items: [{ id: "inventory:item:test", name: "Synthetic feed", quantityKind: "count", canonicalUnit: "count", archived: false, recordVersion: 1 }], lots: [], locations: [], transactions: [{ id: "inventory:transaction:opening", itemId: "inventory:item:test", kind: "opening-balance", direction: "increase", quantity: { value: 15, normalized: 15, unit: "count", dimension: "count" }, occurredAt: "2026-09-14T12:00:00Z", recordVersion: 1 }] };
it("derives a downward count from the reviewed stock and preserves the actual observation", () => {
  const [write] = inventoryEntryWrites(snapshot, { itemId: "inventory:item:test", kind: "count-adjustment", value: 1, unit: "dozen", reason: "Counted the shelf" });
  expect(write).toMatchObject({ direction: "decrease", expectedBalance: 15, observedBalance: 12, reason: "Counted the shelf", quantity: { normalized: 3, value: 0.25, unit: "dozen" } });
});
it("accepts zero observed stock and requires a reason", () => {
  expect(inventoryEntryWrites(snapshot, { itemId: "inventory:item:test", kind: "count-adjustment", value: 0, unit: "count", reason: "Empty shelf" })[0]).toMatchObject({ observedBalance: 0, quantity: { normalized: 15 } });
  expect(() => inventoryEntryWrites(snapshot, { itemId: "inventory:item:test", kind: "count-adjustment", value: 0, unit: "count" })).toThrow("reason");
});
it("creates both transfer sides with the same identity and rejects identical locations", () => {
  const entries = inventoryEntryWrites(snapshot, { itemId: "inventory:item:test", kind: "transfer-out", value: 2, unit: "count", toLocationId: "inventory:location:barn" });
  expect(entries).toHaveLength(2);
  expect(entries[0]).toMatchObject({ kind: "transfer-out", direction: "decrease", locationId: null });
  expect(entries[1]).toMatchObject({ kind: "transfer-in", direction: "increase", locationId: "inventory:location:barn", transferId: entries[0].transferId, quantity: entries[0].quantity });
  expect(() => inventoryEntryWrites(snapshot, { itemId: "inventory:item:test", kind: "transfer-in", value: 2, unit: "count" })).toThrow("different");
});
